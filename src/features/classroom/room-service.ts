import { keepPreviousAnswer } from './room-attempts.ts';
import { onStateChange, state as appState } from '../../app/state.ts';
import { sendOrgPushBroadcast } from './push-notifications.ts';
import { classroomRpc, fetchOpenRooms, fetchRoomSnapshot, ClassroomError, type OpenRoom, type RoomSnapshot, type ClassroomRpc, type SnapshotRpc } from '../../data/classroom.ts';
import type { AuthSession } from '../../data/supabase-auth.ts';
import { ensureFreshSession, getActiveSession } from '../../app/auth-bridge.ts';
import { clearRoomSession, loadPendingAnswers, loadRoomReportEvents, loadRoomSession, savePendingAnswers, saveRoomReportEvents, saveRoomSession, type PendingAnswers, type RoomSession } from './session-store.ts';
import { acknowledgeAnswers, emptyRoomState, mergeSnapshotIntoState } from './room-model.ts';
import { showRoomToast } from './toast.ts';
import type { RoomState } from './types.ts';
import { claimClassroomTab } from './tab-lock.ts';
import { createUuid } from '../../shared/uuid.ts';
export type { OpenRoom, RoomState };
export class RoomService {
  private state = emptyRoomState();
  private session: RoomSession | null = null;
  private pending: PendingAnswers = {};
  private listeners = new Set<(state: RoomState) => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private flight: Promise<void> | null = null;
  private controller: AbortController | null = null;
  private generation = 0; private failures = 0; private revision = 0;
  private visible = true; private dirtyVisibility = false;
  private eventCursor = 0n; private eventBacklog = false; private announcementId = '';
  private releaseTab: (() => void) | null = null; private storageFailed = false;
  private dismissedEventIds = new Set<string>(); private clearedBeforeId = 0n; private pendingStreak: number | null = null;
  constructor(private readonly autoPoll = true) {}
  getState(): RoomState { return this.state; }
  getPeerId(): string { return this.session?.userId ?? ''; }
  isHost(): boolean { return this.state.isHost; }
  subscribe(listener: (state: RoomState) => void): () => void {
    this.listeners.add(listener); listener(this.state);
    return () => { this.listeners.delete(listener); };
  }
  async listOpenRooms(): Promise<OpenRoom[]> {
    const auth = await ensureFreshSession();
    if (!auth) throw new Error('Açık sınıfları görmek için giriş yapın.');
    return fetchOpenRooms(auth);
  }
  async createRoom(name: string): Promise<void> {
    await this.connectWithRpc('create_room', (id, vis) => ({ p_name: name, p_connection_id: id, p_visible: vis }));
    if (appState.organization?.id) void sendOrgPushBroadcast(appState.organization.id, 'Sınıf Başladı', `${name.trim() || 'Canlı sınıf'} açıldı.`);
  }
  async joinRoom(target: { roomId?: string; name?: string; autoJoinOrg?: boolean }): Promise<void> {
    await this.connectWithRpc('join_room', (id, vis) => ({ p_room_id: target.roomId ?? null, p_name: target.name ?? null, p_connection_id: id, p_visible: vis, ...(target.autoJoinOrg ? { p_auto_join_org: true } : {}) }));
  }

  private async connectWithRpc(
    rpc: Extract<SnapshotRpc, 'create_room' | 'join_room' | 'resume_room'>,
    buildArgs: (id: string, vis: boolean) => Readonly<Record<string, unknown>>,
    saved?: RoomSession,
  ): Promise<void> {
    while (this.flight) await this.flight;
    if (this.session) await this.leaveRoom();
    const generation = ++this.generation;
    this.state = { ...emptyRoomState(), connection: 'connecting' };
    this.notify();
    let releaseTab: (() => void) | undefined;
    try {
      const auth = await ensureFreshSession();
      if (!auth || generation !== this.generation) throw new Error('Sınıfa girmek için giriş yapın.');
      const lock = await claimClassroomTab(auth.user.id);
      releaseTab = lock.release;
      if (generation !== this.generation || getActiveSession()?.user.id !== auth.user.id) {
        throw new Error('Oturum değişti; odaya giriş iptal edildi.');
      }
      const connectionId = (lock.canResume && saved?.connectionId) || createUuid();
      this.visible = typeof document === 'undefined' || !document.hidden;
      this.controller = new AbortController();
      const snapshot = await fetchRoomSnapshot(auth, rpc, buildArgs(connectionId, this.visible), { signal: this.controller.signal });
      if (generation !== this.generation || getActiveSession()?.user.id !== auth.user.id) {
        void classroomRpc(auth, 'leave_room', { p_room_id: snapshot.roomId, p_connection_id: connectionId }).catch(() => {});
        throw new Error('Oturum değişti; odaya giriş iptal edildi.');
      }
      if (snapshot.closed) throw new ClassroomError('ROOM_CLOSED', 'Bu sınıf sonlandırılmış.');
      this.session = { userId: auth.user.id, connectionId, roomId: snapshot.roomId, roomName: snapshot.roomName, sequence: snapshot.sequence };
      this.releaseTab = releaseTab;
      this.pending = loadPendingAnswers(auth.user.id, snapshot.roomId);
      this.revision = Math.max(0, ...Object.values(this.pending).map(p => p.revision));
      saveRoomSession(this.session);
      this.applySnapshot(snapshot, true);
      this.schedule(Object.keys(this.pending).length ? 0 : undefined);
    } catch (error) {
      releaseTab?.();
      if (generation !== this.generation) throw error;
      this.state = { ...emptyRoomState(), connection: 'error', error: this.errorText(error) };
      this.notify();
      throw error;
    }
  }

  async restoreSessionIfActive(): Promise<boolean> {
    const userId = getActiveSession()?.user.id;
    const saved = userId ? loadRoomSession(userId) : null;
    if (!saved) return false;
    try {
      await this.connectWithRpc('resume_room', (id, vis) => ({ p_room_id: saved.roomId, p_connection_id: id, p_visible: vis }), saved);
      return Boolean(this.session);
    } catch (error) {
      if (error instanceof ClassroomError && ['ROOM_CLOSED', 'ROOM_NOT_FOUND', 'CONNECTION_REPLACED', 'FORBIDDEN'].includes(error.code)) {
        clearRoomSession();
      }
      return false;
    }
  }

  removeMemberOptimistically(userId: string): void {
    if (!this.state.studentStats[userId]) return;
    const nextStats = { ...this.state.studentStats }; delete nextStats[userId];
    this.state = { ...this.state, studentStats: nextStats, participantCount: Math.max(0, this.state.participantCount - 1) };
    this.notify();
  }
  async refresh(keepalive = false, force = false): Promise<void> {
    if (this.flight) { await this.flight; if (!force) return; }
    if (!this.session) return;
    this.stopTimer();
    const generation = this.generation;
    this.flight = this.poll(keepalive).finally(() => {
      this.flight = null;
      if (generation === this.generation) this.schedule(this.dirtyVisibility || this.eventBacklog ? 0 : undefined);
    });
    return this.flight;
  }

  private async poll(keepalive: boolean): Promise<void> {
    const session = this.session;
    if (!session) return;
    const generation = this.generation;
    try {
      const auth = await ensureFreshSession();
      if (generation !== this.generation) return;
      if (!auth || auth.user.id !== session.userId) throw new Error('Oturum doğrulanamadı; bağlantı tekrar denenecek.');
      const sent = { ...this.pending };
      const visible = this.visible;
      this.dirtyVisibility = false;
      session.sequence++;
      saveRoomSession(session);
      this.controller = new AbortController();
      const sentStreak = this.pendingStreak;
      this.pendingStreak = null;
      const snapshot = await fetchRoomSnapshot(auth, 'update_room_member', {
        ...this.args(session), p_sequence: session.sequence, p_visible: visible,
        p_after_event: this.state.isHost || this.eventCursor > 0n ? this.eventCursor.toString() : null,
        p_answers: Object.fromEntries(Object.entries(sent).map(([id, p]) => [id, p.value])),
        ...(sentStreak !== null ? { p_streak: sentStreak } : {}),
      }, { signal: this.controller.signal, keepalive });
      if (generation !== this.generation || getActiveSession()?.user.id !== session.userId) return;
      if (snapshot.closed) {
        this.disconnect();
        showRoomToast('Sınıf sonlandırıldı', 'Bireysel çalışmaya devam edebilirsiniz.');
        return;
      }
      this.pending = acknowledgeAnswers(this.pending, sent);
      this.persistPending();
      this.failures = 0;
      this.eventBacklog = this.state.isHost && snapshot.events.length === 100;
      this.applySnapshot(snapshot);
    } catch (error) {
      if (generation !== this.generation) return;
      this.failures++;
      this.eventBacklog = false;
      this.dirtyVisibility = false;
      const fatal = error instanceof ClassroomError &&
        ['ROOM_CLOSED', 'ROOM_NOT_FOUND', 'CONNECTION_REPLACED', 'FORBIDDEN', 'AUTH_REQUIRED', 'CLIENT_OUTDATED'].includes(error.code);
      if (fatal) {
        this.disconnect();
        showRoomToast('Sınıf bağlantısı', this.errorText(error));
      }
      this.state = { ...this.state, connection: fatal ? 'error' : 'reconnecting', error: this.errorText(error) };
      this.notify();
    }
  }

  applyInstantPresence(userId: string, visible: boolean, online: boolean): void {
    const existing = this.state.studentStats[userId];
    if (!existing || (existing.visible === visible && existing.isOnline === online)) return;
    this.state = { ...this.state, studentStats: { ...this.state.studentStats, [userId]: { ...existing, visible, isOnline: online } } };
    this.notify();
  }
  applyStudentIdle(userId: string, idle: boolean, idleMs: number): void {
    const existing = this.state.studentStats[userId];
    if (!existing) return;
    const nextIdle = idle ? Math.max(existing.idleMs ?? 0, idleMs) : 0;
    if ((existing.idleMs ?? 0) === nextIdle) return;
    this.state = { ...this.state, studentStats: { ...this.state.studentStats, [userId]: { ...existing, idleMs: nextIdle } } };
    this.notify();
  }
  setVisibility(visible: boolean): void {
    if (!this.session || this.visible === visible) return;
    this.visible = visible;
    this.dirtyVisibility = true;
    if (!visible && this.flight) { this.controller?.abort(); }
    void this.refresh(!visible);
  }

  logStudentAnswer(questionId: number, isCorrect: boolean, rematch = false): void { this.recordAnswer(questionId, isCorrect, rematch); }
  revokeStudentAnswer(questionId: number): void { this.recordAnswer(questionId, null); }
  recordStreak(streak: number): void { if (this.session && !this.state.isHost) this.pendingStreak = streak; }
  dismissFeedItem(eventId: string): void {
    this.dismissedEventIds.add(eventId);
    this.state = { ...this.state, feedItems: this.state.feedItems.filter(item => item.id !== eventId) }; this.notify();
  }
  clearAllFeedItems(): void {
    this.clearedBeforeId = this.eventCursor; this.dismissedEventIds.clear();
    this.state = { ...this.state, feedItems: [] }; this.notify();
  }
  private recordAnswer(questionId: number, value: boolean | null, rematch = false): void {
    const session = this.session;
    if (!session || getActiveSession()?.user.id !== session.userId || this.session !== session || this.state.isHost || !Number.isSafeInteger(questionId) || questionId < 1) return;
    if (rematch) keepPreviousAnswer(questionId, this.state.studentStats[session.userId]?.answers ?? {}, this.pending, this.revision + 1);
    this.pending[String(questionId)] = { value, revision: ++this.revision };
    this.persistPending();
    this.schedule(600 + Math.floor(Math.random() * 900));
  }

  async broadcastAnnouncement(text: string): Promise<void> {
    if (!this.state.isHost || !text.trim() || text.trim().length > 280) throw new Error('Duyuru 1–280 karakter olmalıdır.');
    await this.command('publish_room_announcement', { p_text: text.trim() });
  }
  async closeRoomGlobally(): Promise<void> {
    if (!this.state.isHost) throw new Error('Yalnızca hoca sınıfı bitirebilir.');
    await this.command('close_classroom_room');
    this.disconnect();
  }
  private async command(name: ClassroomRpc, extra: Record<string, unknown> = {}): Promise<void> {
    while (this.flight) await this.flight;
    this.stopTimer();
    const session = this.session;
    if (!session) throw new Error('Aktif sınıf bulunamadı.');
    const generation = this.generation;
    this.flight = (async () => {
      const auth = await ensureFreshSession();
      if (!auth || auth.user.id !== session.userId || generation !== this.generation) throw new Error('Oturum açmanız gerekiyor.');
      await classroomRpc(auth, name, { ...this.args(session), ...extra });
    })();
    try { await this.flight; }
    finally { this.flight = null; if (generation === this.generation) this.schedule(0); }
  }

  async leaveRoom(): Promise<void> {
    await this.refresh();
    const session = this.session;
    const auth = getActiveSession();
    if (Object.keys(this.pending).length && this.storageFailed) {
      throw new Error('Cevaplar kaydedilemedi. Bağlantıyı düzeltip tekrar deneyin.');
    }
    if (Object.keys(this.pending).length) showRoomToast('Gönderilemeyen cevaplar', 'Cevaplar bu cihazda saklandı; aynı sınıfa dönünce tekrar gönderilecek.');
    this.disconnect();
    if (session && auth?.user.id === session.userId) {
      try { await classroomRpc(auth, 'leave_room', this.args(session), { keepalive: true }); }
      catch { showRoomToast('Bağlantı yok', 'Ayrılma sunucuda bağlantı zaman aşımıyla görünecek.'); }
    }
  }

  disconnect(auth?: AuthSession): void {
    const session = this.session;
    this.generation++; this.stopTimer(); this.controller?.abort();
    this.releaseTab?.(); this.releaseTab = null; this.session = null;
    this.pending = {}; this.failures = 0; this.dirtyVisibility = false;
    this.eventCursor = 0n; this.eventBacklog = false; this.announcementId = '';
    this.dismissedEventIds.clear(); this.clearedBeforeId = 0n; this.pendingStreak = null;
    this.storageFailed = false; clearRoomSession(); this.state = emptyRoomState(); this.notify();
    if (auth && session?.userId === auth.user.id) {
      void classroomRpc(auth, 'leave_room', this.args(session), { keepalive: true }).catch(() => {});
    }
  }
  private applySnapshot(snapshot: RoomSnapshot, initial = false): void {
    if (!this.session) return;
    const prev = initial ? { ...this.state, reportEvents: loadRoomReportEvents(snapshot.roomId) } : this.state;
    const merged = mergeSnapshotIntoState(prev, snapshot, this.session.userId, this.eventCursor, this.announcementId, this.storageFailed, initial, this.dismissedEventIds, this.clearedBeforeId);
    this.state = merged.state; this.eventCursor = merged.eventCursor; this.announcementId = merged.announcementId;
    if (this.state.isHost && this.state.reportEvents?.length) saveRoomReportEvents(snapshot.roomId, this.state.reportEvents);
    this.notify();
  }
  private args(session: RoomSession): Record<string, unknown> { return { p_room_id: session.roomId, p_connection_id: session.connectionId }; }
  private persistPending(): void {
    if (!this.session) return;
    this.storageFailed = !savePendingAnswers(this.session.userId, this.session.roomId, this.pending);
    if (this.storageFailed) { this.state.error = 'Cihazda kayıt yapılamadı. Bu sayfayı kapatmadan bağlantınızı kontrol edin.'; this.notify(); }
  }
  private errorText(error: unknown): string { return error instanceof Error ? error.message : 'Sınıf bağlantısı kurulamadı.'; }
  private stopTimer(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; }
  private schedule(delay?: number): void {
    this.stopTimer();
    if (!this.autoPoll || !this.session) return;
    const base = this.state.isHost ? 4000 : 12000;
    this.timer = setTimeout(() => { void this.refresh(); }, delay ?? Math.min(60000, base * 2 ** this.failures) + Math.floor(Math.random() * 4000));
  }
  private notify(): void { for (const listener of this.listeners) listener(this.state); }
}
export const roomService = new RoomService();
const disconnectIfOwnerChanged = () => { if (roomService.getPeerId() && roomService.getPeerId() !== getActiveSession()?.user.id) roomService.disconnect(); };
onStateChange('auth:signout', payload => { roomService.disconnect(payload && typeof payload === 'object' && 'accessToken' in payload ? payload as AuthSession : undefined); });
onStateChange('study:changed', disconnectIfOwnerChanged);
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    setTimeout(() => { void roomService.refresh(); }, 500 + Math.floor(Math.random() * 2500));
  });
  window.addEventListener('storage', disconnectIfOwnerChanged);
}

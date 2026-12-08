import { notifyStateChange, onStateChange, state as appState } from '../../app/state.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';
import { registerCardHook, type CardHook } from '../booklet/card-hooks.ts';
import { hasQuestionDrawing, initQuestionDrawingFeature } from './question-drawing.ts';
import { roomService } from './room-service.ts';

const svgEye = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>`;
const svgTarget = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg>`;
const svgChart = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18"/><rect x="5" y="10" width="3" height="7"/><rect x="10.5" y="6" width="3" height="11"/><rect x="16" y="13" width="3" height="4"/></svg>`;
const svgPen = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
const svgPlay = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg>`;

const hostRevealHook: CardHook = {
  toolbar(q) {
    const isHost = roomService.isHost();
    const canManage = isHost && canUseInstitutionalFeature(appState.organization, 'classroom_manage');
    const canDraw = canUseInstitutionalFeature(appState.organization, 'canvas');
    const parts: string[] = [];
    if (isHost && !q.sekilli) {
      parts.push(`<button class="btn-companion-icon" data-action="toggle-answer-reveal" data-qid="${q.id}" title="Cevabı Göster / Gizle">${svgEye}</button>`);
    }
    if (canManage) {
      parts.push(`<button class="btn-companion-icon" data-action="room-focus-question" data-qid="${q.id}" title="Herkesi Bu Soruya Çek">${svgTarget}</button>`);
      parts.push(`<button class="btn-companion-icon" data-action="room-toggle-choice-dist" data-qid="${q.id}" title="Canlı Şık Dağılımı Aç / Kapa">${svgChart}</button>`);
    }
    if (canDraw) {
      parts.push(`<button class="btn-companion-icon" data-action="question-draw-toggle" data-qid="${q.id}" title="Soru Üstüne Çiz">${svgPen}</button>`);
    }
    if (hasQuestionDrawing(q.id)) {
      parts.push(`<button class="btn-companion-icon is-drawing-available" data-action="question-draw-replay" data-qid="${q.id}" title="Hoca Çizimini İzle (1: Oynat, 2: Sonu, 3: Kapat)">${svgPlay}</button>`);
    }
    return parts.join('');
  },
};

let initialized = false;

export function initClassroomCardHook(): void {
  if (initialized) return;
  initialized = true;
  initQuestionDrawingFeature();
  registerCardHook(hostRevealHook);
  let prevHost = roomService.isHost();
  let prevCanDraw = canUseInstitutionalFeature(appState.organization, 'canvas');
  let prevCanManage = prevHost && canUseInstitutionalFeature(appState.organization, 'classroom_manage');
  const syncHooks = () => {
    const host = roomService.isHost();
    const canDraw = canUseInstitutionalFeature(appState.organization, 'canvas');
    const canManage = host && canUseInstitutionalFeature(appState.organization, 'classroom_manage');
    if (host === prevHost && canDraw === prevCanDraw && canManage === prevCanManage) return;
    prevHost = host; prevCanDraw = canDraw; prevCanManage = canManage;
    notifyStateChange('booklet:refresh-hooks');
  };
  roomService.subscribe(syncHooks);
  onStateChange('organization:changed', syncHooks);
}

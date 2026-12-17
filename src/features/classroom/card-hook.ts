import { ChartColumn, Eye, Pencil, Play, Target } from 'lucide';
import { icon as lucideIcon } from '../../shared/icon.ts';
import { notifyStateChange, onStateChange, state as appState } from '../../app/state.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';
import { registerCardHook, type CardHook } from '../booklet/card-hooks.ts';
import { hasQuestionDrawing, initQuestionDrawingFeature } from './question-drawing.ts';
import { roomService } from './room-service.ts';

const svgEye = lucideIcon(Eye, 15);
const svgTarget = lucideIcon(Target, 15);
const svgChart = lucideIcon(ChartColumn, 15);
const svgPen = lucideIcon(Pencil, 15);
const svgPlay = lucideIcon(Play, 15);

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

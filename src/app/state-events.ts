export type StateEventType =
  | 'booklet:updated'
  | 'booklet:refresh'
  | 'booklet:refresh-hooks'
  | 'booklet:ensure-question'
  | 'booklet:rendered'
  | 'drawer:close'
  | 'subjects:drawer-opened'
  | 'drawer:topics-refresh'
  | 'filter:updated'
  | 'subject:select'
  | 'answers:local-save'
  | 'answer:marked'
  | 'answer:spam'
  | 'answer:revoked'
  | 'answer:reveal'
  | 'print:before'
  | 'print:after'
  | 'view-mode:updated'
  | 'board:render-question'
  | 'classroom:present-question'
  | 'welcome:home'
  | 'organization:changed'
  | 'classroom:rooms-changed'
  | 'study:changed'
  | 'study:reconcile'
  | 'progress:changed'
  | 'auth:expired'
  | 'auth:signout';

type StateListener = (payload?: unknown) => void;

interface ListenerEntry {
  readonly listener: StateListener;
  readonly priority: number;
  readonly sequence: number;
}

const eventListeners = new Map<StateEventType, ListenerEntry[]>();
let nextSequence = 0;

export function onStateChange(
  event: StateEventType,
  listener: StateListener,
  priority = 0,
): () => void {
  const entries = eventListeners.get(event) ?? [];
  const entry = { listener, priority, sequence: nextSequence++ };
  entries.push(entry);
  entries.sort((a, b) => a.priority - b.priority || a.sequence - b.sequence);
  eventListeners.set(event, entries);
  return () => {
    const index = entries.indexOf(entry);
    if (index >= 0) entries.splice(index, 1);
  };
}

export function notifyStateChange(event: StateEventType, payload?: unknown): void {
  for (const { listener } of eventListeners.get(event) ?? []) {
    try {
      listener(payload);
    } catch (error) {
      console.error(`[StateEvent:${event}]`, error);
    }
  }
}

export interface AudioRecorderHandle {
  stop: () => Promise<string | null>;
  cancel: () => void;
}

function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

/** Mikrofon izni alır ve kısa ses kaydını data URL olarak döndüren kaydedici başlatır. */
export async function startDrawingAudioRecorder(): Promise<AudioRecorderHandle | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    return null;
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return null;
  }
  const mimeType = pickMimeType();
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24000 }) : new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = ev => { if (ev.data.size > 0) chunks.push(ev.data); };
  recorder.start(500);

  const stopTracks = () => stream.getTracks().forEach(t => t.stop());

  return {
    stop: () => new Promise(resolve => {
      if (recorder.state === 'inactive') { stopTracks(); resolve(null); return; }
      recorder.onstop = () => {
        stopTracks();
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        void blobToDataUrl(blob).then(resolve);
      };
      recorder.stop();
    }),
    cancel: () => {
      try { if (recorder.state !== 'inactive') recorder.stop(); } catch {}
      stopTracks();
    },
  };
}

/** Kayıtlı ses verisini oynatmak için HTMLAudioElement oluşturur. */
export function createSyncedAudioPlayer(audioData?: string | null): HTMLAudioElement | null {
  if (!audioData || typeof Audio === 'undefined') return null;
  const audio = new Audio(audioData);
  audio.preload = 'auto';
  return audio;
}

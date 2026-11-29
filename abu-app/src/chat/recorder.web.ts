/**
 * Recording a voice message, or yourself singing your part (owner's request, 29 November 2026), with the browser's
 * microphone (MediaRecorder): Opus in WebM on Android's Chrome, AAC in MP4 on an iPhone. Up to 5 minutes; the level
 * of the sound, for the recording bar to show it's hearing you.
 */
export interface Recording {
  blob: Blob;
  type: string;
  durationMs: number;
}

export interface Recorder {
  /** Stops and gives the recording. */
  stop(): Promise<Recording>;
  /** Stops and throws it away. */
  cancel(): void;
  /** How loud it is now, 0 to 1. */
  level(): number;
  startedAt: number;
}

export const MAX_RECORDING_MS = 5 * 60 * 1000;
const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];

export const canRecord = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

/** Starts recording (the browser asks for the microphone the first time). Throws with a message to show. */
export async function startRecording(onLimit?: () => void): Promise<Recorder> {
  if (!canRecord()) throw new Error('This browser can’t record. Try Chrome, or Safari on an iPhone.');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } });
  } catch {
    throw new Error('SolfaScores needs the microphone to record. Allow it in the browser’s settings for this site.');
  }
  const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 48_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  // How loud: from the microphone's samples.
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audio = new Ctx();
  const analyser = audio.createAnalyser();
  analyser.fftSize = 512;
  audio.createMediaStreamSource(stream).connect(analyser);
  const samples = new Uint8Array(analyser.fftSize);
  const startedAt = Date.now();
  recorder.start(1000);
  const limit = setTimeout(() => onLimit?.(), MAX_RECORDING_MS);
  const finish = () => {
    clearTimeout(limit);
    stream.getTracks().forEach((t) => t.stop());
    void audio.close();
  };
  return {
    startedAt,
    level() {
      analyser.getByteTimeDomainData(samples);
      let peak = 0;
      for (const s of samples) peak = Math.max(peak, Math.abs(s - 128));
      return Math.min(1, peak / 64);
    },
    cancel() {
      recorder.onstop = null;
      if (recorder.state !== 'inactive') recorder.stop();
      finish();
    },
    stop() {
      return new Promise<Recording>((resolve, reject) => {
        recorder.onstop = () => {
          finish();
          const type = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0];
          const blob = new Blob(chunks, { type });
          if (!blob.size) reject(new Error('Nothing was recorded. Try again.'));
          else resolve({ blob, type, durationMs: Math.min(MAX_RECORDING_MS, Date.now() - startedAt) });
        };
        if (recorder.state !== 'inactive') recorder.stop();
        else recorder.onstop?.(new Event('stop'));
      });
    },
  };
}

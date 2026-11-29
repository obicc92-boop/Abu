/** Recording on phones' own app comes later: the web app records (recorder.web.ts). */
export interface Recording {
  blob: Blob;
  type: string;
  durationMs: number;
}
export interface Recorder {
  stop(): Promise<Recording>;
  cancel(): void;
  level(): number;
  startedAt: number;
}
export const MAX_RECORDING_MS = 5 * 60 * 1000;
export const canRecord = () => false;
export async function startRecording(_onLimit?: () => void): Promise<Recorder> {
  throw new Error('Recording works in the web app for now: open solfascores.com in Chrome.');
}

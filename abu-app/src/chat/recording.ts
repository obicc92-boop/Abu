/** A recording, ready to send, and what a screen gets to record with (use-recorder.ts on phones, .web.ts in browsers). */
export interface Recording {
  blob: Blob;
  type: string;
  durationMs: number;
  /** On a phone, the file the recorder made (kept for sending later without a connection). */
  uri?: string;
}

export interface RecorderControls {
  /** Whether recording can work here. */
  supported: boolean;
  recording: boolean;
  /** How long it's been recording, and how loud it is now (0 to 1). */
  elapsed: number;
  level: number;
  /** Starts (asking for the microphone the first time); `onLimit` at 5 minutes. Throws with a message to show. */
  start(onLimit?: () => void): Promise<void>;
  /** Stops, and gives the recording. */
  stop(): Promise<Recording>;
  /** Stops, and throws it away. */
  cancel(): void;
}

export const MAX_RECORDING_MS = 5 * 60 * 1000;

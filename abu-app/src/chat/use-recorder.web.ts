/** Recording in a browser: the microphone through MediaRecorder (recorder.web.ts), as a hook. */
import { useEffect, useRef, useState } from 'react';

import { canRecord, startRecording, type Recorder } from './recorder';
import type { RecorderControls } from './recording';

export function useRecorder(): RecorderControls {
  const [rec, setRec] = useState<Recorder | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const ref = useRef<Recorder | null>(null);
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => {
      setElapsed(Date.now() - rec.startedAt);
      setLevel(rec.level());
    }, 120);
    return () => clearInterval(t);
  }, [rec]);
  useEffect(() => () => ref.current?.cancel(), []);
  return {
    supported: canRecord(),
    recording: !!rec,
    elapsed,
    level,
    async start(onLimit) {
      const r = await startRecording(onLimit);
      ref.current = r;
      setElapsed(0);
      setRec(r);
    },
    async stop() {
      const r = ref.current;
      if (!r) throw new Error('Nothing is being recorded.');
      ref.current = null;
      setRec(null);
      return r.stop();
    },
    cancel() {
      ref.current?.cancel();
      ref.current = null;
      setRec(null);
    },
  };
}

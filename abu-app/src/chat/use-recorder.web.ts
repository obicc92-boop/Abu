/** Recording in a browser: the microphone through MediaRecorder (recorder.web.ts), as a hook. */
import { useEffect, useRef, useState } from 'react';

import { canRecord, startRecording, type Recorder } from './recorder';
import type { RecorderControls } from './recording';

export function useRecorder(): RecorderControls {
  const [rec, setRec] = useState<Recorder | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const ref = useRef<Recorder | null>(null);
  // A second tap while the microphone is still starting would open it twice, and leave one on.
  const starting = useRef(false);
  const gone = useRef(false);
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => {
      setElapsed(Date.now() - rec.startedAt);
      setLevel(rec.level());
    }, 120);
    return () => clearInterval(t);
  }, [rec]);
  useEffect(
    () => () => {
      gone.current = true;
      ref.current?.cancel();
    },
    [],
  );
  return {
    supported: canRecord(),
    recording: !!rec,
    elapsed,
    level,
    async start(onLimit) {
      if (starting.current || ref.current) return;
      starting.current = true;
      try {
        const r = await startRecording(onLimit);
        // Closed while the microphone was starting: let it go.
        if (gone.current) return r.cancel();
        ref.current = r;
        setElapsed(0);
        setRec(r);
      } finally {
        starting.current = false;
      }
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

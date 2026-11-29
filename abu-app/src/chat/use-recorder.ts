/**
 * Recording on phones' own app (Android and iOS builds): the phone's microphone through expo-audio, as AAC in an MP4
 * file (.m4a), one channel, up to 5 minutes, with its level for the recording bar.
 */
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useEffect, useRef } from 'react';

import { MAX_RECORDING_MS, type RecorderControls } from './recording';

export function useRecorder(): RecorderControls {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64_000, isMeteringEnabled: true });
  const state = useAudioRecorderState(recorder, 150);
  const limit = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A second tap while the microphone is still starting would start it twice.
  const starting = useRef(false);
  useEffect(
    () => () => {
      if (limit.current) clearTimeout(limit.current);
    },
    [],
  );
  const done = async () => {
    if (limit.current) clearTimeout(limit.current);
    limit.current = null;
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
  };
  // Metering is in decibels, -160 (silence) to 0 (loudest): the last 60 shown.
  const level = state.metering === undefined ? (state.isRecording ? 0.3 : 0) : Math.max(0, Math.min(1, (state.metering + 60) / 60));
  return {
    supported: true,
    recording: state.isRecording,
    elapsed: state.durationMillis,
    level,
    async start(onLimit) {
      if (starting.current || recorder.isRecording) return;
      starting.current = true;
      try {
        const permission = await requestRecordingPermissionsAsync();
        if (!permission.granted) throw new Error('SolfaScores needs the microphone to record. Allow it in your phone’s settings.');
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        limit.current = setTimeout(() => onLimit?.(), MAX_RECORDING_MS);
      } finally {
        starting.current = false;
      }
    },
    async stop() {
      const durationMs = Math.min(MAX_RECORDING_MS, Math.round(recorder.currentTime * 1000) || state.durationMillis);
      await recorder.stop();
      await done();
      const uri = recorder.uri;
      if (!uri) throw new Error('Nothing was recorded. Try again.');
      const blob = await (await fetch(uri)).blob();
      return { blob, type: 'audio/mp4', durationMs, uri };
    },
    cancel() {
      void recorder.stop().catch(() => {});
      void done();
    },
  };
}

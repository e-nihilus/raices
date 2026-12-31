import { useEffect, useMemo } from "react";
import { Platform } from "react-native";
import { Paths } from "expo-file-system";
import type { AudioRecorder } from "expo-audio";
import type { createRecordingClock } from "../lib/recording-clock";
import {
  createRecordingQuality,
  monitorRecording,
} from "../lib/recording-quality";

async function availableSpace() {
  if (Platform.OS !== "web") return Paths.availableDiskSpace;
  const estimate = await navigator.storage?.estimate?.();
  if (estimate?.quota && estimate.usage != null)
    return Math.max(0, estimate.quota - estimate.usage);
}

export function useRecordingQuality(
  recording: boolean,
  clock: ReturnType<typeof createRecordingClock>,
  recorder: AudioRecorder,
  voice: boolean,
) {
  const quality = useMemo(
    () => (recording ? createRecordingQuality() : null),
    [recording],
  );
  useEffect(() => {
    if (!quality) return;
    const android = Platform.OS === "android";
    async function readInput() {
      // Android's Expo fallback can set a preferred device. Observe only the
      // available list there, never route the microphone from a health check.
      if (android)
        return recorder
          .getAvailableInputs()
          .map((i) => i.uid)
          .sort()
          .join("|");
      const input = await recorder.getCurrentInput();
      return input.uid === "Default" ? undefined : input.uid;
    }
    return monitorRecording(
      clock,
      quality,
      availableSpace,
      voice ? undefined : readInput,
      android,
    );
  }, [quality, clock, recorder, voice]);
  return quality;
}

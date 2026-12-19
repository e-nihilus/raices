import { AudioModule, setAudioModeAsync, useAudioStream } from "expo-audio";
export function useLiveMic(
  push: (
    data: Int16Array | Float32Array,
    rate: number,
    channels: number,
  ) => void,
) {
  const { stream } = useAudioStream({
    sampleRate: 16000,
    channels: 1,
    encoding: "int16",
    onBuffer: (b) => push(new Int16Array(b.data), b.sampleRate, b.channels),
  });
  return {
    async prepare() {
      if (!(await AudioModule.requestRecordingPermissionsAsync()).granted)
        throw new Error("Permite el acceso al micrófono para usar el directo.");
    },
    async start() {
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await stream.start();
    },
    stop() {
      try {
        stream.stop();
      } finally {
        void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      }
    },
  };
}

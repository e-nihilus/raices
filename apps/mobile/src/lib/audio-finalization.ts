import { setAudioModeAsync } from "expo-audio";

// Keep this closure for the lifetime of one take. A missing URI can be read
// again, but a successful stop must never run twice.
export function finalizeRecorder(
  recorder: {
    stop(): Promise<void>;
    readonly uri: string | null;
  },
  stopped: () => void,
  warn: (message: string) => void,
) {
  let finished = false;
  return async (discard = false) => {
    if (!finished) {
      await recorder.stop();
      finished = true;
      stopped();
      try {
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });
      } catch {
        warn(
          "No se pudo restablecer el modo de audio. Comprueba el sonido antes de volver a grabar.",
        );
      }
    }
    const uri = recorder.uri;
    if (!uri && discard) return "";
    if (!uri) throw Error("El grabador aún no ha entregado el audio.");
    return uri;
  };
}

import { createAudioPlayer } from "expo-audio";
import { Platform } from "react-native";
import { audioSize, releaseAudio, resolveAudio } from "./audio-files";

// Exercise the playback path, including decryption, without emitting audio.
// Never wait for the full recording to play or keep a decrypted preview.
export async function verifyAudio(ref: string, expected: number) {
  if (!Number.isFinite(expected) || expected < 0)
    throw Error("Duración no válida.");
  if (!(await audioSize(ref))) throw Error("Falta el archivo de audio.");
  const uri = await resolveAudio(ref);
  try {
    const player =
      Platform.OS === "web" ? new Audio(uri) : createAudioPlayer(uri);
    try {
      player.muted = true;
      player.volume = 0;
      const deadline = Date.now() + 10000;
      let failed = false;
      const playing = player.play();
      if (playing)
        void playing.catch(() => {
          failed = true;
        });
      while (!(player.currentTime > 0) || !(player.duration > 0)) {
        if (failed || Date.now() > deadline)
          throw Error("No se pudo reproducir la copia.");
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      // MediaRecorder WebM may report Infinity until the browser seeks to
      // the end of the local blob. Do not infer success from the capture clock.
      if (Platform.OS === "web" && player.duration === Infinity) {
        const media = player as HTMLAudioElement;
        media.pause();
        media.currentTime = 86400;
        while (media.duration === Infinity && Date.now() < deadline)
          await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const duration = player.duration;
      if (
        !Number.isFinite(duration) ||
        duration <= 0 ||
        (expected > 0 &&
          Math.abs(duration - expected) > Math.max(1.5, expected * 0.02))
      )
        throw Error("La duración no coincide con la grabación.");
      return duration;
    } finally {
      player.pause();
      if (Platform.OS === "web")
        (player as HTMLAudioElement).removeAttribute("src");
      else player.remove();
    }
  } finally {
    releaseAudio(uri);
  }
}

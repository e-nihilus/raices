import { useRef } from "react";

// Expo SDK 57's web useAudioStream returns no stream. Capture on the audio thread.
const processor = `
class FamilyMic extends AudioWorkletProcessor {
 process(inputs) {
   const mono=inputs[0]?.[0];
   if(mono) this.port.postMessage(mono);
   return true;
 }
}
registerProcessor("family-mic",FamilyMic);`;

export function useLiveMic(
  push: (
    data: Int16Array | Float32Array,
    rate: number,
    channels: number,
  ) => void,
) {
  const audio = useRef<AudioContext | null>(null);
  const mic = useRef<MediaStream | null>(null);
  const worklet = useRef<AudioWorkletNode | null>(null);
  return {
    async prepare() {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        !window.AudioContext ||
        !window.AudioWorkletNode
      )
        throw new Error(
          "El directo requiere HTTPS y un navegador compatible. Puedes usar el dictado por grabación.",
        );
      const ctx = new AudioContext();
      audio.current = ctx;
      await ctx.resume();
      const url = URL.createObjectURL(
        new Blob([processor], { type: "text/javascript" }),
      );
      try {
        await ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      if (ctx !== audio.current) return;
      const source = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      if (ctx !== audio.current) {
        source.getTracks().forEach((t) => t.stop());
        return;
      }
      mic.current = source;
    },
    async start() {
      const ctx = audio.current;
      if (!ctx || !mic.current)
        throw new Error("No se pudo iniciar el micrófono.");
      const node = new AudioWorkletNode(ctx, "family-mic");
      worklet.current = node;
      node.port.onmessage = (e) => push(e.data, ctx.sampleRate, 1);
      ctx.createMediaStreamSource(mic.current).connect(node);
      node.connect(ctx.destination);
    },
    stop() {
      worklet.current?.port.close();
      worklet.current?.disconnect();
      worklet.current = null;
      mic.current?.getTracks().forEach((t) => t.stop());
      mic.current = null;
      void audio.current?.close().catch(() => {});
      audio.current = null;
    },
  };
}

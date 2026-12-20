import { interruption } from "./interview-flow";
// Local level detection only. The prompt itself is never part of a recording.
export function monitorInterruption(
  interrupt: () => void,
  unavailable: () => void,
) {
  let closed = false,
    stream: MediaStream | undefined,
    ctx: AudioContext | undefined,
    timer: ReturnType<typeof setInterval> | undefined;
  function stop() {
    closed = true;
    clearInterval(timer);
    stream?.getTracks().forEach((t) => t.stop());
    void ctx?.close().catch(() => {});
  }
  async function start() {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      },
    });
    if (closed) {
      stop();
      return;
    }
    if (stream.getAudioTracks()[0]?.getSettings().echoCancellation !== true)
      throw Error();
    ctx = new AudioContext();
    await ctx.resume();
    if (closed) return;
    const analyser = ctx.createAnalyser();
    ctx.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const began = performance.now();
    let count = 0;
    timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const db =
        10 *
        Math.log10(samples.reduce((n, x) => n + x * x, 0) / samples.length);
      count = interruption(count, performance.now() - began, db, true);
      if (count >= 5) {
        stop();
        interrupt();
      }
    }, 100);
  }
  void start().catch(() => {
    if (!closed) unavailable();
    stop();
  });
  return stop;
}

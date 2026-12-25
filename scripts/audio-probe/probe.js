// Isolated experiment. No account, speech service or wake word model.
const el = (id) => document.getElementById(id);
// Presentation only. Never derive the invocation from the product name.
function preview() {
  el("profile").textContent = [
    el("brand").value.trim(),
    el("phrase").value.trim(),
  ].join(" · ");
}
for (const id of ["brand", "phrase"]) el(id).oninput = preview;
preview();
const player = document.querySelector("audio");
const report = document.querySelector("pre");
let stream,
  context,
  recorder,
  analyser,
  source,
  timer,
  tone,
  clock,
  excluded,
  pausedAt;
let chunks, events, samples, lastSample;
const elapsed = () =>
  Math.round((pausedAt ?? performance.now()) - clock - excluded);
const mark = (type, extra = {}) =>
  events.push({ type, ms: elapsed(), ...extra });

function cancelReply() {
  if (!tone) return;
  tone.onended = null;
  tone.stop();
  tone = null;
  mark("cancel");
}
function release() {
  clearInterval(timer);
  cancelReply();
  stream?.getTracks().forEach((track) => track.stop());
  if (context?.state !== "closed") void context?.close();
}
function render() {
  const active = recorder?.state === "recording";
  el("reply").disabled =
    !active || document.hidden || Boolean(tone) || context.state !== "running";
  el("pause").disabled = !active && recorder?.state !== "paused";
  el("pause").textContent = active ? "Pausar" : "Continuar";
  el("stop").disabled = el("pause").disabled;
  el("status").textContent = active
    ? "Grabando"
    : recorder?.state === "paused"
      ? "En pausa"
      : "Terminada";
  report.textContent = JSON.stringify({ samples, events }, null, 2);
}
function stop() {
  if (!recorder || recorder.state === "inactive") return;
  cancelReply();
  mark("stop");
  recorder.stop();
  clearInterval(timer);
  render();
}
el("start").onclick = async () => {
  el("start").disabled = true;
  player.pause();
  if (player.src) URL.revokeObjectURL(player.src);
  player.removeAttribute("src");
  report.textContent = "";
  el("status").textContent = "Preparando micrófono…";
  try {
    context = new AudioContext();
    await context.resume();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true },
    });
    recorder = new MediaRecorder(stream, { audioBitsPerSecond: 64000 });
    chunks = [];
    events = [];
    samples = excluded = 0;
    pausedAt = null;
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      release();
      player.src = URL.createObjectURL(
        new Blob(chunks, { type: recorder.mimeType }),
      );
      render();
      el("start").disabled = false;
    };
    recorder.onerror = () => {
      mark("recorder-error");
      stop();
    };
    stream.getAudioTracks()[0].onended = () => {
      mark("track-ended");
      stop();
    };
    recorder.start(1000);
    clock = lastSample = performance.now();
    mark("start");
    render();
    // Analysis is a read-only branch. It never feeds the speaker or recorder.
    try {
      source = context.createMediaStreamSource(stream);
      analyser = context.createAnalyser();
      source.connect(analyser);
      const data = new Float32Array(analyser.fftSize);
      timer = setInterval(() => {
        if (document.hidden || recorder.state !== "recording") return;
        try {
          analyser.getFloatTimeDomainData(data);
          if (data.some((x) => Math.abs(x) > 0.001)) samples++;
          lastSample = performance.now();
        } catch {
          clearInterval(timer);
          mark("analysis-error");
        }
      }, 40);
    } catch {
      mark("analysis-unavailable");
    }
  } catch (error) {
    release();
    el("status").textContent = error.message;
    el("start").disabled = false;
  }
};
el("reply").onclick = () => {
  if (el("reply").disabled) return;
  const gain = context.createGain();
  gain.gain.value = 0.035;
  gain.connect(context.destination);
  tone = context.createOscillator();
  tone.frequency.value = 1700;
  tone.connect(gain);
  tone.onended = () => {
    tone = null;
    mark("ended");
    render();
  };
  mark("reply", {
    audioMs: Math.round(context.currentTime * 1000),
    sampleAge: Math.round(performance.now() - lastSample),
  });
  tone.start();
  tone.stop(context.currentTime + 0.22);
  render();
};
el("stop").onclick = stop;
el("pause").onclick = () => {
  if (recorder.state === "recording") {
    cancelReply();
    pausedAt = performance.now();
    recorder.pause();
    mark("pause");
  } else {
    excluded += performance.now() - pausedAt;
    pausedAt = null;
    recorder.resume();
    mark("resume");
  }
  render();
};
document.addEventListener("visibilitychange", () => {
  if (!recorder || recorder.state === "inactive") return;
  if (document.hidden) cancelReply();
  mark(document.hidden ? "hidden" : "visible");
  render();
});
for (const event of ["offline", "online"])
  window.addEventListener(event, () => {
    if (recorder?.state === "recording") mark(event);
  });
navigator.mediaDevices?.addEventListener("devicechange", () => {
  if (recorder?.state === "recording") mark("device-change");
});
window.addEventListener("pagehide", () => {
  stop();
  release();
});

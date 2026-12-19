import { fromByteArray } from "base64-js";

// Deliver mono 16 kHz PCM in 100 ms packets, preserving fractional phase across callbacks.
export function pcmPackets(send: (bytes: Uint8Array) => void) {
  let samples = new Int16Array(1600),
    used = 0,
    phase = 0,
    sum = 0,
    count = 0;
  function flush() {
    if (used) send(new Uint8Array(samples.buffer, 0, used * 2));
    samples = new Int16Array(1600);
    used = 0;
  }
  return {
    flush,
    push(data: Int16Array | Float32Array, rate: number, channels = 1) {
      if (rate < 16000 || channels < 1)
        throw new Error("Frecuencia de micrófono incompatible");
      const scale = data instanceof Float32Array ? 32768 : 1;
      for (let i = 0; i < data.length; i += channels) {
        sum += data[i] * scale;
        count++;
        phase += 16000;
        if (phase < rate) continue;
        phase -= rate;
        samples[used++] = Math.max(
          -32768,
          Math.min(32767, Math.round(sum / count)),
        );
        sum = 0;
        count = 0;
        if (used === samples.length) flush();
      }
    },
  };
}

export function liveScribe(
  token: string,
  events: {
    ready: () => void;
    text: (confirmed: string, partial: string) => void;
    end: (text: string, interrupted: boolean) => void;
  },
) {
  const url =
    "wss://api.elevenlabs.io/v1/speech-to-text/realtime?model_id=scribe_v2_realtime&language_code=es&audio_format=pcm_16000&commit_strategy=vad&vad_silence_threshold_secs=0.8&token=" +
    encodeURIComponent(token);
  const socket = new WebSocket(url);
  let confirmed = "",
    partial = "",
    closed = false,
    stopping = false,
    ready = false;
  let timer = setTimeout(() => end(true), 12000);
  function close() {
    closed = true;
    clearTimeout(timer);
    socket.onmessage = socket.onerror = socket.onclose = null;
    socket.close();
  }
  function end(interrupted: boolean) {
    if (closed) return;
    close();
    events.end(
      [confirmed, partial].filter(Boolean).join(" "),
      interrupted || !!partial,
    );
  }
  function send(bytes: Uint8Array, commit = false) {
    if (closed || !ready || stopping) return;
    if (socket.readyState !== 1 || socket.bufferedAmount > 160000)
      return end(true);
    try {
      socket.send(
        JSON.stringify({
          message_type: "input_audio_chunk",
          audio_base_64: fromByteArray(bytes),
          sample_rate: 16000,
          commit,
        }),
      );
    } catch {
      end(true);
    }
  }
  socket.onclose = socket.onerror = () => end(true);
  socket.onmessage = ({ data }) => {
    if (closed) return;
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return end(true);
    }
    if (m.message_type === "session_started" && !ready) {
      clearTimeout(timer);
      ready = true;
      events.ready();
      return;
    }
    if (m.message_type === "partial_transcript") partial = m.text?.trim() || "";
    else if (m.message_type === "committed_transcript") {
      confirmed = [confirmed, m.text?.trim()].filter(Boolean).join(" ");
      partial = "";
    } else if (m.error || /error|limited|exceeded|failure/.test(m.message_type))
      return end(true);
    else return;
    events.text(confirmed, partial);
  };
  const pcm = pcmPackets(send);
  return {
    push: pcm.push,
    finish() {
      if (closed || stopping) return;
      pcm.flush();
      send(new Uint8Array(3200), true);
      if (closed) return;
      stopping = true;
      timer = setTimeout(() => end(false), 2500);
    },
    cancel() {
      if (!closed) close();
    },
  };
}

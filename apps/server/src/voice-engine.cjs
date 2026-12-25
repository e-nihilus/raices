// Run native inference in a separate process, outside the API event loop.
const { Vad, SpeakerEmbeddingExtractor } = require("sherpa-onnx-node");
const { execFileSync } = require("node:child_process");
const { join } = require("node:path");
const [dir, file] = process.argv.slice(2);
const groups = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
const sampleRate = 16000;
const options = { provider: "cpu", numThreads: 1, debug: false };
const extractor = new SpeakerEmbeddingExtractor({
  ...options,
  model: join(dir, "camp.onnx"),
});
function speech(samples) {
  const vad = new Vad(
    {
      ...options,
      sampleRate,
      sileroVad: {
        model: join(dir, "vad.onnx"),
        threshold: 0.5,
        minSilenceDuration: 0.3,
        minSpeechDuration: 0.25,
        windowSize: 512,
        maxSpeechDuration: 15,
      },
    },
    45,
  );
  for (let i = 0; i + 512 <= samples.length; i += 512)
    vad.acceptWaveform(samples.subarray(i, i + 512));
  vad.flush();
  const chunks = [];
  while (!vad.isEmpty()) {
    chunks.push(vad.front(false).samples);
    vad.pop();
  }
  const result = new Float32Array(chunks.reduce((n, x) => n + x.length, 0));
  let offset = 0;
  for (const x of chunks) {
    result.set(x, offset);
    offset += x.length;
  }
  return result;
}
function vector(samples) {
  const stream = extractor.createStream();
  stream.acceptWaveform({ sampleRate, samples });
  stream.inputFinished();
  const values = extractor.compute(stream, false);
  const norm = Math.hypot(...values);
  if (!norm) throw Error("Invalid voice");
  return Array.from(values, (x) => x / norm);
}
function processGroup(intervals) {
  const filter = intervals
    ? [
        "-af",
        "asetpts=PTS-STARTPTS,aselect='" +
          intervals
            .map(([start, end]) => "between(t," + start + "," + end + ")")
            .join("+") +
          "',asetpts=N/SR/TB",
      ]
    : [];
  const bytes = execFileSync(
    "ffmpeg",
    [
      "-nostdin",
      "-v",
      "error",
      "-protocol_whitelist",
      "file",
      "-format_whitelist",
      "mov,matroska,webm,wav,mp3,flac,ogg,aac",
      "-t",
      String(intervals ? intervals.at(-1)[1] + 0.1 : 36),
      "-i",
      file,
      "-vn",
      ...filter,
      "-t",
      intervals ? "15" : "36",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-f",
      "f32le",
      "pipe:1",
    ],
    { maxBuffer: 3000000, timeout: 30000 },
  );
  const samples = new Float32Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.length / 4,
  );
  if (
    !intervals &&
    (samples.length < 14 * sampleRate || samples.length > 35 * sampleRate)
  )
    return null;
  const voiced = speech(samples);
  if (voiced.length < (intervals ? 3 : 9) * sampleRate) return null;
  const mid = Math.floor(voiced.length / 2);
  const a = vector(voiced.slice(0, mid)),
    b = vector(voiced.slice(mid));
  if (a.reduce((sum, x, i) => sum + x * b[i], 0) < 0.35) return null;
  return vector(voiced);
}
process.stdout.write(JSON.stringify(groups.map(processGroup)));

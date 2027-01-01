// Portable detector checks and macOS acoustic smoke test. Synthetic voices only. No account or network.
import { execFileSync } from "node:child_process";
import { mkdtempSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import {
  wakeDetector,
  wakePhrase,
} from "../apps/mobile/src/lib/wake-phrase.ts";
const { spectrum, listenForPhrase, profiles } = new Function(
  wakeDetector + ";return {spectrum,listenForPhrase,profiles}",
)();
if (process.argv.includes("--synthetic")) {
  // Regression only: these are the detector's own reference sequences.
  const sequences = profiles.flat();
  assert.ok(sequences.length > 0);
  for (const sequence of sequences) {
    assert.ok([...sequence, ...Array(10).fill(null)].some(listenForPhrase()));
  }
  for (const hz of [0, 440, 1000]) {
    const scan = listenForPhrase();
    const pcm = Float32Array.from(
      { length: 160 },
      (_, i) => 0.1 * Math.sin((2 * Math.PI * hz * i) / 8000),
    );
    for (let i = 0; i < 300; i++) assert.equal(scan(spectrum(pcm)), 0);
  }
  console.log(sequences.length, "referencias, silencio y tonos OK");
  process.exit(0);
}

const voices = process.env.WAKE_UNSEEN
  ? [
      "Sandy (Español (España))",
      "Grandpa (Español (México))",
      "Rocko (Español (España))",
    ]
  : [
      "Paulina",
      "Mónica",
      "Eddy (Español (España))",
      "Flo (Español (México))",
      "Reed (Español (España))",
    ];
const cache = process.env.WAKE_FIXTURES;
const dir = cache || mkdtempSync(join(tmpdir(), "wake-test-"));
const dialogue =
  "Cuando era pequeño nos reuníamos los domingos en la cocina. Oye, ¿recuerdas a la abuela? Sí, aquella casa de los olivos, cerca de Jaén. ¿Te acuerdas de mis orígenes? Oye, María, dile a Felipe que venga. Qué recuerdos. ¿Cuándo vinieron tus primos a Madrid? Fue antes de la boda de Ana, ese verano. Oye, el origen de esa historia es muy curioso. Lo dijo ayer mi hermano. Estos días son para compartir con los abuelos.";
function frames(voice: string, suffix: string, rate: number, text: string) {
  const path = join(dir, voice + suffix + ".aiff");
  if (!existsSync(path))
    execFileSync("say", ["-v", voice, "-r", String(rate), "-o", path, text]);
  const bytes = execFileSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-i",
      path,
      "-ar",
      "8000",
      "-ac",
      "1",
      "-f",
      "f32le",
      "pipe:1",
    ],
    { maxBuffer: 4000000 },
  );
  const pcm = new Float32Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.length / 4,
  );
  const features = [];
  for (let i = 0; i + 160 <= pcm.length; i += 160)
    features.push(spectrum(pcm.subarray(i, i + 160)));
  return features;
}
try {
  const chats = voices.map((voice) => frames(voice, ".chat", 175, dialogue));
  const minutes = Number(process.env.WAKE_MINUTES || 2);
  let total = 0,
    falseMatches = 0,
    framesTested = 0;
  for (const voice of voices) {
    let detected = 0;
    for (const rate of [150, 165, 175, 190, 205]) {
      const scene = frames(
        voice,
        "-" + rate,
        rate,
        wakePhrase +
          ". ¿Quién es la madre de Alba? El verano pasado visitamos la casa de nuestros abuelos. Oye, Felipe. Hola, cómo estás. Oye, Carmen. ¿Qué nos cuentas hoy? " +
          wakePhrase,
      );
      const match = listenForPhrase();
      let last = -100;
      for (let i = 0; i < scene.length; i++) {
        if (!match(scene[i]) || i - last < 45) continue;
        last = i;
        if (i < 90 || i > scene.length - 70) detected++;
        else falseMatches++;
      }
    }
    const scan = listenForPhrase();
    let last = -100,
      n = 0;
    for (let cycle = 0; n < (minutes * 60 * 50) / voices.length; cycle++) {
      for (const feature of chats[cycle % chats.length]) {
        if (scan(feature) && n - last >= 45) {
          last = n;
          falseMatches++;
        }
        n++;
      }
    }
    framesTested += n;
    total += detected;
    console.log({ voice, detected, falseMatches });
  }
  console.log({ total, falseMatches, minutesReplayed: framesTested / 3000 });
  assert.ok(total >= voices.length * 9);
  assert.equal(falseMatches, 0);
} finally {
  if (!cache) rmSync(dir, { recursive: true, force: true });
}

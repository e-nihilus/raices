import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import express from "express";
const { chromium } = createRequire(
  resolve(process.env.M0_TOOLS || ".", "package.json"),
)("playwright-core");
const dir = mkdtempSync(join(tmpdir(), "audio-probe-"));
const wav = join(dir, "input.wav");
const rate = 48000;
const frequencies = Array.from({ length: 10 }, (_, i) => 400 + 100 * i);
// Ten distinguishable 700 ms markers with 300 ms of silence between them.
const pcm = Buffer.alloc(12 * rate * 2);
for (const [i, hz] of frequencies.entries()) {
  for (let j = 0; j < rate * 0.7; j++) {
    pcm.writeInt16LE(
      Math.round(10000 * Math.sin((2 * Math.PI * hz * j) / rate)),
      2 * ((i + 0.5) * rate + j),
    );
  }
}
execFileSync(
  "ffmpeg",
  [
    "-loglevel",
    "error",
    "-f",
    "s16le",
    "-ar",
    String(rate),
    "-ac",
    "1",
    "-i",
    "pipe:0",
    wav,
  ],
  { input: pcm },
);
const server = express()
  .use(express.static("scripts/audio-probe"))
  .listen(0, "127.0.0.1");
await once(server, "listening");
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--use-file-for-fake-audio-capture=" + wav,
      "--mute-audio",
    ],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    window.opens = 0;
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      window.opens++;
      return (window.capture = await original(constraints));
    };
  });
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.fill("#brand", "Raíces");
  await page.fill("#phrase", "Oye, Felipe");
  await page.click("#start");
  await page.waitForFunction(
    () => !document.querySelector("#reply").disabled,
    null,
    { timeout: 5000 },
  );
  for (let i = 0; i < 10; i++) {
    if (i === 3) await page.context().setOffline(true);
    if (i === 6) await page.context().setOffline(false);
    await page.evaluate(async (i) => {
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(0, 650 + 1000 * i - elapsed())),
      );
      document.querySelector("#reply").click();
    }, i);
  }
  await page.waitForTimeout(900);
  await page.click("#stop");
  await page.waitForFunction(() => document.querySelector("audio").src);
  const result = await page.evaluate(async () => {
    const bytes = new Uint8Array(
      await (await fetch(document.querySelector("audio").src)).arrayBuffer(),
    );
    return {
      events,
      samples,
      opens: window.opens,
      state: window.capture.getAudioTracks()[0].readyState,
      bytes: Array.from(bytes),
    };
  });
  const file = join(dir, "result.webm");
  writeFileSync(file, Buffer.from(result.bytes));
  const decoded = execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-i",
    file,
    "-ac",
    "1",
    "-ar",
    "8000",
    "-f",
    "f32le",
    "pipe:1",
  ]);
  const signal = new Float32Array(
    decoded.buffer,
    decoded.byteOffset,
    decoded.length / 4,
  );
  // Measure energy at the injected frequencies over non-overlapping 20 ms windows.
  function runs(hz) {
    const periods = [];
    for (let offset = 0; offset + 160 <= signal.length; offset += 160) {
      let a = 0,
        b = 0,
        power = 0;
      for (let j = 0; j < 160; j++) {
        const angle = (2 * Math.PI * hz * j) / 8000;
        power += signal[offset + j] ** 2;
        a += signal[offset + j] * Math.cos(angle);
        b += signal[offset + j] * Math.sin(angle);
      }
      if (Math.hypot(a, b) / 80 < 0.01) continue;
      // Require a dominant input tone to reject spectral leakage at transitions.
      // Keep the output check independent, even when louder input overlaps it.
      if (hz !== 1700 && a * a + b * b < 0.6 * 80 * power) continue;
      const t = offset / 8;
      if (periods.at(-1)?.end === t) periods.at(-1).end += 20;
      else periods.push({ start: t, end: t + 20 });
    }
    // A single frame at an edge is not a sustained tone.
    return periods.filter(({ start, end }) => end - start >= 40);
  }
  const markers = frequencies.map(runs);
  const replies = result.events.filter((e) => e.type === "reply");
  const drift = replies.map((e) => e.audioMs - e.ms);
  console.log({
    durationMs: signal.length / 8,
    markers: markers.flat(),
    analysisFrames: result.samples,
    replies: replies.length,
    clockSpreadMs: Math.max(...drift) - Math.min(...drift),
    outputLeak: runs(1700),
  });
  assert.equal(result.opens, 1);
  assert.equal(result.state, "ended");
  assert.ok(result.samples > 100);
  assert.equal(replies.length, 10);
  assert.equal(result.events.filter((e) => e.type === "ended").length, 10);
  for (const type of ["offline", "online"])
    assert.ok(result.events.some((e) => e.type === type));
  assert.ok(Math.max(...drift) - Math.min(...drift) < 100);
  assert.deepEqual(runs(1700), []);
  markers.forEach((list, i) => {
    assert.equal(list.length, 1);
    const { start, end } = list[0];
    assert.ok(Math.abs(start - 500 - i * 1000) <= 120);
    assert.ok(Math.abs(end - start - 700) <= 60);
    assert.ok(start < replies[i].ms && replies[i].ms < end);
  });
  assert.equal(await page.textContent("#profile"), "Raíces · Oye, Felipe");
  await page.evaluate(() => {
    AudioContext.prototype.createAnalyser = () => {
      throw Error("simulated failure");
    };
  });
  await page.fill("#brand", "Otra app");
  await page.fill("#phrase", "Otra frase");
  await page.click("#start");
  await page.click("#reply");
  await page.click("#pause");
  assert.ok(await page.isDisabled("#reply"));
  await page.waitForTimeout(350);
  await page.click("#pause");
  await page.waitForTimeout(1000);
  await page.click("#stop");
  await page.waitForFunction(() => !document.querySelector("#start").disabled);
  const second = await page.evaluate(() => events);
  assert.ok(second.some((e) => e.type === "analysis-unavailable"));
  assert.ok(
    await page.evaluate(
      async () =>
        (await (await fetch(document.querySelector("audio").src)).blob()).size >
        1000,
    ),
  );
  assert.ok(second.some((e) => e.type === "cancel"));
  assert.ok(
    Math.abs(
      second.find((e) => e.type === "pause").ms -
        second.find((e) => e.type === "resume").ms,
    ) < 20,
  );
  assert.deepEqual(errors, []);
  console.log(
    "OK · captura compartida, solapamiento, desconexión, pausa y cierre",
  );
} finally {
  await browser?.close();
  server.close();
  rmSync(dir, { recursive: true, force: true });
}

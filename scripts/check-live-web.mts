// Run against a localhost web export. All API traffic goes to an isolated fixture.
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import express from "express";
import assert from "node:assert/strict";
const { chromium } = createRequire(
  resolve(process.env.M0_TOOLS || ".", "package.json"),
)("playwright-core");
if (
  process.env.DATABASE_URL ||
  process.env.SUPABASE_URL ||
  process.env.OPENAI_API_KEY ||
  process.env.ELEVENLABS_API_KEY
)
  throw Error("Solo entornos aislados");
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "origins-live-"));
const web = "http://127.0.0.1:39775";
process.env.ALLOWED_ORIGINS = web;
const { createDatabase } = await import("../apps/server/src/db.ts");
const { createApp } = await import("../apps/server/test/legacy-fixture.ts");
const db = createDatabase(":memory:");
const api = createApp(db).listen(39776, "127.0.0.1");
const root = resolve(process.argv[2] || "apps/mobile/dist");
const site = express()
  .use(express.static(root))
  .use((req, res) => res.sendFile(join(root, "index.html")))
  .listen(39775, "127.0.0.1");
const wakeTest = process.env.CHECK_WAKE === "1";
const input = join(process.env.DATA_DIR, "wake.wav");
if (wakeTest) {
  const clips: Buffer[] = [];
  for (const [i, phrase] of [
    "Oye, Origins",
    "Oye, Origins",
    "Oye, Felipe. Estamos hablando en familia.",
    "Oye, Origins",
    "Oye, Origins ¿Quién es la madre de Alba?",
    "¿Y dónde nació?",
    "¿Y cuándo?",
    "Gracias, Origins.",
    "En la casa del pueblo vivía Vera.",
    "Oye, Origins ¿Qué acaba de decir la abuela?",
    "Marca este momento.",
    "Deshaz la última marca.",
    "Marca este momento.",
  ].entries()) {
    const file = join(process.env.DATA_DIR, i + ".aiff");
    execFileSync("say", [
      "-v",
      "Paulina",
      "-r",
      String([155, 185, 170, 165, 180][i] ?? 165),
      "-o",
      file,
      phrase,
    ]);
    clips.push(
      Buffer.alloc(96000 * [1, 1, 1, 1, 7, 5, 5, 5, 4, 2, 5, 5, 5][i]),
      execFileSync("ffmpeg", [
        "-loglevel",
        "error",
        "-i",
        file,
        "-ar",
        "48000",
        "-ac",
        "1",
        "-f",
        "s16le",
        "pipe:1",
      ]),
    );
  }
  clips.push(Buffer.alloc(96000 * 16));
  execFileSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-f",
      "s16le",
      "-ar",
      "48000",
      "-ac",
      "1",
      "-i",
      "pipe:0",
      input,
    ],
    { input: Buffer.concat(clips) },
  );
}
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--mute-audio",
    ...(wakeTest ? ["--use-file-for-fake-audio-capture=" + input] : []),
  ],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.setDefaultTimeout(9000);
try {
  const apiUrl = "http://127.0.0.1:39776";
  const session = await (
    await fetch(apiUrl + "/fixtures/legacy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "Directo", password: randomUUID() }),
    })
  ).json();
  await page.addInitScript(
    (s) => localStorage.setItem("raices-account-session-v1", JSON.stringify(s)),
    session,
  );
  let failed = false;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === web) return route.continue();
    if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1")
      return route.abort();
    if (url.pathname === "/interview/live") {
      const headers = { "Access-Control-Allow-Origin": web };
      if (!failed) {
        failed = true;
        return route.fulfill({
          status: 502,
          headers,
          json: { error: "Sin conexión de voz" },
        });
      }
      const offer = route.request().postDataJSON().sdp;
      const answer = await page.evaluate(async (sdp) => {
        const peer = new RTCPeerConnection();
        window.testPeer = peer;
        peer.ondatachannel = (event) => {
          const channel = event.channel;
          channel.onmessage = ({ data }) => {
            if (JSON.parse(data).type === "response.create") {
              channel.send(
                JSON.stringify({ type: "output_audio_buffer.started" }),
              );
              channel.send(
                JSON.stringify({
                  type: "response.output_audio_transcript.done",
                  transcript: "¿Cómo era tu pueblo?",
                }),
              );
              channel.send(
                JSON.stringify({ type: "output_audio_buffer.stopped" }),
              );
            }
          };
        };
        await peer.setRemoteDescription({ type: "offer", sdp });
        await peer.setLocalDescription(await peer.createAnswer());
        if (peer.iceGatheringState !== "complete")
          await new Promise<void>((resolve) => {
            peer.onicegatheringstatechange = () => {
              if (peer.iceGatheringState === "complete") resolve();
            };
          });
        return peer.localDescription.sdp;
      }, offer);
      return route.fulfill({ headers, json: { sdp: answer } });
    }
    const response = await route.fetch({
      url: apiUrl + url.pathname + url.search,
    });
    await route.fulfill({ response });
  });
  page.on("pageerror", (error) => console.error(error.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  if (!wakeTest) {
    await page.goto(web + "/interview");

    await click("Empezar en directo");
    await page.getByText("Sin conexión de voz").waitFor();
    await click("Empezar en directo");
    await page.getByText("¿Cómo era tu pueblo?").waitFor();
    await click("Silenciar micrófono");
    await click("Activar micrófono");
    await page.waitForTimeout(1200);
    await click("Terminar y guardar");
    await page.waitForURL(/saved/);
    const saved = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const req = indexedDB.open("raices-audio");
        req.onsuccess = () => resolve(req.result);
      });
      const blobs = await new Promise<Blob[]>((resolve) => {
        const req = db.transaction("audio").objectStore("audio").getAll();
        req.onsuccess = () => resolve(req.result);
      });
      return blobs.map((blob) => blob.size);
    });
    assert.equal(saved.length, 1);
    assert.ok(saved[0] > 0);
    console.log(
      "Directo, reintento, pregunta, silencio y guardado local OK",
      saved,
    );
  }
  // Use the same isolated account and a synthetic archive. No real family data.
  await page.route("**/library", async (route) => {
    const response = await route.fetch({ url: apiUrl + "/library" });
    const library = await response.json();
    library.people = ["Alba", "Vera"].map((name) => ({
      id: name,
      name,
      aliases: [],
      candidateIds: [],
    }));
    library.conversations.push({
      id: "memory",
      title: "La casa del río",
      createdAt: new Date().toISOString(),
      duration: 90,
      status: "ready",
      summary: "",
      error: null,
      events: [],
      claims: [],
      bookmarks: [],
      segments: [
        {
          id: "s",
          start: 42,
          end: 45,
          speaker: "Hablante 1",
          text: "Vera es madre de Alba.",
        },
        {
          id: "birth",
          start: 49,
          end: 50,
          speaker: "Hablante 1",
          text: "Vera nació en Jaén en 1940.",
        },
      ],
    });
    await route.fulfill({ response, json: library });
  });
  const sound = execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=550:duration=2",
    "-f",
    "mp3",
    "pipe:1",
  ]);
  let questions = 0;
  await page.route("**/archive/voice/question", async (route) => {
    questions++;
    assert.ok(route.request().postDataBuffer()!.length > 1000);
    if (wakeTest) {
      const encoded = route
        .request()
        .postDataBuffer()!
        .toString()
        .match(/UklGR[A-Za-z0-9+/=]+/)?.[0];
      assert.ok(encoded);
      const wav = Buffer.from(encoded, "base64");
      assert.equal(wav.toString("ascii", 8, 12), "WAVE");
      assert.ok(wav.length > 16000 && wav.length <= 240044);
      const text = [
        "¿Quién es la madre de Alba?",
        "¿Y dónde nació?",
        "¿Y cuándo?",
        "Gracias, Origins.",
        "¿Qué acaba de decir la abuela?",
        "En la casa del pueblo vivía Vera.",
        "Marca este momento.",
        "Deshaz la última marca.",
        "Marca este momento.",
      ][questions - 1];
      assert.ok(text);
      return route.fulfill({ json: { text } });
    }
    if (questions === 2)
      return route.fulfill({
        status: 503,
        json: { error: "Fallo simulado de voz" },
      });
    return route.fulfill({ json: { text: "¿Quién es la madre de Alba?" } });
  });
  await page.route("**/archive/voice/read", async (route) => {
    assert.match(
      route.request().postDataJSON().text,
      wakeTest && questions >= 7
        ? questions === 8
          ? /Última marca eliminada/
          : /Momento marcado en/
        : wakeTest && questions === 6
          ? /En esta conversación.*vivía Vera/
          : wakeTest && questions > 1
            ? /Vera nació en Jaén en 1940/
            : /Vera es madre de Alba/,
    );
    await route.fulfill({ json: { speechUrl: "/test-answer.mp3" } });
  });
  await page.route("**/test-answer.mp3", (route) =>
    route.fulfill({ contentType: "audio/mpeg", body: sound }),
  );
  await page.goto(web + "/");
  await page.getByRole("switch", { name: /Consultas por voz/ }).click();
  if (wakeTest) {
    await page.getByRole("switch", { name: /Activar con/ }).click();
    await click("Empezar a grabar en modo Escuchar");
    await page.getByText(/Repite «Oye, Origins»/).waitFor();
    await page.getByText(/Di «Oye, Origins» y haz/).waitFor();
    await page.waitForTimeout(3300);
    assert.equal(questions, 0);
    await page.getByText("Escuchando pregunta…").waitFor();
    await page.getByText("No se oyó una pregunta.").waitFor();
    assert.equal(questions, 0);
    await page.getByText("Escuchando pregunta…").waitFor();
    await page.getByText("Respondiendo en voz alta…").waitFor();
    for (let i = 0; i < 3; i++) {
      await page.getByText("Puedes seguir preguntando").waitFor();
      await page.getByText("Escuchando pregunta…").waitFor();
    }
    await page.getByText(/Di «Oye, Origins» y haz/).waitFor();
    assert.equal(questions, 4);
    await click("Permitir contexto reciente");
    await page.getByText("Escuchando pregunta…").waitFor({ timeout: 15000 });
    await page.getByText(/En esta conversación se oyó/).waitFor();
    await page.getByText("1 momento marcado").waitFor();
    await page.getByText("1 momento marcado").waitFor({ state: "detached" });
    await page.getByText("1 momento marcado").waitFor();
    await page.getByText("Puedes seguir preguntando").waitFor();
    await page.getByText(/Di «Oye, Origins» y haz/).waitFor();
    await click("Desactivar «Oye, Origins»");
    await click("Terminar y guardar recuerdo");
    await page.waitForURL(/saved/);
    assert.equal(questions, 9);
    const saved = await page.evaluate(
      (id) =>
        JSON.parse(
          localStorage.getItem("raices-library-" + id + "-v1")!,
        ).conversations.find((c) => c.title === "Una conversación familiar"),
      session.user.id,
    );
    assert.deepEqual(saved.bookmarks, [
      saved.assistantRanges.filter((r) => r.kind === "question").at(-1).start,
    ]);
    console.log(
      "Ajuste, distractor, activación, repreguntas, cierre por voz, contexto reciente, marca, deshacer, silencio y guardado OK",
    );
  } else {
    await click("Empezar a grabar en modo Escuchar");
    await click("Preguntar ahora");
    const field = page.getByLabel("Pregunta al archivo");
    await field.fill("¿Quién es la madre de Alba?");
    await click("Consultar");
    await page.getByText(/Según la fuente, Vera es madre de Alba/).waitFor();
    await click("Ver fuentes (1)");
    await page.getByText(/La casa del río.*00:42/).waitFor();
    await click("Hito clave");
    await click("Deshacer última marca");
    await click("Hito clave");
    await page.waitForTimeout(1200);
    await click("Pausar");
    await click("Continuar");
    await click("Preguntar ahora");
    assert.equal(await field.inputValue(), "");
    await field.fill("¿Quién es mi abuelo?");
    await field.press("Enter");
    await page.getByText(/Escribe el nombre de la persona/).waitFor();
    await click("Cerrar");
    await click("Preguntar ahora");
    assert.equal(await field.inputValue(), "");
    await click("Preguntar por voz");
    await page.waitForTimeout(800);
    await click("Enviar pregunta");
    await page.getByText("Respondiendo en voz alta…").waitFor();
    await page.waitForTimeout(400);
    await click("Detener voz");
    await click("Preguntar por voz");
    await page.waitForTimeout(700);
    await click("Enviar pregunta");
    await page.getByText("Fallo simulado de voz").waitFor();
    await click("Preguntar por voz");
    await page.waitForTimeout(400);
    await click("Cancelar consulta");
    await click("Cerrar");
    // Seven more turns including a complete playback and a save mid-answer.
    for (let turn = 0; turn < 7; turn++) {
      await click("Preguntar por voz");
      await page.waitForTimeout(500);
      await click("Enviar pregunta");
      await page.getByText("Respondiendo en voz alta…").waitFor();
      await page.waitForTimeout(250);
      if (turn === 0)
        await page.getByRole("button", { name: "Preguntar por voz" }).waitFor();
      else if (turn < 6) await click("Detener voz");
    }
    // Fail only the next audio write in this isolated browser.
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === "audio") {
          IDBObjectStore.prototype.put = put;
          throw new DOMException("Sin espacio", "QuotaExceededError");
        }
        return put.apply(this, args);
      };
    });
    await click("Terminar y guardar recuerdo");
    await click("Reintentar guardado");
    await page.waitForURL(/saved/);
    const recording = await page.evaluate(
      (id) =>
        JSON.parse(
          localStorage.getItem("raices-library-" + id + "-v1")!,
        ).conversations.find(
          (item) => item.title === "Una conversación familiar",
        ),
      session.user.id,
    );
    assert.equal(questions, 9);
    assert.deepEqual(
      recording.assistantRanges.map((r) => r.kind),
      [
        "question",
        "answer",
        "question",
        "question",
        ...Array(7).fill(["question", "answer"]).flat(),
      ],
    );
    assert.ok(
      recording.assistantRanges.every(
        (r) => r.start < r.end && r.end <= recording.duration,
      ),
    );
    assert.equal(recording.bookmarks.length, 1);
    assert.ok(recording.duration >= 1);
    assert.ok(recording.audioUri.startsWith("idb:"));
    for (let attempt = 0; attempt < 50; attempt++) {
      if (
        (
          await db.all("SELECT id FROM conversations WHERE id=?", [
            recording.id,
          ])
        ).length
      )
        break;
      await page.waitForTimeout(100);
    }
    const [stored] = await db.all(
      "SELECT bookmarks FROM conversations WHERE id=?",
      [recording.id],
    );
    assert.deepEqual(
      JSON.parse(stored.bookmarks).assistantRanges,
      recording.assistantRanges,
    );
    console.log(
      "Escuchar, consulta con fuente, hito, pausa, cierre y reintento tras fallo de espacio OK",
    );
  }
} catch (error) {
  console.error((await page.locator("body").innerText()).slice(0, 600));
  throw error;
} finally {
  await browser.close();
  api.close();
  site.close();
  await db.close();
}

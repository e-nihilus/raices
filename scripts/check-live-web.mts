// Run against a localhost web export. All API traffic goes to an isolated fixture.
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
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
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.OPENAI_API_KEY ||
  process.env.ELEVENLABS_API_KEY
)
  throw Error("Solo entornos aislados");
const dir = mkdtempSync(join(tmpdir(), "origins-live-"));
process.env.DATA_DIR = dir;
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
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
    "Oye, Felipe. Estamos hablando en familia.",
    "Oye, Origins",
    "Oye, Origins ¿Quién es la madre de Alba?",
    "¿Y dónde nació?",
    "¿Y cuándo?",
    "Gracias, Origins.",
    "En la casa del pueblo vivía Vera.",
    "Oye, Origins ¿Qué acaba de decir la abuela?",
    "Recuerda este momento.",
    "Deshaz la última marca.",
    "Recuerda este momento.",
  ].entries()) {
    const file = join(process.env.DATA_DIR, i + ".aiff");
    execFileSync("say", [
      "-v",
      "Paulina",
      "-r",
      String([170, 165, 180][i] ?? 165),
      "-o",
      file,
      phrase,
    ]);
    clips.push(
      Buffer.alloc(96000 * [1, 1, 7, 5, 5, 5, 4, 2, 5, 5, 5][i]),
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
  executablePath: process.env.CHROMIUM_PATH,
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
    if (
      url.origin === "https://origins.test" &&
      url.pathname.startsWith("/api/")
    )
      url.pathname = url.pathname.slice(4);
    else if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1")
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
      const { sdp: offer, questions } = route.request().postDataJSON();
      assert.deepEqual(questions, ["¿Cómo era tu pueblo?"]);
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
  page.on("pageerror", (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  if (!wakeTest && !process.env.CHECK_VOICE_UI) {
    await db.all(
      "INSERT INTO people(id,name,family_id) SELECT ?, 'Eva Pérez', family_id FROM app_family_members WHERE user_id=?",
      [randomUUID(), session.user.id],
    );
    await page.route("**/api/health", (route) =>
      route.fulfill({
        json: { liveInterviewConfigured: true },
        headers: { "Access-Control-Allow-Origin": web },
      }),
    );
    await page.goto(web);
    await click("Participantes (0) · Elegir");
    await click("Añadir a Eva Pérez");
    await click("Participantes (1) · Cerrar");
    await click("Entrevistar");
    await click("Empezar entrevista");
    await click("Preparar entrevista");
    await click("Escribir otra pregunta");
    await page
      .getByLabel("Pregunta 1", { exact: true })
      .fill("¿Cómo era tu pueblo?");
    await click("Usar este guion");

    await click("Empezar en directo");
    await page.getByText("Sin conexión de voz").waitFor();
    await click("Empezar en directo");
    await page.getByText("¿Cómo era tu pueblo?").waitFor();
    await click("Silenciar micrófono");
    await click("Activar micrófono");
    await page.waitForTimeout(1200);
    await click("Terminar y guardar");
    await page.waitForURL(/saved/);
    await page.getByText("Eva Pérez", { exact: true }).waitFor();
    await page
      .getByText(/Guion guardado · 1/)
      .first()
      .waitFor();
    await click("Grabar otra conversación");
    await page
      .getByRole("button", { name: "Participantes (0) · Elegir" })
      .waitFor();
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
  await page.route("**/library/sync", async (route) => {
    // Request a full snapshot even if the previous interview populated the cache.
    const response = await route.fetch({
      url: apiUrl + "/library/sync",
      postData: { mode: "offline" },
    });
    const reply = await response.json();
    assert.equal(reply.type, "full");
    const library = reply.data;
    library.people = ["Alba", "Vera"].map((name) => ({
      id: name,
      name,
      aliases: [],
      candidateIds:
        process.env.CHECK_VOICE_UI && name === "Alba" ? ["Vera"] : [],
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
    await route.fulfill({ response, json: reply });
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
  let questions = 0,
    fragments = 0;
  await page.route("**/archive/voice/question", async (route) => {
    if (route.request().postDataBuffer()!.includes('name="context"')) {
      assert.ok(wakeTest);
      fragments++;
      const text =
        questions < 4
          ? "Estamos hablando en familia."
          : "En la casa del pueblo vivía Vera.";
      return route.fulfill({
        json: { segments: [{ text, start: 0, end: 1 }] },
      });
    }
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
        "Recuerda este momento.",
        "Deshaz la última marca.",
        "Recuerda este momento.",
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
      wakeTest && questions >= 6
        ? questions === 7
          ? /Última marca eliminada/
          : /Momento marcado en/
        : wakeTest && questions === 5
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
  const toggle = page.getByRole("switch", {
    name: "Consultas con «Oye, Origins»",
  });
  await toggle.waitFor();
  if (process.env.CHECK_VOICE_UI && !wakeTest) {
    await page.getByText("La casa del río").waitFor();
    await page.getByText("Familia", { exact: true }).last().click();
    await click("Herramientas");
    await click("Fusionar fichas");
    await click("Alba");
    await page.getByText("¿Alba y Vera son la misma persona?").waitFor();
    await page.getByRole("button", { name: "Sí, unir" }).waitFor();
    await click("Volver");
    await page.getByText("Familia", { exact: true }).last().click();
    await page.getByRole("button", { name: /Ver ficha de Vera/ }).waitFor();
    await page.goto(web + "/");
    await toggle.waitFor();
    console.log("Revisión de coincidencias sin confirmar la unión OK");
    const savedIds = () =>
      page.evaluate(
        (id) =>
          JSON.parse(
            localStorage.getItem("raices-library-" + id + "-v1") ?? "{}",
          ).conversations?.map((c) => c.id) ?? [],
        session.user.id,
      );
    for (const enabled of [false, true]) {
      if ((await toggle.isChecked()) !== enabled) await toggle.click();
      const before = await savedIds();
      await click("Grabar conversación");
      if (enabled) await click("Usar solo el archivo");
      await page.getByRole("button", { name: "Pausar", exact: true }).waitFor();
      const wave = page.getByLabel("Nivel de sonido del micrófono");
      await wave.waitFor();
      await page.waitForFunction(() => {
        const bars = document.querySelectorAll(
          '[aria-label="Nivel de sonido del micrófono"] > div',
        );
        return (
          bars.length === 48 &&
          Array.from(bars).some((bar) => bar.getBoundingClientRect().height > 3)
        );
      });
      assert.equal(
        await page.getByRole("button", { name: /^Deshacer marca de/ }).count(),
        0,
      );
      assert.equal(
        await page
          .getByRole("button", { name: /^(Destacar|Consultar)$/ })
          .count(),
        0,
      );
      await click("Minimizar");
      await page
        .getByRole("button", { name: /Abrir grabación · Grabando/ })
        .waitFor();
      assert.equal(await page.getByLabel("Grabar conversación").count(), 0);
      await click("Ver familia");
      await page
        .getByRole("heading", { name: "Árbol familiar", exact: true })
        .waitFor();
      assert.equal(
        await page.getByRole("button", { name: "Escuchar historias" }).count(),
        0,
      );
      assert.ok(
        await page.getByRole("button", { name: "Editar con voz" }).isDisabled(),
      );
      await page
        .getByRole("button", { name: /Abrir grabación · Grabando · 00:0[1-9]/ })
        .waitFor();
      await click("Pausar grabación");
      await page
        .getByRole("button", { name: /Abrir grabación · En pausa/ })
        .waitFor();
      await click("Continuar grabación");
      await click("Abrir árbol en pantalla completa");
      const tree = page.getByRole("dialog");
      await tree.getByRole("button", { name: "Pausar grabación" }).click();
      await tree
        .getByRole("button", { name: /Abrir grabación · En pausa/ })
        .waitFor();
      await click("Cerrar pantalla completa");
      await tree.waitFor({ state: "hidden" });
      await click("Continuar grabación");
      await page.getByText("Recuerdos", { exact: true }).last().click();
      await page
        .getByRole("button", { name: /^Abrir La casa del río\. Listo\./ })
        .first()
        .click();
      await page
        .getByText(/Podrás escuchar el audio/)
        .filter({ visible: true })
        .first()
        .waitFor();
      assert.equal(await page.getByLabel("Escuchar audio").count(), 0);
      await click("Terminar grabación");
      await click("Volver sin terminar");
      await page
        .getByRole("button", { name: /Abrir grabación · Grabando/ })
        .click();
      if (!enabled) await click("Pausar");
      await click("Cancelar grabación");
      assert.equal(
        await page
          .getByRole("button", { name: "Terminar y guardar recuerdo" })
          .count(),
        0,
      );
      await click("Volver a la grabación");
      await page
        .getByRole("button", {
          name: enabled ? "Pausar" : "Continuar",
          exact: true,
        })
        .waitFor();
      await click("Cancelar grabación");
      await click("Descartar grabación");
      await toggle.waitFor();
      assert.deepEqual(await savedIds(), before);
      assert.equal(
        await page.evaluate(async () =>
          (await indexedDB.databases()).some(
            (db) => db.name === "raices-audio",
          ),
        ),
        false,
      );
    }
    if (await toggle.isChecked()) await toggle.click();
    console.log(
      "Navegar por Familia y Recuerdos, pausar, continuar y descartar con y sin voz OK",
    );
  }
  const help = page.getByText(/Mientras grabas, di/);
  assert.equal(await help.count(), 0);
  await click("Cómo funcionan las consultas por voz");
  await help.waitFor();
  assert.equal(await toggle.isChecked(), false);
  await click("Cómo funcionan las consultas por voz");
  await toggle.click();
  await page.getByRole("switch", { checked: true }).waitFor();
  assert.equal(await help.count(), 0);
  if (wakeTest) {
    await click("Grabar conversación");
    await click("Usar conversación y archivo");
    assert.equal(await page.getByText(/Repite «Oye, Origins»/).count(), 0);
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
    assert.ok(fragments > 0);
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
    assert.equal(questions, 8);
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
      "Inicio directo, distractor, activación, repreguntas, cierre por voz, contexto reciente, marca, deshacer, silencio y guardado OK",
    );
  } else {
    await click("Grabar conversación");
    await click("Usar solo el archivo");
    await page.getByText(/Di «Oye, Origins» y haz/).waitFor();
    await click("Desactivar «Oye, Origins»");
    assert.equal(
      await page
        .getByRole("button", { name: /Preguntar ahora|Preguntar por voz/ })
        .count(),
      0,
    );
    await page.waitForTimeout(1200);
    await page
      .getByRole("textbox", { name: "Nota de grabación" })
      .fill("Estación de Jaén");
    await click("Pausar");
    await click("Continuar");
    await click("Minimizar");
    await click("Ver familia");
    await click("Terminar grabación");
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
    await page
      .getByText("Audio pendiente de guardar", { exact: true })
      .waitFor();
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
    assert.equal(fragments, 0);
    assert.equal(questions, 0);
    assert.deepEqual(recording.assistantRanges ?? [], []);
    assert.equal(recording.bookmarks.length, 0);
    assert.equal(recording.recordingNotes.length, 1);
    assert.equal(recording.recordingNotes[0].text, "Estación de Jaén");
    assert(
      recording.recordingNotes[0].at > 0 &&
        recording.recordingNotes[0].at <= recording.duration,
    );
    assert.ok(recording.duration >= 1);
    assert.ok(recording.audioUri.startsWith("idb:"));
    await page
      .getByText("Guardada en este dispositivo", { exact: true })
      .last()
      .waitFor();
    assert.equal(
      (await db.all("SELECT id FROM conversations WHERE id=?", [recording.id]))
        .length,
      0,
    );
    const memoryAudio = execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=16000:cl=mono",
      "-t",
      "90",
      "-b:a",
      "32k",
      "-f",
      "mp3",
      "pipe:1",
    ]);
    const { saveAudio } = await import("../apps/server/src/audio.ts");
    const { ensureFamily } = await import("../apps/server/src/store.ts");
    const family = await ensureFamily(db, session.user.id, "app");
    await saveAudio("test/highlight.mp3", memoryAudio, "audio/mpeg");
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type,bookmarks,duration,extraction) VALUES('highlight',?,'Recuerdo destacado',?,'ready','test/highlight.mp3','audio/mpeg',?,90,?)",
      [
        family,
        new Date().toISOString(),
        JSON.stringify({
          version: 1,
          bookmarks: [14, 25, 90, 98],
          assistantRanges: [{ kind: "answer", start: 23, end: 26 }],
        }),
        JSON.stringify({
          highlights: [
            { segmentId: "hs", title: "Vera nació en Jaén" },
            { segmentId: "asst", title: "Respuesta artificial" },
          ],
        }),
      ],
    );
    await db.all(
      "INSERT INTO segments(id,conversation_id,start_time,end_time,text,speaker) VALUES('hs','highlight',49,50,'Vera nació en Jaén en 1940.','A')",
    );
    await db.all(
      "INSERT INTO segments(id,conversation_id,start_time,end_time,text,speaker) VALUES('manual','highlight',10,15,'Mi primera escuela.','A'),('asst','highlight',22,25,'Respuesta artificial','B'),('work','highlight',75,81,'Trabajaba en el taller.','A')",
    );
    await page.goto(web + "/memory/highlight");
    await page.getByText("Capítulos y destacados").waitFor();
    await page.getByText(/3 capítulos/).waitFor();
    await page.getByText("Marca manual · Estudios · Hasta 00:23").waitFor();
    await page
      .getByText("Destacado automático · Familia · Hasta 01:15")
      .waitFor();
    await page
      .getByText("Capítulo automático · Trabajo · Hasta 01:30")
      .waitFor();
    assert.equal(await page.getByText(/Respuesta artificial/).count(), 0);
    await click("Editar títulos");
    await click("Editar título de 00:49");
    const title = page.getByLabel("Título del capítulo", { exact: true });
    await title.fill("   ");
    assert.ok(
      await page
        .getByRole("button", { name: "Guardar título", exact: true })
        .isDisabled(),
    );
    await title.fill("La infancia de Vera");
    await click("Guardar título");
    await page
      .getByText("00:49 · La infancia de Vera", { exact: true })
      .waitFor();
    await page.goto(web + "/memories");
    await page
      .getByRole("button", { name: /^2 destacados · Recuerdo destacado/ })
      .click();
    await page
      .getByText("00:49 · La infancia de Vera · Automático", { exact: true })
      .waitFor();
    await page.goto(web + "/memory/highlight");
    await click("00:49 · La infancia de Vera");
    await page.getByText(/00:(49|50) *\//).waitFor();
    await click("Pausar audio");
    await click("Editar títulos");
    await click("Editar título de 00:49");
    await click("Restaurar título original");
    await click("00:10 · Mi primera escuela.");
    await page.getByText(/00:(10|11) *\//).waitFor();
    await click("01:15 · Trabajaba en el taller.");
    await page.getByText(/01:(15|16) *\//).waitFor();
    await click("00:49 · Vera nació en Jaén");
    await page.getByRole("button", { name: "Pausar audio" }).waitFor();
    await page.getByText(/00:(49|50) *\//).waitFor();
    await db.all(
      "UPDATE conversations SET duration=0,title='Importado sin duración' WHERE id='highlight'",
    );
    await page.reload();
    await page.getByText("Importado sin duración", { exact: true }).waitFor();
    await page
      .getByText("Capítulo automático · Trabajo · Hasta 01:30")
      .waitFor();
    await click("00:49 · Vera nació en Jaén");
    await page.getByText(/00:(49|50) *\//).waitFor();
    await db.all(
      "UPDATE conversations SET duration=90,keep_audio=0,title='Solo texto de prueba' WHERE id='highlight'",
    );
    await page.reload();
    await page.getByText("Solo texto de prueba", { exact: true }).waitFor();
    await page
      .getByText("00:49 · Vera nació en Jaén", { exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", {
          name: "00:49 · Vera nació en Jaén",
          exact: true,
        })
        .count(),
      0,
    );
    console.log(
      "Capítulos, asistente excluido, edición, recarga, restauración y tres saltos de audio OK",
    );
    console.log(
      "Ayuda, grabación sin consultas, pausa y reintento de guardado OK",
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

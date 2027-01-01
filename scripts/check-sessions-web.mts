import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import express from "express";
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
const requireTool = createRequire(
  resolve(process.env.MOBILE_TOOLS || ".", "package.json"),
);
const { chromium } = requireTool("playwright-core");
const [currentRoot] = process.argv.slice(2);
if (!currentRoot) throw Error("Indica la exportación web local de prueba.");
if (
  ["DATABASE_URL", "SUPABASE_URL", "OPENAI_API_KEY", "ELEVENLABS_API_KEY"].some(
    (key) => process.env[key],
  )
)
  throw Error("Solo entornos aislados");
process.env.DATA_DIR = fs.mkdtempSync(join(tmpdir(), "origins-mobile-"));
const { createDatabase } = await import("../apps/server/src/db.ts");
const { createApp } = await import("../apps/server/src/app.ts");
const { createAccount } = await import("../apps/server/src/auth.ts");
const web = "http://127.0.0.1:39782";
process.env.ALLOWED_ORIGINS = web;
const db = createDatabase(":memory:");
const api = createApp(db).listen(39781, "127.0.0.1");
const current = express.static(currentRoot);
const site = express()
  .use(current)
  .use((req, res) => res.sendFile(resolve(currentRoot, "index.html")))
  .listen(39782, "127.0.0.1");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.setDefaultTimeout(8500);
try {
  console.log("Chromium", browser.version());
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (
      url.origin === "https://origins.test" &&
      url.pathname.startsWith("/api/")
    ) {
      const response = await route.fetch({
        url: "http://127.0.0.1:39781" + url.pathname.slice(4) + url.search,
        maxRedirects: 0,
      });
      return route.fulfill({ response });
    }
    return [web, "http://127.0.0.1:39781"].includes(url.origin)
      ? route.continue()
      : route.abort();
  });
  const pass = randomUUID();
  const user = await createAccount(db, "prueba", pass);
  const f = (
    await db.all("select family_id from app_family_members where user_id=?", [
      user.id,
    ])
  )[0].family_id;
  const id = randomUUID();
  fs.mkdirSync(process.env.DATA_DIR + "/audio", { recursive: true });
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=16000:cl=mono",
    "-t",
    "5",
    "-b:a",
    "24k",
    "-f",
    "mp3",
    process.env.DATA_DIR + "/audio/qa",
  ]);
  const p = randomUUID(),
    s = randomUUID(),
    q = "Eva Pérez nació en Jaén.";
  await db.all(
    "INSERT INTO people(id,name,family_id) VALUES(?,'Eva Pérez',?)",
    [p, f],
  );
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Recuerdo familiar',?,'ready','qa','audio/mpeg')",
    [id, f, new Date().toISOString()],
  );
  await db.all("INSERT INTO segments VALUES (?,?,0,5,?,'Voz')", [s, id, q]);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  page.on("pageerror", (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  await page.goto(web);
  await page.getByPlaceholder("Correo o nombre de usuario").fill("prueba");
  await page.getByPlaceholder("Contraseña").fill(pass);

  await button("Iniciar sesión").click();
  await button("Escuchar").waitFor();
  await db.all("INSERT INTO family_reference_people VALUES(?,?,?)", [
    f,
    user.id,
    p,
  ]);
  await db.all(
    "INSERT INTO account_preferences(user_id,ai_consent) VALUES(?,'v1') ON CONFLICT(user_id) DO UPDATE SET ai_consent='v1'",
    [user.id],
  );
  let sent = 0;
  await page.route("**/api/review/transcribe", (route) => {
    sent++;
    if (sent === 1)
      return route.fulfill({
        status: 503,
        json: { error: "Transcripción interrumpida" },
      });
    return route.fulfill({ json: { text: "Mi padre era Luis" } });
  });
  const question = "¿Cómo se apellidaba Luis?";
  await page.route("**/api/family/voice/preview", (route) => {
    const { history } = route.request().postDataJSON();
    return route.fulfill({
      json: {
        people: [
          { key: "yo", name: "Eva Pérez", existingId: p },
          { key: "padre", name: "Luis Pérez" },
        ],
        links: [{ from: "padre", to: "yo", type: "padre" }],
        warnings: [],
        question: history.length ? undefined : question,
      },
    });
  });
  await page.goto(web + "/family");
  const edit = async () => {
    await button("Editar con voz").click();
  };
  await edit();
  await button("Empezar a grabar").click();
  await button("Descartar grabación").click();
  await button("Empezar a grabar").waitFor();
  assert.equal(sent, 0);
  await button("Empezar a grabar").click();
  await page.waitForTimeout(500);
  await button("Terminar y transcribir").click();
  await button("Reintentar transcripción").click();
  await button("Preparar vista previa").click();
  assert.equal(sent, 2);
  await page.getByLabel("Respuesta editable").fill("Pérez");
  await button("Enviar respuesta").click();
  await page.getByText("Pérez", { exact: true }).waitFor();
  await button("Acercar").click();
  await button("Cancelar sin guardar").click();
  await page.waitForURL(/family$/);
  await edit();
  await page.getByLabel("Dictado editable").fill("Mi padre era Luis");

  const added = () => db.all("SELECT id FROM people WHERE name='Luis Pérez'");
  assert.equal((await added()).length, 0);
  await button("Preparar vista previa").click();
  await page.getByLabel("Respuesta editable").fill("Pérez");
  await button("Enviar respuesta").click();
  await button("Aplicar cambios (1)").click();
  await button("Deshacer última sesión").click();
  await button("Cancelar").click();
  assert.equal((await added()).length, 1);
  await button("Deshacer última sesión").click();
  await button("Confirmar y deshacer").click();
  await page.getByText(/Sesión deshecha/).waitFor();
  assert.equal((await added()).length, 0);
  console.log(
    "Dictado, descarte, reintento, aclaración, zoom, cancelación, aplicación y deshacer OK",
  );
  const prepared = process.env.CHECK_PLAN === "1";
  const first = "¿Qué recuerdas de la plaza?";
  const second = "¿Cómo era esa plaza?";
  const notebook = "origins-questions-v1/" + user.id;
  const apiRoot = "https://origins.test/api/interview/";
  await page.route(apiRoot + "question", (route) => {
    assert.equal(
      route.request().postDataJSON().prepared,
      prepared ? first : undefined,
    );
    return route.fulfill({
      json: {
        question: first,
        speechUrl: "/interview/speech/fixture",
      },
    });
  });
  await page.route(apiRoot + "speech/fixture", (route) =>
    route.fulfill({
      contentType: "audio/mpeg",
      body: fs.readFileSync(join(process.env.DATA_DIR, "audio", "qa")),
    }),
  );
  await page.route(apiRoot + "turn", (route) =>
    route.fulfill({ status: 503, json: { error: "Corte simulado" } }),
  );
  await page.goto(web + "/interview");
  await page.route(apiRoot + "live", (route) =>
    route.fulfill({ status: 502, json: { error: "Voz sin conexión" } }),
  );
  await button("Empezar en directo").click();
  await page.getByText("Voz sin conexión", { exact: true }).waitFor();
  if (prepared) {
    await page.evaluate(
      ({ notebook, p, first }) =>
        localStorage.setItem(
          notebook,
          JSON.stringify([
            {
              id: "ask",
              personId: p,
              text: first,
              context: "Plaza",
              status: "pending",
            },
          ]),
        ),
      { notebook, p, first },
    );
    await button("Preparar entrevista").click();
    await button("Eva Pérez").click();
    await page.getByText("Pregunta pendiente", { exact: true }).waitFor();
    await button("Añadir al guion").click();
    await button("Escribir otra pregunta").click();
    await page.getByLabel("Pregunta 2", { exact: true }).fill(second);
    await button("Subir").click();
    assert.equal(
      await page.getByLabel("Pregunta 1", { exact: true }).inputValue(),
      second,
    );
    await button("Bajar").click();
    await button("Escribir otra pregunta").click();
    await page
      .getByRole("button", { name: "Quitar", exact: true })
      .last()
      .click();
    await button("Usar este guion").click();
    await page.getByText("1. " + first, { exact: true }).waitFor();
  }
  await button("Entrevista por turnos").click();
  await button("Activar entrevista natural").click();
  await page.getByText(/Grabando respuesta/).waitFor({ timeout: 10000 });
  await button("Necesito más tiempo").click();
  await page.waitForTimeout(1000);
  await button("Terminar respuesta").click();
  await page.getByText("Corte simulado", { exact: true }).waitFor();
  await page.reload();
  await button("Recuperar entrevista por turnos").click();
  await page.getByText(/Se han recuperado las respuestas/).waitFor();
  await page.route(apiRoot + "turn", (route) => {
    const body = route.request().postDataBuffer().toString();
    assert.equal(body.includes(second), prepared);
    return route.fulfill({
      json: {
        question: second,
        answer: "Era grande.",
        speechUrl: "/interview/speech/fixture",
      },
    });
  });
  await button("Reintentar siguiente pregunta").click();
  await button("Interrumpir y responder").click();
  await page.getByText(/Grabando respuesta/).waitFor();
  await page.waitForTimeout(1000);
  await page.route(
    apiRoot + "finish",
    async (route) => {
      const saved = await route.fetch({
        url: "http://127.0.0.1:39781/interview/finish",
      });
      if (!saved.ok()) throw Error("Fallo al guardar la entrevista de prueba");
      await route.fulfill({
        status: 503,
        json: { error: "Confirmación perdida" },
      });
    },
    { times: 1 },
  );
  await button("Terminar y guardar entrevista").click();
  await page.getByText("Confirmación perdida", { exact: true }).waitFor();
  await page.reload();
  await button("Recuperar entrevista por turnos").click();
  await button("Reintentar guardado").click();
  await page.waitForURL(/saved/);
  if (
    (
      await db.all(
        "SELECT * FROM interview_originals WHERE conversation_id<>?",
        [id],
      )
    ).length !== 2
  )
    throw Error("respuestas");
  console.log("Entrevista, dos cortes, recarga y guardado sin duplicar OK");
  if (prepared) {
    await page
      .getByText(/Guion guardado · 2/)
      .first()
      .waitFor();
    const [saved] = await db.all("SELECT id FROM conversations WHERE id<>?", [
      id,
    ]);
    const segment = randomUUID();
    await db.all("INSERT INTO segments VALUES (?,?,0,0.8,?,'Voz')", [
      segment,
      saved.id,
      "La plaza era muy grande.",
    ]);
    await db.all("UPDATE conversations SET status='ready' WHERE id=?", [
      saved.id,
    ]);
    await page.goto(web + "/memory/" + saved.id);
    await button("Revisar posible respuesta").click();
    await page
      .getByText("«La plaza era muy grande.»", { exact: true })
      .first()
      .waitFor();
    const read = () =>
      page.evaluate((k) => JSON.parse(localStorage.getItem(k))[0], notebook);
    assert.equal((await read()).status, "pending");
    await button("Dejar sin responder").click();
    assert.equal((await read()).status, "pending");
    await button("Revisar posible respuesta").click();
    await button("Confirmar respuesta").click();
    await page
      .getByText("Respuesta guardada", { exact: true })
      .first()
      .waitFor();
    assert.deepEqual((await read()).answer.source, {
      memory: saved.id,
      segment,
    });
    console.log(
      "Guion ordenado y recuperado, propuesta, cancelación y confirmación con testimonio OK",
    );
  }
  if (!prepared && process.env.CHECK_DISCOVERIES === "1") {
    const [interview] = await db.all(
      "SELECT id FROM conversations WHERE id<>?",
      [id],
    );
    const receiptUrl = web + "/saved?id=" + interview.id;
    const visible = (label: string) =>
      page.getByText(label, { exact: true }).filter({ visible: true }).first();
    await button("Comparar antes y después").click();
    await visible("Historias · 1 → 2").waitFor();
    const relative = randomUUID(),
      passage = randomUUID();
    const phrase = "Luis Ortega se mudó a Sevilla hacia 1950.";
    await db.all(
      "INSERT INTO people(id,name,family_id) VALUES(?,'Luis Ortega',?)",
      [relative, f],
    );
    await db.all("INSERT INTO segments VALUES (?,?,0,0.8,?,'Voz')", [
      passage,
      interview.id,
      phrase,
    ]);
    await db.all("INSERT INTO claims VALUES(?,?,?,?,?,?,'approximate')", [
      randomUUID(),
      interview.id,
      relative,
      passage,
      phrase,
      phrase,
    ]);
    await db.all(
      "UPDATE conversations SET status='ready', duration=75 WHERE id=?",
      [interview.id],
    );
    await page.reload();
    await visible("1 ficha nueva · 1 duda abierta").waitFor();
    await visible("1 min 15 s de audio conservado · 1 historia").waitFor();
    await button("Comparar antes y después").click();
    await visible("Personas · 1 → 2").waitFor();
    await visible("Dudas de recuerdos · 0 → 1").waitFor();
    await button("Nueva ficha · Luis Ortega").click();
    await page.waitForURL("**/person/" + relative);
    await page.goto(receiptUrl);
    await button("Aproximado · " + phrase).click();
    await page
      .getByText(/^Fragmento original ·/)
      .first()
      .waitFor();
    assert.ok(page.url().includes(passage));
    await db.all("UPDATE conversations SET status='extracting' WHERE id=?", [
      interview.id,
    ]);
    await page.goto(receiptUrl);
    await visible("3 de 3 · Organizando recuerdos").waitFor();
    await db.all("INSERT INTO claims VALUES(?,?,?,?,?,?,'approximate')", [
      randomUUID(),
      interview.id,
      relative,
      passage,
      phrase,
      phrase,
    ]);
    await db.all(
      "UPDATE conversations SET status='ready',keep_audio=0 WHERE id=?",
      [interview.id],
    );
    await page.reload();
    await visible("Sin audio conservado · 1 historia").waitFor();
    await visible("1 ficha nueva · 1 duda abierta").waitFor();
    await button("Comparar antes y después").click();
    await visible("Historias · 1 → 2").waitFor();
    await visible("Personas · 1 → 2").waitFor();
    await visible("Dudas de recuerdos · 0 → 1").waitFor();
    await button("Ver transcripción de la historia").click();
    await page.waitForURL(/section=transcript/);
    await button("Resumen").click();
    await button("Ver descubrimientos").click();
    await visible("Sin audio conservado · 1 historia").waitFor();
    console.log(
      "Descubrimientos, fuentes, retirada del audio y reanálisis sin duplicados OK",
    );

    const docId = randomUUID();
    const now = new Date().toISOString();
    await db.all(
      "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES (?,?,'Diario','other','a.txt','text/plain','a',?,'failed')",
      [docId, f, now],
    );
    await db.all(
      "INSERT INTO document_processing_jobs(id,document_id,status,available_at) VALUES(?,?,'failed',?)",
      [randomUUID(), docId, now],
    );
    await page.goto(web + "/memories");
    await button("Ordenar y filtrar").click();
    await button("Con errores · 1").click();
    await visible("Diario").waitFor();
    let attempts = 0;
    await page.route("**/api/documents/" + docId + "/retry", async (route) => {
      attempts++;
      const reply = await route.fetch({
        url: "http://127.0.0.1:39781/documents/" + docId + "/retry",
      });
      assert.equal(reply.status(), 200);
      await route.abort();
    });
    const retry = button("Reintentar procesamiento");
    const dismiss = page.getByRole("button", { name: /Cerrar aviso$/ }).first();
    await page.route("**/api/library/sync", (route) => route.abort(), {
      times: 1,
    });
    await retry.click();
    await visible(
      "Sin conexión confirmada. Se muestra la última copia guardada.",
    ).waitFor();
    await dismiss.click();
    assert.equal(attempts, 0);
    await retry.click();
    await dismiss.click();
    assert.equal(attempts, 1);
    await retry.click();
    await button("En curso · 1").click();
    await visible("En cola").waitFor();
    assert.equal(attempts, 1);
    assert.equal(
      (
        await db.all(
          "SELECT id FROM document_processing_jobs WHERE document_id=? AND status='queued'",
          [docId],
        )
      ).length,
      1,
    );
    await db.all("UPDATE documents SET status='ready' WHERE id=?", [docId]);
    await button("Completados · 3").waitFor({ timeout: 15000 });
    await db.all("UPDATE conversations SET status='failed' WHERE id=?", [id]);
    await db.all(
      "INSERT INTO processing_jobs(id,conversation_id,status,available_at) VALUES(?,?,'failed',?)",
      [randomUUID(), id, now],
    );
    await button("Actualizar actividad").click();
    await button("Con errores · 1").click();
    await retry.click();
    await button("En curso · 1").click();
    await visible("En cola").waitFor();
    assert.equal(
      (
        await db.all(
          "SELECT id FROM processing_jobs WHERE conversation_id=? AND status='queued'",
          [id],
        )
      ).length,
      1,
    );
    await page
      .getByRole("button", { name: /^Bandeja de revisión/ })
      .first()
      .click();
    await page.waitForURL("**/inbox");
    console.log(
      "Actividad, cortes antes y después del envío, reintento único, sondeo y bandeja OK",
    );
  } else if (!prepared) {
    await db.all(
      "INSERT INTO media_permissions(id,conversation_id,manager,policy) VALUES(?,?,?,'include')",
      ["audio:" + id, id, user.id],
    );
    await page.goto(web + "/archive");
    const prompt = page.getByLabel("Pregunta al Archivo IA", { exact: true });
    const birth = "¿Dónde nació Eva Pérez?";
    const ask = async (text: string) => {
      await prompt.fill(text);
      await button("Enviar pregunta").click();
    };
    await button("Historial de preguntas").waitFor();
    await ask(birth);
    await button("Guardar consulta").click();
    await button("Consulta guardada").waitFor();
    const stored = await page.evaluate(
      (key) => localStorage.getItem(key),
      "origins-archive-history-v1/" + user.id,
    );
    assert.ok(
      stored.includes(birth) &&
        !stored.includes("Jaén") &&
        !stored.includes("Recuerdo familiar"),
    );
    await page.reload();
    await button("Historial de preguntas").click();
    await button("Reabrir consulta").click();
    await button("Vista previa para compartir").click();
    let copies = 0;
    page.on("download", () => copies++);
    const download = page.waitForEvent("download");
    await button("Descargar respuesta").click();
    const copy = fs.readFileSync(await (await download).path(), "utf8");
    assert.match(copy, /Recuerdo familiar · Testimonio · 00:00/);
    assert.ok(copy.includes(q));
    await button("Vista previa para compartir").click();
    await db.all(
      "UPDATE media_permissions SET policy='exclude',revision=revision+1 WHERE conversation_id=?",
      [id],
    );
    await button("Descargar respuesta").click();
    await page.getByText("Sin evidencia suficiente", { exact: true }).waitFor();
    const policy = async (value: string) => {
      await db.all(
        "UPDATE media_permissions SET policy=?,revision=revision+1 WHERE conversation_id=?",
        [value, id],
      );
    };
    await button("Otra pregunta").click();
    await button("Historial de preguntas").click();
    await policy("include");
    await button("Reabrir consulta").click();
    await button("Vista previa para compartir").waitFor();
    await button("Otra pregunta").click();
    await button("Historial de preguntas").click();
    await policy("exclude");
    await button("Reabrir consulta").click();
    await button("Historial de preguntas").waitFor();
    await page.getByText("Sin evidencia suficiente", { exact: true }).waitFor();
    assert.equal(await button("Vista previa para compartir").count(), 0);
    await button("Historial de preguntas").click();
    assert.equal(copies, 1);
    await button("Activar historial automático").click();
    await button("Desactivar historial automático").waitFor();
    await button("Continuar editando").click();
    assert.equal(await prompt.inputValue(), birth);
    const missing = "¿Dónde estudió Eva Pérez?";
    await ask(missing);
    await button("Guardar consulta").waitFor();
    await button("Crear pregunta pendiente").click();
    await button("Eva Pérez").click();
    await button("Guardar como pendiente").click();
    await page
      .getByText(missing, { exact: true })
      .filter({ visible: true })
      .first()
      .waitFor();
    await page.goto(web + "/archive");
    await button("Historial de preguntas").click();
    await page.getByText(missing, { exact: true }).waitFor();
    await button("Desactivar historial automático").click();
    await button("Activar historial automático").waitFor();
    await button("Borrar historial").click();
    await button("Confirmar borrado del historial").click();
    await page.getByText("Todavía no hay consultas guardadas.").waitFor();
    await button("Cerrar historial").click();
    await ask(birth);
    await page.reload();
    await button("Historial de preguntas").click();
    await page.getByText("Todavía no hay consultas guardadas.").waitFor();
    assert.equal(
      await page.evaluate(
        (k) => JSON.parse(localStorage.getItem(k))[0].text,
        notebook,
      ),
      missing,
    );
    console.log(
      "Historial, edición, copia autorizada, retirada del permiso, pregunta pendiente y borrado OK",
    );
    for (const year of [1932, 1934, 1933]) {
      const source = randomUUID(),
        claim = randomUUID(),
        event = randomUUID();
      const quote = "Eva Pérez nació en Granada en " + year + ".";
      const document = year === 1933;
      const prefix = document ? "document_" : "";
      if (document) {
        await db.all(
          "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status,extracted_text) VALUES (?,?,'Registro familiar','other','a.txt','text/plain','a',?,'ready',?)",
          [source, f, new Date().toISOString(), quote],
        );
        await db.all(
          "INSERT INTO document_claims VALUES(?,?,?,?,?,'confirmed')",
          [claim, source, p, quote, quote],
        );
      } else {
        const seg = randomUUID();
        await db.all(
          "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,?,?,'ready','qa','audio/mpeg')",
          [source, f, "Entrevista " + year, new Date().toISOString()],
        );
        await db.all("INSERT INTO segments VALUES (?,?,0,5,?,NULL)", [
          seg,
          source,
          quote,
        ]);
        await db.all("INSERT INTO claims VALUES (?,?,?,?,?,?,'pending')", [
          claim,
          source,
          p,
          seg,
          quote,
          quote,
        ]);
      }
      await db.all(
        "INSERT INTO " +
          prefix +
          "events VALUES(?,?,?,'birth',?,NULL,'pending')",
        [event, source, quote, year],
      );
      await db.all("INSERT INTO " + prefix + "event_people VALUES(?,?)", [
        event,
        p,
      ]);
      await db.all("INSERT INTO " + prefix + "event_claims VALUES(?,?)", [
        event,
        claim,
      ]);
    }
    await page.goto(web + "/inbox");
    await button("Comparar versiones").click();
    for (const year of [1932, 1933, 1934])
      await button("Abrir cita de " + year).waitFor();
    await button("Abrir cita de 1932").click();
    await page
      .getByText(/^Fragmento original ·/)
      .first()
      .waitFor();
    await button("Volver").click();
    await button("Abrir cita de 1933").click();
    await page.getByText("Cita del archivo", { exact: true }).waitFor();
    await button("Volver").click();
    await button("Elegir 1933 como referencia").click();
    await page.getByLabel("Motivo de la decisión").fill("Revisé el registro");
    await button("Guardar decisión").click();
    await page.getByText("Mi referencia", { exact: true }).waitFor();
    await page.reload();
    await page.getByText("Revisé el registro", { exact: true }).waitFor();
    await page.goto(web + "/inbox");
    await page
      .getByRole("button", { name: /^Historial · [1-9]/ })
      .first()
      .click();
    await button("Comparar versiones").click();
    await button("Mantener la duda").click();
    await page
      .getByLabel("Motivo de la decisión")
      .fill("Consultar a la familia");
    await button("Guardar decisión").click();
    await page.getByText("Consultar a la familia", { exact: true }).waitFor();
    await page.goto(web + "/inbox");
    await button("Comparar versiones").click();
    await page.getByText("Consultar a la familia", { exact: true }).waitFor();
    await page.getByText("Revisé el registro", { exact: true }).waitFor();
    for (const year of [1932, 1933, 1934])
      await button("Abrir cita de " + year).waitFor();
    assert.equal(
      await page.getByText("Mi referencia", { exact: true }).count(),
      0,
    );
    console.log(
      "Contradicción 1932/1933/1934, citas, referencia, duda abierta e historial tras recargar OK",
    );
    const mother = randomUUID(),
      grandmother = randomUUID();
    await db.all(
      "INSERT INTO people(id,name,family_id) VALUES(?,'Ana López',?),(?,'Rosa García',?)",
      [mother, f, grandmother, f],
    );
    for (const [from, to] of [
      [mother, p],
      [grandmother, mother],
    ])
      await db.all(
        "INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,'madre')",
        [randomUUID(), f, from, to],
      );
    const search = page.getByLabel("Búsqueda universal", { exact: true });
    const exact = (value: string) =>
      page.getByText(value, { exact: true }).first();
    await page.goto(web + "/memories");
    await page.getByLabel("Buscar recuerdos").fill("granada");
    await button("Buscar en todo").click();
    assert.equal(await search.inputValue(), "granada");
    for (const heading of [
      "Recuerdos · 2",
      "Fragmentos · 2",
      "Documentos · 1",
      "Acontecimientos · 3",
    ])
      await exact(heading).waitFor();
    await exact("Eva Pérez nació en Granada en 1932.").click();
    await page
      .getByText(/^Fragmento original ·/)
      .first()
      .waitFor();
    await button("Volver").click();
    await button("Cerrar búsqueda").click();
    assert.equal(
      await page.getByLabel("Buscar recuerdos").inputValue(),
      "granada",
    );
    await page.goto(web + "/archive");
    await button("Explorar").click();
    await search.fill(" GRÁNADA ");
    await exact("Registro familiar").click();
    await exact("Cita del archivo").waitFor();
    await page.goto(web + "/memories");
    await button("Buscar en todo").click();
    await search.fill("mi abuela");
    await exact("Rosa García").waitFor();
    await exact("abuela materna").waitFor();
    await page.context().setOffline(true);
    try {
      await search.fill("granada");
      await exact("Acontecimientos · 3").waitFor();
      await search.fill("mi madre");
      await exact("Ana López").waitFor();
    } finally {
      await page.context().setOffline(false);
    }
    console.log(
      "Búsqueda universal en Recuerdos y Archivo IA, fuentes, parentescos y copia sin conexión OK",
    );
  }
} catch (e) {
  console.error(
    e.message.slice(0, 350),
    (await page.locator("body").innerText()).slice(0, 500),
  );
  process.exitCode = 1;
} finally {
  await browser.close();
  api.close();
  site.close();
  await db.close();
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
}

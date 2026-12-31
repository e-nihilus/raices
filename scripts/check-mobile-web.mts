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
const web = "http://127.0.0.1:39772";
process.env.ALLOWED_ORIGINS = web;
const db = createDatabase(":memory:");
const api = createApp(db).listen(39771, "127.0.0.1");
const current = express.static(currentRoot);
const site = express()
  .use(current)
  .use((req, res) => res.sendFile(resolve(currentRoot, "index.html")))
  .listen(39772, "127.0.0.1");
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
  let resetAt = 0;
  let remaining = Infinity;
  const limited: string[] = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (
      url.origin === "https://origins.test" &&
      url.pathname.startsWith("/api/")
    ) {
      const response = await route.fetch({
        url: "http://127.0.0.1:39771" + url.pathname.slice(4) + url.search,
        maxRedirects: 0,
      });
      const headers = response.headers();
      if (headers["x-ratelimit-limit"] === "120") {
        remaining = Number(headers["x-ratelimit-remaining"]);
        resetAt = Number(headers["x-ratelimit-reset"]) * 1000;
      }
      if (response.status() === 429) limited.push(url.pathname);
      return route.fulfill({ response });
    }
    return [web, "http://127.0.0.1:39771"].includes(url.origin)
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
    d = randomUUID(),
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
  await db.all("INSERT INTO claims VALUES (?,?,?,?,?,?,'confirmed')", [
    randomUUID(),
    id,
    p,
    s,
    q,
    q,
  ]);
  await db.all(
    "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status,extracted_text) VALUES (?,?,'Control de detecciones','other','a','text/plain','a',?,'ready',?)",
    [d, f, new Date().toISOString(), q + " Rosa es madre de Eva Pérez."],
  );
  const relative = randomUUID(),
    docClaim = randomUUID(),
    literal = "Rosa es madre de Eva Pérez.";
  await db.all("INSERT INTO people(id,name,family_id) VALUES(?,'Rosa',?)", [
    relative,
    f,
  ]);
  await db.all("INSERT INTO document_claims VALUES(?,?,NULL,?,?,'confirmed')", [
    docClaim,
    d,
    literal,
    literal,
  ]);
  await db.all("INSERT INTO document_relationships VALUES(?,?,?,?,?,?,?)", [
    randomUUID(),
    d,
    f,
    relative,
    p,
    "madre",
    docClaim,
  ]);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  const go = async (path: string) => {
    await page.goto(web + path);
    await page
      .getByRole("button", { name: /^Ajustes$|^Volver$/ })
      .first()
      .waitFor();
  };
  const shot = async (name: string) => {
    if (process.env.MOBILE_SHOTS) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: join(process.env.MOBILE_SHOTS, name + ".png"),
      });
    }
  };
  page.on("pageerror", (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  await page.goto(web);
  await page.getByPlaceholder("Correo o nombre de usuario").fill("prueba");
  await page.getByPlaceholder("Contraseña").fill(pass);
  await shot("login");
  await button("Iniciar sesión").click();
  await button("Escuchar").waitFor();
  await page.reload();
  await button("Participantes (0) · Elegir").waitFor();
  const action = button("Grabar conversación");
  const permission = page.getByText("Pide permiso a todos para grabar.", {
    exact: true,
  });
  const localNotice = page.getByText(
    /El audio completo se queda en este dispositivo/,
  );
  await localNotice.waitFor();
  const order = await Promise.all(
    [
      action,
      button("Importar audio"),
      page.getByText("Pregunta de hoy", { exact: true }),
      page.getByText("Últimos recuerdos", { exact: true }),
    ].map(async (item) => {
      await item.waitFor();
      return (await item.boundingBox())!.y;
    }),
  );
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
  const writes: string[] = [];
  page.on("request", (r) => {
    // Session restoration and incremental sync use POST for read-only queries.
    const path = new URL(r.url()).pathname;
    if (
      r.method() === "POST" &&
      [
        "/api/auth/deletion-status",
        "/auth/deletion-status",
        "/api/library/sync",
        "/library/sync",
      ].includes(path)
    )
      return;
    if (r.method() !== "GET" && r.method() !== "OPTIONS")
      writes.push(r.method() + " " + new URL(r.url()).pathname);
  });
  for (const width of [320, 360, 375, 390, 393, 414, 430, 768]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
    await page.waitForTimeout(200);
    const mic = await action.boundingBox();
    const notice = await permission.boundingBox();
    const destination = await localNotice.boundingBox();
    const secondary = await button("Importar audio").boundingBox();
    const tabs = await page
      .getByText("Recuerdos", { exact: true })
      .last()
      .boundingBox();
    if (
      !mic ||
      !tabs ||
      !notice ||
      !destination ||
      !secondary ||
      notice.y < secondary.y + secondary.height ||
      destination.y < notice.y ||
      Math.abs(mic.width - mic.height) > 1 ||
      secondary.y < mic.y + mic.height ||
      mic.y + mic.height > tabs.y ||
      (await page.evaluate(() => document.body.scrollWidth > innerWidth))
    )
      throw Error("Grabadora fuera de pantalla " + width);
    await shot("home" + width);
    await button("Entrevistar").click();
    const interview = await button("Empezar entrevista").boundingBox();
    const disclosure = await page
      .getByText(/En directo, OpenAI recibe tu voz/)
      .boundingBox();
    assert(
      interview &&
        disclosure &&
        disclosure.y >= interview.y + interview.height &&
        interview.y + interview.height <= tabs.y,
      "Entrevista fuera de pantalla " + width,
    );
    await button("Escuchar").click();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await button("Escuchar").focus();
  await page.keyboard.press("Tab");
  if (
    !(await button("Entrevistar").evaluate(
      (e) =>
        e === document.activeElement &&
        parseFloat(getComputedStyle(e).outlineWidth) >= 2,
    ))
  )
    throw Error("Foco");
  await page.keyboard.press("Enter");
  await button("Empezar entrevista").waitFor();
  await page.getByText(/En directo, OpenAI recibe tu voz/).waitFor();
  await shot("interview");
  assert.equal(await action.count(), 0);
  assert.equal(
    await page.getByRole("switch", { name: /Consultas con/ }).count(),
    0,
  );
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: { liveInterviewConfigured: true },
      headers: { "Access-Control-Allow-Origin": web },
    }),
  );
  async function addEva() {
    await button("Participantes (0) · Elegir").click();
    await button("Añadir a Eva Pérez").click();
    await button("Participantes (1) · Cerrar").click();
  }
  async function removeEva() {
    await button("Participantes (1) · Elegir").click();
    await button("Quitar a Eva Pérez").click();
    await button("Participantes (0) · Cerrar").click();
  }
  await addEva();
  await button("Empezar entrevista").click();
  await button("Empezar en directo").waitFor();
  await button("Volver").click();
  await button("Participantes (0) · Elegir").waitFor();
  await page.unroute("**/api/health");
  await go("/");
  await localNotice.waitFor();
  const help = button("Cómo funcionan las consultas por voz");
  if (await help.count()) {
    await help.click();
    await page.getByText(/Mientras grabas, di/).waitFor();
    await help.click();
    const voice = page.getByRole("switch", { name: /Consultas con/ });
    await voice.click();
    await page
      .getByText(/Las consultas de voz se envían a ElevenLabs/)
      .waitFor();
    await action.click();
    await button("Usar solo el archivo").waitFor();
    await button("Volver").click();
    await voice.click();
  }
  await page.route("**/api/preferences", async (route) => {
    const response = await route.fetch({
      url: "http://127.0.0.1:39771/preferences",
    });
    await route.fulfill({
      response,
      json: {
        ...(await response.json()),
        autoSend: true,
        aiConsent: "v1",
        keepAudio: false,
        recordingMode: "interview",
      },
    });
  });
  await go("/");
  await button("Empezar entrevista").waitFor();
  await button("Escuchar").click();
  await page.getByText(/automáticamente.*solo se conserva el texto/).waitFor();
  await shot("auto");
  await page.unroute("**/api/preferences");
  await go("/");
  await localNotice.waitFor();
  await button("Escuchar").click();
  await button("Participantes (0) · Elegir").click();
  await button("Añadir a Eva Pérez").click();
  await button("Participantes (1) · Cerrar").click();
  await page.getByText("Recuerdos", { exact: true }).last().click();
  await page.getByLabel("Buscar recuerdos").fill("familiar");
  await page.getByText("Grabar", { exact: true }).last().click();
  await button("Participantes (1) · Elegir").waitFor();
  await page.getByText("Recuerdos", { exact: true }).last().click();
  if ((await page.getByLabel("Buscar recuerdos").inputValue()) !== "familiar")
    throw Error("Se perdió la búsqueda");
  await button("Cronología familiar").click();
  await page.getByText("Historia familiar", { exact: true }).waitFor();
  console.log(
    "Sesión, tamaños, teclado, modos, participantes, búsqueda y cronología OK",
  );
  await go("/family");
  await button("Herramientas").click();
  await button("Ver recorrido entre personas").click();
  const destination = await page
    .getByText(/Elige un destino desde/)
    .innerText();
  await button(destination.includes("Eva") ? "Rosa" : "Eva Pérez").click();
  await button("Abrir fuente del paso").waitFor();
  await page.waitForTimeout(350);
  await shot("route");
  await button("Abrir fuente del paso").click();
  await button("Vista previa y aprobación por grupos").waitFor();
  for (const name of [
    "Comparar lectura manuscrita",
    "Historial de correcciones",
    "Vista previa y aprobación por grupos",
  ]) {
    if ((await page.getByRole("button", { name, exact: true }).count()) !== 1)
      throw Error("Control ausente o repetido · " + name);
  }
  await button("Vista previa y aprobación por grupos").click();
  if (!(await button("Aprobar grupo · 0").isDisabled()))
    throw Error("Grupo vacío activo");
  await go("/family");
  await page.getByRole("button", { name: /Ver ficha de Eva Pérez/ }).click();
  await button("Perfil multimedia e historia").click();
  await button("Añadir · Vídeo").waitFor();
  await button("Cronología personal").click();
  await button("Ver cronología familiar").waitFor();
  console.log(
    "Recorrido, fuente, vista previa, ficha directa, multimedia y cronología personal OK",
  );
  await go("/archive");
  await page
    .getByPlaceholder("Escribe tu pregunta…")
    .fill("¿Dónde nació Eva Pérez?");
  await button("Enviar pregunta").click();
  await page
    .getByText("«" + q + "»", { exact: true })
    .first()
    .click();
  await button("Escuchar desde 00:00").click();
  await button("Pausar audio").click();
  if (writes.length) throw Error("Escrituras inesperadas " + writes.join(", "));
  console.log("Cita, reproducción y navegación sin escrituras OK");
  await go("/");
  if (process.env.CHECK_QUALITY)
    await page.evaluate(() => {
      window.testInput = "builtin";
      window.testAmplitude = 0.2;
      navigator.mediaDevices.enumerateDevices = async () =>
        ["builtin", "bluetooth"].map((deviceId) => ({
          deviceId,
          kind: "audioinput",
          label: deviceId,
        }));
      const original = MediaStreamTrack.prototype.getSettings;
      MediaStreamTrack.prototype.getSettings = function () {
        return { ...original.call(this), deviceId: window.testInput };
      };
      AnalyserNode.prototype.getFloatTimeDomainData = function (values) {
        values.fill(window.testAmplitude);
      };
    });
  await page.context().setOffline(true);
  await button("Grabar conversación").click();
  await button("Pausar").waitFor();
  await page.waitForTimeout(1200);
  for (const width of [320, 390, 768]) {
    const height = width === 320 ? 640 : 844;
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    for (const label of [
      "Pausar",
      "Minimizar",
      "Terminar y guardar recuerdo",
    ]) {
      const box = await button(label).boundingBox();
      assert(
        box &&
          box.y + box.height <= height &&
          box.x >= 0 &&
          box.x + box.width <= width,
        label + " fuera de pantalla " + width,
      );
    }
    await shot("recording" + width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await button("Destacar").count(), 0);
  assert.equal(await button("Consultar").count(), 0);
  if (process.env.CHECK_QUALITY) {
    // Change only the reported route and the analyser in this fake-device browser.
    await page.evaluate(() => {
      window.testInput = "bluetooth";
    });
    const route = page.getByText(
      "Ha cambiado la entrada de audio. Comprueba el nivel.",
    );
    await route.waitFor();
    await shot("input34");
    await button("Minimizar").click();
    await page
      .getByRole("button", { name: /Abrir grabación · Grabando/ })
      .waitFor();
    await route.filter({ visible: true }).waitFor();
    await page
      .getByRole("button", { name: /Abrir grabación · Grabando/ })
      .click();
    await button("Pausar").waitFor();
    await page.evaluate(() => {
      window.testAmplitude = 0;
    });
    const silent = page.getByText(
      "Apenas se oye sonido. Comprueba el micrófono.",
    );
    await silent.waitFor({ timeout: 22000 });
    await shot("silent34");
    await page.evaluate(() => {
      window.testAmplitude = 0.25;
    });
    await silent.waitFor({ state: "hidden" });
  }
  const input = page.getByRole("textbox", { name: "Nota de grabación" });
  const nameNote = "Rosario López";
  const dateNote = "14 de mayo de 1952";
  await input.fill("   ");
  assert(await button("Añadir nota").isDisabled());
  await input.fill("");
  await input.fill(nameNote);
  const moment = (
    await page.getByText(/Se guardará con el recuerdo/).innerText()
  ).split(" · ")[0];
  await page.waitForTimeout(1150);
  await button("Añadir nota").click();
  await button("Quitar nota 1 de " + moment).waitFor();
  await page.getByText("Grabando", { exact: true }).waitFor();
  await shot("notes35");
  await button("Pausar").click();
  await button("Continuar").waitFor();
  await input.fill("Eliminar esta nota");
  await input.press("Enter");
  await page.getByRole("button", { name: /^Quitar nota 2 de/ }).click();
  await input.fill(dateNote);
  await button("Minimizar").click();
  await page
    .getByRole("button", { name: /Abrir grabación · En pausa/ })
    .click();
  assert.equal(await input.inputValue(), dateNote);
  await button("Quitar nota 1 de " + moment).waitFor();
  await button("Continuar").click();
  await page.waitForTimeout(1400);
  // Simulate a full web library index without filling the machine's disk.
  await page.evaluate(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (
        key.startsWith("raices-library-") &&
        JSON.parse(value).conversations.some((c) => c.status === "local")
      ) {
        Storage.prototype.setItem = save;
        throw new DOMException("Sin espacio", "QuotaExceededError");
      }
      return save.call(this, key, value);
    };
  });
  await button("Terminar y guardar recuerdo").click();
  await button("Reintentar guardado").waitFor();
  if (process.env.CHECK_QUALITY) {
    await button("Reintentar guardado").click();
  } else {
    // The audio copy is durable but the library write failed. Recover the pending take.
    await page.context().setOffline(false);
    await page.reload();
    await button("Recuperar grabación").click();
  }
  const local = page
    .getByText("Guardada en este dispositivo", { exact: true })
    .last();
  await local.waitFor();
  const noteText = (text: string) =>
    page.getByText(text, { exact: true }).filter({ visible: true });
  await noteText(nameNote).waitFor();
  await noteText(dateNote).waitFor();
  assert.equal(await noteText("Eliminar esta nota").count(), 0);
  await shot("saved36");
  await page.getByText(/^Duración · /).waitFor();
  await button("Editar título").click();
  const savedTitle = page.getByLabel("Título de la conversación");
  await savedTitle.fill("   ");
  assert(await button("Guardar título").isDisabled());
  await savedTitle.fill("Las tardes en Jaén");
  await button("Guardar título").click();
  await noteText("Las tardes en Jaén").waitFor();
  await button("Escuchar audio").click();
  await button("Pausar audio").click();
  await page.getByText("Puedes añadir participantes cuando quieras.").waitFor();
  await addEva();
  await page.getByText("Eva Pérez", { exact: true }).first().waitFor();
  assert.equal(
    await page
      .getByText("Guardada en este dispositivo", { exact: true })
      .filter({ visible: true })
      .count(),
    1,
  );
  await page
    .getByText("Eva Pérez", { exact: true })
    .first()
    .scrollIntoViewIfNeeded();
  await shot("participants");
  await page.context().setOffline(false);
  await page.reload();
  await local.waitFor();
  await button("Participantes (1) · Elegir").waitFor();
  await noteText("Las tardes en Jaén").waitFor();
  const firstSaved = page.url();
  const saved = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("raices-audio");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const files = await new Promise<Blob[]>((resolve, reject) => {
      const req = db.transaction("audio").objectStore("audio").getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return files.map((blob) => blob.size);
  });
  assert.equal(saved.length, 1);
  assert(saved[0] > 0);
  await go("/preferences/sync");
  await button("Sincronizar ahora").click();
  await page.getByText("Biblioteca actualizada.", { exact: true }).waitFor();
  assert.equal(
    (await db.all("SELECT id FROM conversations WHERE id<>?", [id])).length,
    0,
  );
  assert.equal(await page.getByRole("checkbox").count(), 1);
  console.log(
    "Pausa, reanudación, cuota agotada, reintento, recarga y sincronización manual OK",
  );
  await page.goto(firstSaved);
  await button("Ver recuerdo").click();
  await noteText(nameNote).waitFor();
  await noteText(dateNote).waitFor();
  await button(
    "Reproducir audio de la nota 1 desde " + moment,
  ).scrollIntoViewIfNeeded();
  await shot("memoryNotes35");
  await button("Reproducir audio de la nota 1 desde " + moment).click();
  await button("Pausar audio").click();
  await button("Transcripción").click();
  assert.equal(await noteText(nameNote).count(), 0);
  await button("Resumen").click();
  await removeEva();
  await page.reload();
  await button("Participantes (0) · Elegir").waitFor();
  await go("/memory/" + id);
  await addEva();
  await page.reload();
  await button("Participantes (1) · Elegir").waitFor();
  assert.equal(
    (
      await db.all(
        "SELECT person_id FROM conversation_participants WHERE conversation_id=?",
        [id],
      )
    )[0].person_id,
    p,
  );
  await removeEva();
  await go("/");
  await addEva();
  if (process.env.CHECK_QUALITY)
    await page.evaluate(() => {
      AnalyserNode.prototype.getFloatTimeDomainData = function (values) {
        values.fill(0.0025);
      };
    });
  await action.click();
  if (process.env.CHECK_QUALITY) {
    await page
      .getByText("El volumen es bajo. Acerca el micrófono a quien habla.")
      .waitFor({ timeout: 26000 });
    await shot("quiet34");
  }
  await button("Pausar").waitFor();
  await page.waitForTimeout(1400);
  await button("Terminar y guardar recuerdo").click();
  await local.waitFor();
  await button("Participantes (1) · Elegir").waitFor();
  assert.notEqual(page.url(), firstSaved);
  assert.equal(await noteText(nameNote).count(), 0);
  assert.equal(await noteText(dateNote).count(), 0);
  console.log(
    "Notas con hora, pausa, minimización, recuperación, reproducción y separación entre sesiones OK",
  );
  await button("Grabar otra conversación").click();
  await button("Participantes (0) · Elegir").waitFor();
  await page.goto(firstSaved);
  await button("Participantes (0) · Elegir").waitFor();
  console.log(
    "Participantes locales, remotos, salida de entrevista y dos grabaciones independientes OK",
  );
  // Multiple cold starts use the same local API budget. Leave room for
  // preference changes and reloads without altering the server limit.
  if (remaining < 40 && resetAt > Date.now()) {
    await page.waitForTimeout(resetAt - Date.now() + 250);
  }
  await go("/preferences/appearance");
  await page.getByRole("radio", { name: "Oscuro" }).click();
  await page.getByText("Vista previa · Modo oscuro").waitFor();
  await go("/preferences/accessibility");
  await page.getByRole("radio", { name: "Muy grande" }).click();
  for (const name of ["Más contraste", "Letra sencilla", "Reducir movimiento"])
    await page.getByRole("switch", { name }).click();
  await page.reload();
  await page
    .getByRole("radio", { name: "Muy grande", checked: true })
    .waitFor();
  for (const name of ["Más contraste", "Letra sencilla", "Reducir movimiento"])
    await page.getByRole("switch", { name, checked: true }).waitFor();
  await go("/");
  await button("Participantes (0) · Elegir").waitFor();
  await shot("dark");
  await page.setViewportSize({ width: 320, height: 640 });
  await shot("dark320");
  const participantButton = button("Participantes (0) · Elegir");
  assert(await participantButton.isVisible());
  await participantButton.click();
  await button("Participantes (0) · Cerrar").click();
  await action.scrollIntoViewIfNeeded();
  assert(await action.isVisible());
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await shot("large320");
  await page.evaluate(() => {
    navigator.storage.estimate = async () => ({
      quota: 100 * 1024 * 1024,
      usage: 98 * 1024 * 1024,
    });
  });
  await action.click();
  await button("Pausar").waitFor();
  await page
    .getByText("Queda poco espacio. Guarda pronto la grabación.")
    .waitFor();
  await shot("recordingLarge");
  await input.fill("Un nombre largo para comprobar el ajuste de texto");
  await button("Añadir nota").click();
  await page
    .getByRole("button", { name: /^Quitar nota 1 de/ })
    .scrollIntoViewIfNeeded();
  await shot("largeNotes35");
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page
    .getByText("Queda poco espacio. Guarda pronto la grabación.")
    .scrollIntoViewIfNeeded();
  await shot("space34");
  await button("Cancelar grabación").click();
  await button("Descartar grabación").waitFor();
  await shot("discardLarge");
  await button("Volver a la grabación").click();
  await page
    .getByText("Queda poco espacio. Guarda pronto la grabación.")
    .waitFor();
  await button("Cancelar grabación").click();
  await button("Descartar grabación").click();
  await action.waitFor();
  if (process.env.CHECK_ORGANIZATION) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => localStorage.removeItem("origins-device-v1"));
    const event = randomUUID();
    await db.all(
      "INSERT INTO events VALUES(?,?,'Nacimiento de Eva','birth',1952,'Jaén','approximate')",
      [event, id],
    );
    await db.all(
      "INSERT INTO event_claims SELECT ?,id FROM claims WHERE conversation_id=?",
      [event, id],
    );
    await db.all(
      "INSERT INTO conversation_participants(conversation_id,person_id) VALUES(?,?) ON CONFLICT DO NOTHING",
      [id, p],
    );
    await db.all(
      "UPDATE conversations SET bookmarks='[1]', extraction='{}' WHERE id=?",
      [id],
    );
    await go("/memories");
    const star = button("Quitar de favoritos · Recuerdo familiar");
    await button("Añadir a favoritos · Recuerdo familiar").click();
    await star.waitFor();
    await page.reload();
    await star.waitFor();
    await page.getByLabel("Buscar recuerdos").fill("jaen");
    await button("Ordenar y filtrar").click();
    await button("Fecha histórica").click();
    await button("Década").click();
    await button("Eva Pérez").click();
    await button("Favoritos").click();
    await button("Con destacados").click();
    await button("Ver resultados").scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await shot("options37");
    await button("Ver resultados").click();
    await noteText("Historia · Hacia 1952").waitFor();
    await noteText("Década de 1950").waitFor();
    await noteText("1 resultado").waitFor();
    await noteText("«" + q + "»").waitFor();
    await page
      .getByRole("button", { name: /^\d+ destacados?$/ })
      .first()
      .click();
    await page.waitForTimeout(350);
    await shot("matches37");
    await button("En este dispositivo (2)").click();
    await button("Quitar filtro").waitFor();
    await button("Listos (1)").click();
    await star.waitFor();
    await button("Ordenar y filtrar").click();
    await button("Persona").click();
    await button("Ver resultados").click();
    await noteText("Eva Pérez").first().waitFor();
    await star.click();
    await button("Quitar filtro").click();
    assert.equal(
      await page.getByLabel("Buscar recuerdos").inputValue(),
      "jaen",
    );
    await button("Añadir a favoritos · Recuerdo familiar").waitFor();
    await page.setViewportSize({ width: 320, height: 640 });
    await button("Ordenar y filtrar").click();
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    console.log(
      "Favoritos, recarga, fechas, agrupaciones, participantes, destacados y búsqueda OK",
    );
  }
  if (process.env.CHECK_SAVED) {
    await page.goto(firstSaved);
    await local.waitFor();
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await shot("savedLarge36");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => localStorage.removeItem("origins-device-v1"));
    const eventId = randomUUID();
    await db.all(
      "UPDATE conversations SET duration=5, status='queued', summary='',bookmarks='[1]' WHERE id=?",
      [id],
    );
    await page.goto(web + "/saved?id=" + id);
    await noteText("1 de 3 · En cola").waitFor();
    await shot("queued36");
    for (const [status, label] of [
      ["transcribing", "2 de 3 · Transcribiendo"],
      ["extracting", "3 de 3 · Organizando recuerdos"],
    ]) {
      await db.all("UPDATE conversations SET status=? WHERE id=?", [
        status,
        id,
      ]);
      await noteText(label).waitFor({ timeout: 12000 });
    }
    await db.all(
      "INSERT INTO events VALUES(?,?,'Nacimiento de Eva','birth',NULL,'Jaén','pending')",
      [eventId, id],
    );
    await db.all("INSERT INTO event_people VALUES(?,?)", [eventId, p]);
    await db.all(
      "UPDATE conversations SET status='ready',summary=?,extraction='{}' WHERE id=?",
      [q, id],
    );
    await noteText("El análisis ha terminado. Ya puedes salir.").waitFor({
      timeout: 12000,
    });
    await noteText("Personas mencionadas").waitFor();
    await noteText("Dudas por resolver").waitFor();
    await noteText("Acontecimientos").waitFor();
    await page.getByText(/¿En qué año ocurrió/).waitFor();
    await shot("ready36");
    await noteText("Dudas por resolver").scrollIntoViewIfNeeded();
    await shot("results36");
    await button("00:00 · " + q).click();
    await button("Pausar audio").click();
    await db.all("UPDATE conversations SET keep_audio=0 WHERE id=?", [id]);
    await page.reload();
    await noteText("Solo transcripción").waitFor();
    assert.equal(await button("Escuchar audio").count(), 0);
    assert.equal(await button("00:00 · " + q).count(), 0);
    await db.all(
      "UPDATE conversations SET status='failed', keep_audio=1, error='Error de análisis de prueba' WHERE id=?",
      [id],
    );
    await page.reload();
    await noteText("Error de análisis de prueba").waitFor();
    await button("Reintentar procesamiento").waitFor();
    await shot("failed36");
    await page.goto(web + "/saved?id=" + randomUUID());
    await noteText("No se encuentra el recuerdo.").waitFor();
    assert.equal(await button("Ver recuerdo").count(), 0);
    console.log(
      "Resumen local, etapas en vivo, resultados, reproducción, solo texto, error y ficha ausente OK",
    );
  }
  assert.deepEqual(limited, [], "Respuestas 429 en los recorridos móviles");
  console.log("Apariencia, accesibilidad y preferencias tras recarga OK");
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

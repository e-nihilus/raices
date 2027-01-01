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
  [
    "DATABASE_URL",
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "OPENAI_API_KEY",
    "ELEVENLABS_API_KEY",
  ].some((key) => process.env[key])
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
const limited: string[] = [];
try {
  console.log("Chromium", browser.version());
  let resetAt = 0;
  let remaining = Infinity;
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
    process.env.CHECK_DETAIL ? "90" : "5",
    "-b:a",
    "24k",
    "-f",
    "mp3",
    process.env.DATA_DIR + "/audio/qa",
  ]);
  const p = randomUUID(),
    s = randomUUID(),
    d = randomUUID(),
    q = process.env.CHECK_PROFILE
      ? "Eva Pérez nació en Jaén en 1952."
      : "Eva Pérez nació en Jaén.";
  await db.all(
    "INSERT INTO people(id,name,family_id) VALUES(?,'Eva Pérez',?)",
    [p, f],
  );
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Recuerdo familiar',?,'ready','qa','audio/mpeg')",
    [id, f, new Date().toISOString()],
  );
  await db.all("INSERT INTO segments VALUES (?,?,0,5,?,'Voz')", [s, id, q]);
  if (process.env.CHECK_DETAIL) {
    await db.all(
      "UPDATE conversations SET duration=90,summary=?,bookmarks='[43]' WHERE id=?",
      [
        "Eva recuerda su infancia en Jaén y el viaje en tren con su familia.",
        id,
      ],
    );
    const corrected = randomUUID();
    await db.all("INSERT INTO segments VALUES (?,?,43,45,?,'Voz')", [
      corrected,
      id,
      "El viaje en tren terminó al amanecer.",
    ]);
    await db.all("UPDATE segments SET text=? WHERE id=?", [
      "El viaje en tren terminó al anochecer.",
      corrected,
    ]);
    await db.all("INSERT INTO segments VALUES (?,?,45,49,?,'Voz')", [
      randomUUID(),
      id,
      "Llegamos a casa.",
    ]);
    for (const turn of [1, 2]) {
      fs.copyFileSync(
        process.env.DATA_DIR + "/audio/qa",
        process.env.DATA_DIR + "/audio/turn" + turn,
      );
      await db.all(
        "INSERT INTO interview_originals(conversation_id,position,audio_path,mime_type) VALUES(?,?,?,'audio/mpeg')",
        [id, turn, "turn" + turn],
      );
    }
  }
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
  async function addProfilePhoto() {
    const photoId = randomUUID();
    const { saveDocumentFile } =
      await import("../apps/server/src/documents.ts");
    const image = execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=tan:s=600x400",
      "-frames:v",
      "1",
      "-c:v",
      "mjpeg",
      "-f",
      "image2pipe",
      "pipe:1",
    ]);
    await saveDocumentFile("fixture/" + photoId, image, "image/jpeg");
    await db.all(
      "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES (?,?,'Estación de Jaén','foto','a.jpg','image/jpeg',?,?,'ready')",
      [photoId, f, "fixture/" + photoId, new Date().toISOString()],
    );
    await db.all(
      "INSERT INTO media_permissions(id,document_id,manager,policy,subjects) VALUES(?,?,?,'include',?)",
      ["document:" + photoId, photoId, user.id, JSON.stringify([p])],
    );
    return photoId;
  }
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
        animations: "disabled",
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
      path.startsWith("/api/media/story/") &&
      r.postDataJSON()?.action === "read"
    )
      return;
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
  if (process.env.CHECK_INBOX) {
    await go("/memories");
    await button("Bandeja de revisión").waitFor();
    assert.equal(await button("Centro de actividad").count(), 0);
    assert.equal(await button("Más opciones").count(), 0);
    await button("Libro de recuerdos").waitFor();
    assert.equal(await button("Audios").count(), 0);
    await shot("unified");
    await button("Ordenar y filtrar").click();
    await button("Con destacados").scrollIntoViewIfNeeded();
    assert.equal(await button("Ver resultados").count(), 0);
    await shot("compactFilters");
    await button("Documentos").click();
    await page
      .getByText("Control de detecciones", { exact: true })
      .first()
      .waitFor();
    await button("Audios").click();
    await page
      .getByText("Recuerdo familiar", { exact: true })
      .first()
      .waitFor();
    await button("Todos").click();
    await button("Cerrar opciones").click();
    const voiceSegment = randomUUID(),
      voiceClaim = randomUUID(),
      story = "Mi padre vivió en Jaén.";
    await db.all("INSERT INTO segments VALUES (?,?,5,8,?,'Voz')", [
      voiceSegment,
      id,
      story,
    ]);
    await db.all("INSERT INTO claims VALUES (?,?,?,?,?,?,'pending')", [
      voiceClaim,
      id,
      null,
      voiceSegment,
      story,
      story,
    ]);
    await go("/memories");
    await button("Bandeja de revisión · 1").click();
    await button("Pendientes · 1").waitFor();
    await button("Identificar voz").click();
    await page.getByText("¿Quién habla?", { exact: true }).first().waitFor();
    await button("Volver").click();
    await button("Historial · 2").click();
    await button("Abrir fuente · Control de detecciones").click();
    await page.getByText("Cita del archivo", { exact: true }).waitFor();
    await db.all("DELETE FROM claims WHERE id=?", [voiceClaim]);
    await db.all("DELETE FROM segments WHERE id=?", [voiceSegment]);
    assert.equal(writes.length, 0);
    console.log(
      "Bandeja, identificación de voz y fuente documental sin escrituras OK",
    );
  }
  if (process.env.CHECK_MODE) {
    const candidate = "/candidate?personId=" + p + "&candidateId=" + relative;
    await go(candidate);
    if (process.env.CHECK_QUESTIONS) {
      await button("Preparar pregunta").click();
      const prompt = page.getByLabel("Pregunta", { exact: true });
      await prompt.waitFor();
      assert.equal(
        await prompt.inputValue(),
        "¿Eva Pérez y Rosa eran la misma persona?",
      );
      await page.getByLabel("Contexto", { exact: true }).fill("Álbum de Jaén");
      await page.evaluate(() => {
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key.startsWith("origins-questions-v1/")) {
            Storage.prototype.setItem = save;
            throw new DOMException("Sin espacio", "QuotaExceededError");
          }
          return save.call(this, key, value);
        };
      });
      await button("Guardar pregunta").click();
      await page.getByText(/^No se pudo guardar en este dispositivo/).waitFor();
      assert.equal(
        await prompt.inputValue(),
        "¿Eva Pérez y Rosa eran la misma persona?",
      );
      await button("Guardar pregunta").click();
      await button("Abrir coincidencia").waitFor();
      await button("Editar pregunta").click();
      await prompt.fill("¿Dónde nació Eva?");
      await button("Guardar pregunta").click();
      await button("Aplazar").click();
      await button("Aplazadas · 1").waitFor();
      await page.reload();
      await button("Aplazadas · 1").click();
      await page.getByText("Álbum de Jaén", { exact: true }).waitFor();
      await page.getByText("¿Dónde nació Eva?", { exact: true }).waitFor();
      await button("Reabrir").click();
      await button("Responder").click();
      await page
        .getByLabel("Respuesta", { exact: true })
        .fill("Nació en Jaén.");
      assert(await button("Guardar respuesta").isDisabled());
      await button("Elegir fragmento").click();
      await page
        .getByPlaceholder("Buscar por recuerdo o palabras")
        .fill("Jaen");
      await button("Usar este fragmento").click();
      await button("Guardar respuesta").click();
      await button("Respondidas · 1").waitFor();
      await page.reload();
      await button("Respondidas · 1").click();
      await page.getByText("Nació en Jaén.", { exact: true }).waitFor();
      await page
        .getByRole("button", { name: /^Abrir testimonio · Recuerdo familiar/ })
        .first()
        .click();
      await page
        .getByText(/^Fragmento original ·/)
        .first()
        .waitFor();
      assert.equal(new URL(page.url()).searchParams.get("segment"), s);
      await button("Volver").click();
      await button("Reabrir").click();
      await page.getByText("Respuesta anterior", { exact: true }).waitFor();
      await button("Abrir coincidencia").click();
      assert.equal(
        new URL(page.url()).searchParams.get("candidateId"),
        relative,
      );
      assert.equal(
        (await db.all("SELECT id FROM people WHERE id IN (?,?)", [relative, p]))
          .length,
        2,
      );
      await button("Volver").click();
      await button("Eliminar pregunta").click();
      await button("Confirmar eliminación").click();
      await button("Pendientes · 0").waitFor();
      await button("Nueva pregunta").click();
      await button("Eva Pérez").click();
      await prompt.fill("¿Con quién vivía?");
      await button("Elegir fragmento").click();
      await button("Usar este fragmento").click();
      await button("Guardar pregunta").click();
      await button("Abrir ficha").waitFor();
      await page.getByText("Origen", { exact: true }).waitFor();
      assert.deepEqual(writes, []);
      console.log(
        "Pregunta, edición, aplazamiento, recargas, respuesta con testimonio y reapertura sin fusionar OK",
      );
      await go(candidate);
    }
    await button("Elegir modo de grabación").click();
    const selected = (label: string) =>
      page
        .locator('[role="radio"][aria-checked="true"]')
        .filter({ hasText: label })
        .waitFor();
    await selected("Modo Entrevistar");
    await page.getByText("Modo Escuchar", { exact: true }).click();
    await selected("Modo Escuchar");
    await button("Volver").click();
    await button("Elegir modo de grabación").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("candidateId"), relative);
    await go("/conversation-mode");
    await selected("Modo Entrevistar");
    await button("Volver").click();
    await button("Empezar entrevista").waitFor();
    console.log(
      "Modo temporal, preferencia, acceso directo y vuelta a coincidencias OK",
    );
  }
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
  if (process.env.CHECK_FAMILY) {
    await page.setViewportSize({ width: 320, height: 640 });
    await go("/family");
    await button("Mi lugar en el árbol").click();
    await page.getByText("Elige tu ficha", { exact: true }).first().waitFor();
    await shot("reference325");
    await go("/candidate?personId=" + p + "&candidateId=" + relative);
    await page.getByText("Posible coincidencia", { exact: true }).waitFor();
    const warning = page.getByText("Comprueba si es la misma persona");
    await warning.waitFor();
    const bounds = await warning.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 320);
    await shot("candidate325");
    await button("Dejar pendiente").click();
    assert.equal(
      (await db.all("SELECT id FROM people WHERE family_id=?", [f])).length,
      2,
    );
    await page.setViewportSize({ width: 390, height: 844 });
  }
  if (
    process.env.CHECK_FAMILY ||
    process.env.CHECK_VIEWS ||
    process.env.CHECK_NAMES
  ) {
    await db.all(
      "INSERT INTO family_reference_people(family_id,user_id,person_id) VALUES(?,?,?)",
      [f, user.id, p],
    );
  }
  if (process.env.CHECK_VIEWS) {
    for (const name of ["Clara", "Leo"]) {
      const person = randomUUID();
      await db.all("INSERT INTO people(id,name,family_id) VALUES(?,?,?)", [
        person,
        name,
        f,
      ]);
      await db.all("INSERT INTO manual_relationships VALUES(?,?,?,?,?)", [
        randomUUID(),
        f,
        name === "Clara" ? person : p,
        name === "Clara" ? relative : person,
        "madre",
      ]);
    }
  }
  const firstAna = randomUUID(),
    secondAna = randomUUID();
  if (process.env.CHECK_NAMES) {
    await db.all(
      "INSERT INTO people(id,name,family_id,aliases) VALUES(?,'Ana Ruiz',?,?),(?,'Ana Ruiz',?,?)",
      [firstAna, f, "[]", secondAna, f, JSON.stringify(["Anita"])],
    );
    await db.all("INSERT INTO manual_relationships VALUES(?,?,?,?,?)", [
      randomUUID(),
      f,
      firstAna,
      relative,
      "madre",
    ]);
    for (const [person, year, place] of [
      [firstAna, 1932, "Jaén"],
      [secondAna, null, "Linares"],
    ] as const) {
      const event = randomUUID();
      await db.all(
        "INSERT INTO events VALUES(?,?,'Nacimiento de Ana Ruiz','birth',?,?,'confirmed')",
        [event, id, year, place],
      );
      await db.all("INSERT INTO event_people VALUES(?,?)", [event, person]);
      await db.all(
        "INSERT INTO event_claims SELECT ?,id FROM claims WHERE conversation_id=?",
        [event, id],
      );
    }
  }
  if (process.env.CHECK_PROFILE) {
    const event = randomUUID();
    await db.all(
      "INSERT INTO events VALUES(?,?,'Nacimiento de Eva','birth',1952,'Jaén','confirmed')",
      [event, id],
    );
    await db.all("INSERT INTO event_people VALUES(?,?)", [event, p]);
    await db.all(
      "INSERT INTO event_claims SELECT ?,id FROM claims WHERE conversation_id=?",
      [event, id],
    );
    await db.all("INSERT INTO family_reference_people VALUES(?,?,?)", [
      f,
      user.id,
      relative,
    ]);
    await db.all("INSERT INTO conversation_speakers VALUES(?,'Voz',?,1,?)", [
      id,
      p,
      user.id,
    ]);
    await db.all(
      "INSERT INTO media_permissions(id,conversation_id,manager,policy,subjects) VALUES(?,?,?,'include',?)",
      ["audio:" + id, id, user.id, JSON.stringify([p])],
    );
    await db.all("INSERT INTO person_genders VALUES(?, ?)", [p, "female"]);
    await addProfilePhoto();
  }
  await go("/family");
  if (process.env.CHECK_NAMES) {
    const first = "Ana Ruiz · abuela materna · 1932 · Jaén";
    const second = "Ana Ruiz · Anita · Linares";
    await page.getByLabel("4 personas", { exact: true }).waitFor();
    await button("Buscar persona").click();
    await page.getByLabel("Buscar ficha").fill("ana ruiz");
    await button("Abrir ficha, " + first).waitFor();
    await button("Abrir ficha, " + second).waitFor();
    await shot("names317");
    await page.getByLabel("Buscar ficha").fill("linares");
    assert.equal(await button("Abrir ficha, " + first).count(), 0);
    await button("Abrir ficha, " + second).click();
    await button("Cronología personal").waitFor();
    assert.ok(page.url().includes(secondAna));
    await button("Volver").click();
    await button("Herramientas").click();
    await button("Ver recorrido entre personas").click();
    await page.getByLabel("Buscar familiar").fill("1932");
    await button(first).click();
    await page.getByText("Eva Pérez → " + first, { exact: true }).waitFor();
    await button("Cerrar panel").click();
    await button("Editar con voz").click();
    await button("Cambiar persona").click();
    await page.getByLabel("Buscar ficha").fill("Ana Ruiz");
    await button(first).waitFor();
    await button(second).waitFor();
    await shot("voice317");
    await button(first).click();
    await page.getByText(first, { exact: true }).waitFor();
    await button("Cambiar persona").click();
    await page.getByLabel("Buscar ficha").fill("Anita");
    await button(second).click();
    await page.getByText(second, { exact: true }).waitFor();
    await button("Volver").click();
    assert.deepEqual(writes, []);
    console.log(
      "Homónimos · año parcial, lugar, alias, parentesco, ficha, recorrido y voz OK",
    );
  }
  if (process.env.CHECK_FAMILY) {
    await button("Buscar persona").waitFor();
    assert.ok(await button("Editar con voz").isEnabled());
    const helpVoice = button("Qué puedo editar con voz");
    await helpVoice.click();
    await page
      .getByText("Parejas y cambios de estado", { exact: true })
      .waitFor();
    await shot("voice-help");
    await helpVoice.click();
    await page
      .getByText("Parejas y cambios de estado", { exact: true })
      .waitFor({ state: "detached" });
    await page.waitForTimeout(350);
    await shot("family315");
    await button("Buscar persona").click();
    await page.getByLabel("Buscar ficha").fill("ros");
    await button("Ver desde aquí, Rosa").waitFor();
    await shot("view325");
    await page.setViewportSize({ width: 320, height: 640 });
    const view = button("Ver desde aquí, Rosa");
    const text = view.getByText("Ver desde aquí", { exact: true });
    const enlarge = await page.addStyleTag({
      content: await page
        .getByRole("dialog")
        .locator('[dir="auto"]')
        .evaluateAll((nodes: HTMLElement[]) =>
          nodes
            .map((node, i) => {
              node.dataset.scaleTest = String(i);
              const css = getComputedStyle(node);
              return `[data-scale-test="${i}"] { font-size: ${parseFloat(css.fontSize) * 2}px !important; line-height: ${parseFloat(css.lineHeight) * 2}px !important }`;
            })
            .join("\n"),
        ),
    });
    await view.scrollIntoViewIfNeeded();
    assert.ok(
      await text.evaluate(
        (el: HTMLElement) =>
          el.scrollWidth <= el.clientWidth &&
          parseFloat(getComputedStyle(el).fontSize) >= 28,
      ),
    );
    await shot("viewLarge325");
    const center = button("Centrar, Rosa").getByText("Centrar", {
      exact: true,
    });
    assert.ok(
      await center.evaluate(
        (el: HTMLElement) =>
          el.getBoundingClientRect().height <=
          parseFloat(getComputedStyle(el).lineHeight) + 1,
      ),
      "Centrar debe caber en una sola línea",
    );
    await enlarge.evaluate((el: HTMLElement) => el.remove());
    await page.setViewportSize({ width: 390, height: 844 });
    await button("Ver desde aquí, Rosa").click();
    await page.getByText("Viendo el árbol desde Rosa").waitFor();
    await button("Volver a mí").click();
    await button("Buscar persona").click();
    await button("Centrar, Rosa").click();
    await button("Volver a mí").click();
    assert.equal(await button("Escuchar historias").count(), 0);
    assert.equal(await button("Buscar en todo").count(), 0);
    assert.equal(await button("Editar").count(), 0);
    assert.equal(await button("Añadir familiar").count(), 0);
    await button("Buscar persona").click();
    await button("Abrir ficha, Rosa").click();
    await button("Añadir familiar").click();
    await page
      .getByText("Añadir familiar de Rosa", { exact: true })
      .first()
      .waitFor();
    assert.equal(await button("Preparar pregunta").count(), 0);
    await button("Cerrar formulario").click();
    await button("Familia cercana").click();
    assert.equal(
      await page.getByRole("button", { name: /^Añadir familiar/ }).count(),
      1,
    );
    await button("Volver").click();
    await button("Herramientas").click();
    await button("Fusionar fichas").waitFor();
    await page.waitForTimeout(300);
    await shot("edit315");
    await button("Fusionar fichas").click();
    await page
      .getByText("No hay posibles coincidencias para fusionar.")
      .waitFor();
    await button("Volver a herramientas").click();
    for (const [action, title] of [
      ["Editar ficha", "Género"],
      ["Revisar vínculos familiares", "Revisar vínculos familiares"],
    ]) {
      await button(action).click();
      if (action === "Revisar vínculos familiares")
        await page.waitForURL("**/preferences/tree");
      else await button("Rosa").click();
      await page.getByText(title, { exact: true }).first().waitFor();
      await button("Volver").click();
      await button("Herramientas").click();
    }
    await button("Cerrar panel").click();
    await button("Buscar persona").click();
    await button("Abrir ficha, Rosa").click();
    await page.getByText("Ficha biográfica", { exact: true }).waitFor();
    assert.equal(await button("Cronología personal").count(), 0);
    await button("Volver").click();
    await page.route(
      "**/library/sync",
      (route) =>
        route.fulfill({ status: 503, json: { error: "Sin conexión" } }),
      { times: 1 },
    );
    await go("/family");
    await button("Volver a actualizar").waitFor();
    await page.getByRole("button", { name: /Cerrar aviso/ }).click();
    await button("Herramientas").click();
    await button("Cerrar panel").click();
    await button("Volver a actualizar").click();
    await button("Volver a actualizar").waitFor({ state: "detached" });
    console.log(
      "Familia · búsqueda, perspectiva, referencia, ficha y edición OK",
    );
    // Reserve API capacity for the recording and recovery journeys.
    if (remaining < 100 && resetAt > Date.now())
      await page.waitForTimeout(resetAt - Date.now() + 250);
  }
  if (process.env.CHECK_VIEWS) {
    const views = async () => {
      await button("Herramientas").click();
      await button("Vistas del árbol").click();
    };
    const count = async (n: number) =>
      page
        .getByLabel(n + " personas", { exact: true })
        .first()
        .waitFor();
    const snapshot = async () =>
      Promise.all(
        [
          "people",
          "manual_relationships",
          "document_relationships",
          "family_reference_people",
        ].map((table) => db.all("SELECT * FROM " + table + " ORDER BY 1")),
      );
    const before = await snapshot();
    await count(4);
    await views();
    await shot("views316");
    await button("Plegar rama").click();
    await button("Rosa").click();
    await button("Aplicar vista").click();
    await count(3);
    await button("Abrir árbol en pantalla completa").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("3 personas", { exact: true }).waitFor();
    await dialog.getByRole("button", { name: "Ajustar vista" }).click();
    assert.equal(
      await dialog.getByRole("button", { name: /Ver ficha de Clara/ }).count(),
      0,
    );
    await button("Cerrar pantalla completa").click();
    await dialog.waitFor({ state: "hidden" });
    await views();
    await button("Desplegar rama de Rosa").click();
    await button("Aplicar vista").click();
    await count(4);
    for (const [scope, total] of [
      ["Descendientes", 2],
      ["Familia cercana", 3],
      ["Ascendientes", 3],
    ] as const) {
      await views();
      await button(scope).click();
      await button("Aplicar vista").click();
      await count(total);
    }
    await views();
    await button("Limitar").click();
    await button("Más").click();
    await page.getByText(/3 de 4 fichas visibles/).waitFor();
    await button("Menos").click();
    await button("Aplicar vista").click();
    await count(2);
    await button("Restablecer vista").click();
    await count(4);
    await button("Herramientas").click();
    await button("Ver recorrido entre personas").click();
    await button("Clara").click();
    await button("Mostrar solo este recorrido").click();
    await count(3);
    await page.waitForTimeout(300);
    await shot("route316");
    for (const name of ["Eva Pérez", "Rosa", "Clara"])
      await page
        .getByRole("button", { name: new RegExp("Ver ficha de " + name) })
        .waitFor();
    assert.equal(
      await page.getByRole("button", { name: /Ver ficha de Leo/ }).count(),
      0,
    );
    await button("Buscar persona").click();
    await button("Centrar, Leo").click();
    await count(4);
    await button("Volver a mí").click();
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(writes, []);
    console.log(
      "Vistas, generaciones, plegado, pantalla completa y recorrido sin escrituras OK",
    );
  }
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
  if (process.env.CHECK_PROFILE) {
    await page
      .getByLabel("Fotografía vinculada · Estación de Jaén")
      .first()
      .waitFor();
    await page.getByText("Hija de Rosa", { exact: true }).waitFor();
    await button("Escuchar su voz").waitFor();
    await page.waitForTimeout(300);
    await shot("profile318");
    await button("Escuchar su voz").click();
    await button("Pausar audio").click();
    await button("Cerrar reproductor").click();
    await button("Nacimiento · 1952").click();
    await page
      .getByText("Fragmento original · 00:00", { exact: true })
      .waitFor();
    assert.ok(page.url().includes(s));
    await button("Volver").click();
    await button("Ver biografía").waitFor();
    assert.equal(
      await page.getByRole("button", { name: /^Historias,/ }).count(),
      0,
    );
    await button("Ver biografía").click();
    await page.getByRole("button", { name: /^Historias,/ }).click();
    await page.getByRole("button", { name: /^Recuerdo familiar,/ }).waitFor();
    await button("Volver").click();
    await page.getByRole("button", { name: /^Archivos,/ }).click();
    await page
      .getByRole("button", { name: /^Control de detecciones,/ })
      .waitFor();
    await page.getByRole("button", { name: /^Archivos,/ }).click();
    // The summary sorts by position, but each result uses its original index.
    const sources = "**/api/people/" + p + "/sources";
    const first = "https://example.test/archivo";
    const second = "https://example.test/prensa";
    await page.route(sources, (route) =>
      route.fulfill({
        json: [
          {
            id: randomUUID(),
            query: "Fuentes de Eva",
            createdAt: "2026-01-01",
            text: "Archivo y prensa",
            citations: [
              { title: "Diario", url: second, start: 10, end: 16 },
              { title: "Registro", url: first, start: 0, end: 7 },
            ],
          },
        ],
      }),
    );
    await button("Fuentes en internet").click();
    const originalOpen = await page.evaluateHandle(() => window.open);
    try {
      await page.evaluate(() => {
        window.open = (url) => {
          document.body.dataset.openedSource = String(url);
          return null;
        };
      });
      const results = page.getByRole("button", {
        name: "Abrir fuente externa",
      });
      for (const [link, expected] of [
        [page.getByText("Archivo [Registro]", { exact: true }), first],
        [page.getByText("prensa [Diario]", { exact: true }), second],
        [results.nth(1), first],
        [results.nth(0), second],
      ] as const) {
        await link.click();
        assert.equal(
          await page.locator("body").getAttribute("data-opened-source"),
          expected,
        );
      }
    } finally {
      await page.evaluate((open) => {
        window.open = open;
        delete document.body.dataset.openedSource;
      }, originalOpen);
      await originalOpen.dispose();
      await page.unroute(sources);
    }
    await button("Fuentes en internet").click();
    console.log("Enlaces del resumen y resultados en orden inverso OK");
    await button("Familia cercana").click();
    const evidence = page.getByRole("button", {
      name: /^Fuente · Control de detecciones/,
    });
    await evidence.scrollIntoViewIfNeeded();
    await shot("links318");
    await evidence.click();
    await page.getByText("Cita del archivo", { exact: true }).waitFor();
    assert.ok(page.url().includes(docClaim));
    await button("Volver").click();
    await button("Ver ficha de Rosa").click();
    await page
      .getByText("Rosa", { exact: true })
      .filter({ visible: true })
      .waitFor();
    assert.ok(page.url().includes(relative));
    await page.setViewportSize({ width: 320, height: 640 });
    await page.waitForTimeout(250);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    await shot("partial318");
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await button("Escuchar su voz").count(), 0);
    assert.equal(await button("Cronología personal").count(), 0);
    await button("Volver").click();
    assert.deepEqual(writes, []);
    console.log(
      "Ficha · fotografía, voz, fecha, historias, archivos, vínculo documentado y ficha parcial OK",
    );
  }
  const releaseSync = Promise.withResolvers<void>();
  await page.route(
    "**/api/library/sync",
    async (route) => {
      await releaseSync.promise;
      await route.fallback();
    },
    { times: 1 },
  );
  try {
    await button("Perfil multimedia").click();
    await button("Añadir · Vídeo").waitFor({ timeout: 1500 });
    assert.equal(await button("Abrir borrador privado").count(), 0);
  } finally {
    releaseSync.resolve();
  }

  if (process.env.CHECK_PROFILE) {
    await button("Cronología personal").click();
    await button("Ver cronología familiar").waitFor();
  } else assert.equal(await button("Cronología personal").count(), 0);
  console.log(
    "Recorrido, fuente, vista previa, ficha directa, multimedia y disponibilidad de cronología personal OK",
  );
  if (process.env.CHECK_ARCHIVE) {
    await db.all("UPDATE people SET aliases=? WHERE id=?", [
      JSON.stringify(["Evita"]),
      p,
    ]);
    await db.all(
      "UPDATE claims SET certainty='pending' WHERE conversation_id=?",
      [id],
    );
    const brother = randomUUID();
    await db.all("INSERT INTO people(id,name,family_id) VALUES(?,'Luis',?)", [
      brother,
      f,
    ]);
    await db.all("INSERT INTO manual_relationships VALUES(?,?,?,?,?)", [
      randomUUID(),
      f,
      relative,
      brother,
      "madre",
    ]);
  }
  await go("/archive");
  if (process.env.CHECK_ARCHIVE) {
    const text = (label: string) =>
      page.getByText(label, { exact: true }).filter({ visible: true }).first();
    const ask = async (query: string) => {
      await page.getByPlaceholder("Escribe tu pregunta…").fill(query);
      await button("Enviar pregunta").click();
    };
    await text("Preguntas sugeridas").waitFor();
    assert.ok(await button("Enviar pregunta").isDisabled());
    await shot("archive319");
    await ask("¿Qué familiares tiene Eva Pérez en el árbol?");
    await text("Familia de Eva Pérez").waitFor();
    await page.getByText(/^Deducción ·/).waitFor();
    await shot("tree319");
    await button("Ver vínculos y fuentes").click();
    await page
      .getByRole("button", { name: /^Fuente · Control de detecciones/ })
      .waitFor();
    await button("Volver").click();
    await ask("¿Quién es la madre de Eva Pérez?");
    await text("Documento").waitFor();
    await text("«" + literal + "»").click();
    await text("Cita del archivo").waitFor();
    assert.ok(page.url().includes(docClaim));
    await button("Volver").click();
    await button("Explorar").click();
    const lookup = page.getByLabel("Búsqueda universal", { exact: true });
    await lookup.fill("inexistente987");
    await text("Sin resultados en la biblioteca disponible.").waitFor();
    await lookup.fill("eva perez");
    await text("Eva Pérez").waitFor();
    await lookup.fill("evita");
    await text("Evita").waitFor();
    await shot("find319");
    await text("Evita").click();
    await text("Ficha biográfica").waitFor();
    assert.ok(page.url().includes(p));
    await button("Volver").click();
    assert.equal(await lookup.inputValue(), "evita");
    await lookup.fill("");
    await text("Control de detecciones").waitFor();
    await button("Aportar").click();
    await shot("add319");
    await button("Carta").click();
    await text("Añadir al archivo familiar").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("kind"), "Carta");
    await page
      .getByText("Tipo de archivo", { exact: true })
      .locator("..")
      .locator('[aria-selected="true"]')
      .filter({ hasText: "Carta" })
      .waitFor();
    await button("Volver").click();
    await button("Preguntar").click();
    await text("«" + literal + "»").waitFor();
    await button("Otra pregunta").click();
    await ask("¿Dónde nació Eva Pérez?");
    await text("Conversación").waitFor();
    await text("Dato pendiente").waitFor();
    await page.setViewportSize({ width: 320, height: 640 });
    await page.waitForTimeout(300);
    await shot("pending319");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert.deepEqual(writes, []);
    console.log(
      "Archivo · árbol, deducción, documento, nombre, alias, aportación y dato pendiente OK",
    );
  }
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
  if (process.env.CHECK_DETAIL) {
    const text = (label: string) =>
      page.getByText(label, { exact: true }).filter({ visible: true }).first();
    const tools = button("Más opciones del recuerdo");
    const player = button("Escuchar audio");
    const timer = page.getByText(/^\d+:\d\d \/ \d+:\d\d$/).first();
    const visiblePlayer = async () => {
      const box = await player.boundingBox();
      assert(
        box && box.y >= 0 && box.y + box.height <= page.viewportSize()!.height,
        "reproductor fuera de pantalla",
      );
      assert(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
    };
    await text("Fragmento original · 00:00").waitFor();
    await player.waitFor();
    await shot("source39");
    await button("Corregir este fragmento").click();
    await text("Alcance de la corrección").waitFor();
    await button("Cancelar").click();
    await button("Historial de correcciones").click();
    await text("Historial de la biblioteca familiar").waitFor();
    await button("Cerrar historial").click();
    await button("Revisar permisos y perfiles").click();
    await button("Guardar permisos y etiquetas").waitFor();
    await visiblePlayer();
    await button("Resumen").click();
    await button("Retroceder 15 segundos").click();
    await page.getByText(/^00:00 *\//).waitFor();
    await button("Avanzar 15 segundos").click();
    await page.getByText(/^00:15 *\//).waitFor();
    const position = await timer.innerText();
    await shot("summary39");
    for (const name of [
      "Texto",
      "Personas",
      "Datos",
      "Más opciones del recuerdo",
      "Resumen",
    ]) {
      await button(name).click();
      await visiblePlayer();
      assert.equal(
        await timer.innerText(),
        position,
        "Tiempo perdido al abrir " + name,
      );
    }
    await player.click();
    await button("Personas").click();
    await button("Ver ficha de Eva Pérez").waitFor();
    await text("¿Quién habla?").waitFor();
    await shot("people39");
    await button("Datos").click();
    await page.getByText(/^00:1[6-9] *\//).waitFor();
    await button("Pausar audio").click();
    await button("Editar textos").scrollIntoViewIfNeeded();
    await visiblePlayer();
    await shot("facts39");
    await button("Editar textos").click();
    const draft = page.getByLabel("Dato interpretado", { exact: true });
    await draft.fill("Borrador sin guardar");
    await button("Resumen").click();
    await button("Datos").click();
    assert.equal(await draft.inputValue(), "Borrador sin guardar");
    await button("Cancelar").click();
    await button("Ver fragmento original").click();
    await button("Ver transcripción completa").click();
    await button("Corregir voz de este fragmento").first().waitFor();
    const selected = page.locator('[aria-selected="true"][role="button"]');
    const corrected = "El viaje en tren terminó al anochecer.";
    await text(corrected).click();
    await selected.filter({ hasText: corrected }).waitFor();
    await button("Pausar audio").click();
    await text(
      "Transcripción inicial · El viaje en tren terminó al amanecer.",
    ).waitFor();
    await player.waitFor();
    const paused = await timer.innerText();
    await shot("sync310");
    await go("/memory/" + id);
    await button("Texto").click();
    await selected.filter({ hasText: corrected }).waitFor();
    await player.waitFor();
    assert.equal(await timer.innerText(), paused);
    await player.click();
    await selected.filter({ hasText: "Llegamos a casa." }).waitFor();
    await button("Pausar audio").click();
    await button("Retroceder 15 segundos").click();
    await page.getByText(/^00:3[01] *\//).waitFor();
    assert.equal(await selected.filter({ hasText: corrected }).count(), 0);
    const mix = await timer.innerText();
    await button("Datos").click();
    await button("Abrir respuesta 1").click();
    await page.getByText(/^00:00 *\//).waitFor();
    await button("Avanzar 15 segundos").click();
    await page.getByText(/^00:15 *\//).waitFor();
    await shot("turn310");
    await button("Abrir respuesta 2").click();
    await page.getByText(/^00:00 *\//).waitFor();
    await button("Abrir respuesta 1").click();
    await page.getByText(/^00:15 *\//).waitFor();
    await button("Cerrar respuesta 1").click();
    assert.equal(await timer.innerText(), mix);
    console.log(
      "Texto corregido, cambio automático de frase, pausa, recarga y turnos independientes OK",
    );
    await tools.click();
    await shot("tools39");
    await button("Eliminar este recuerdo").click();
    await button("Conservar recuerdo").click();
    assert.equal(await button("Confirmar eliminación").count(), 0);
    await visiblePlayer();
    if (writes.length)
      throw Error("La ficha escribió sin confirmación: " + writes.join(", "));
    await page.evaluate(() =>
      localStorage.setItem(
        "origins-device-v1",
        JSON.stringify({ theme: "dark", scale: 1.3, contrast: true }),
      ),
    );
    await page.setViewportSize({ width: 320, height: 640 });
    await go("/memory/" + id);
    await player.waitFor();
    await button("Texto").click();
    await text("El viaje en tren terminó al anochecer.").waitFor();
    await visiblePlayer();
    await shot("large39");
    await page.evaluate(() => localStorage.removeItem("origins-device-v1"));
    await db.all("UPDATE conversations SET keep_audio=0 WHERE id=?", [id]);
    await page.reload();
    await text("Solo transcripción").waitFor();
    await button("Texto").click();
    assert.equal(await player.count(), 0);
    await text(q).waitFor();
    await db.all("UPDATE conversations SET keep_audio=1 WHERE id=?", [id]);
    if (process.env.CHECK_READING) {
      await page.setViewportSize({ width: 390, height: 844 });
      await go("/memory/" + id);
      await button("Leer historia").click();
      await text("Toca un párrafo para ver su fuente.").waitFor();
      assert.equal(await button("Vista previa para compartir").count(), 0);
      assert.equal(await button("Ajustes").count(), 0);
      await shot("clean311");
      await text(corrected).click();
      await text("Fragmento original · 00:43").waitFor();
      await text("El viaje en tren terminó al amanecer.").waitFor();
      await button("Volver").click();
      await text("Toca un párrafo para ver su fuente.").waitFor();
      await button("Volver").click();
      await button("Leer historia").waitFor();
      const photoId = await addProfilePhoto();
      await db.all(
        "INSERT INTO media_permissions(id,conversation_id,manager,policy,subjects) VALUES(?,?,?,'include',?)",
        ["audio:" + id, id, user.id, JSON.stringify([p])],
      );
      await go("/memory/" + id);
      await button("Leer historia").click();
      await page
        .getByText("Foto relacionada · Estación de Jaén", { exact: true })
        .waitFor();
      const openPreview = button("Vista previa para compartir");
      const confirm = button("Descargar copia de texto");
      let downloads = 0;
      page.on("download", () => downloads++);
      await openPreview.click();
      await confirm.waitFor();
      await shot("preview311");
      await button("Cancelar").click();
      await openPreview.click();
      assert.equal(downloads, 0);
      const downloaded = page.waitForEvent("download");
      await confirm.click();
      const file = await downloaded;
      assert.equal(file.suggestedFilename(), "origins-historia.txt");
      assert.equal(
        fs.readFileSync(await file.path(), "utf8"),
        [
          "Recuerdo familiar",
          "Eva recuerda su infancia en Jaén y el viaje en tren con su familia.",
          q,
          corrected,
          "Llegamos a casa.",
        ].join("\n\n"),
      );
      await openPreview.click();
      await db.all(
        "UPDATE conversations SET summary='Otro resumen' WHERE id=?",
        [id],
      );
      await confirm.click();
      await page
        .getByText(/^La historia o sus permisos han cambiado/)
        .waitFor();
      assert.equal(downloads, 1);
      await db.all("UPDATE conversations SET summary=? WHERE id=?", [
        "Eva recuerda su infancia en Jaén y el viaje en tren con su familia.",
        id,
      ]);
      await db.all(
        "UPDATE media_permissions SET policy='exclude',revision=revision+1 WHERE conversation_id=?",
        [id],
      );
      await confirm.click();
      await page.getByText(/^No se pudo preparar la copia/).waitFor();
      assert.equal(downloads, 1);
      await db.all("DELETE FROM media_permissions WHERE conversation_id=?", [
        id,
      ]);
      await db.all("DELETE FROM documents WHERE id=?", [photoId]);
      console.log(
        "Lectura, fuente corregida, foto autorizada, cancelación, copia exacta y revocación OK",
      );
    }
    // Leave room for the independent recording and recovery scenarios.
    if (remaining < 70 && resetAt > Date.now()) {
      await page.waitForTimeout(resetAt - Date.now() + 250);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    console.log(
      "Ficha, cuatro secciones, permisos, historial, fuentes, reproducción continua y sin audio OK",
    );
  }
  if (process.env.CHECK_REVIEW) {
    const [simple] = await db.all(
      "SELECT id FROM claims WHERE conversation_id=?",
      [id],
    );
    await db.all("UPDATE claims SET certainty='approximate' WHERE id=?", [
      simple.id,
    ]);
    await go("/memories");
    await button("Bandeja de revisión · 1").click();
    await button("Revisar dato").waitFor();
    await button("Filtrar por persona o rama").click();
    await button("Rosa").click();
    assert.equal(await button("Revisar dato").count(), 0);
    await button("Su rama").click();
    await button("Revisar dato").waitFor();
    await button("Cerrar filtros").click();
    await button("Revisar dato").click();
    await button("Sí, es correcto").waitFor();
    await button("Volver").click();
    await button("Rama de Rosa").waitFor();
    await button("Historial · 1").click();
    await button("Abrir fuente · Control de detecciones").click();
    await page.getByText("Cita del archivo", { exact: true }).waitFor();
    await button("Volver").click();
    await button("Historial de correcciones").click();
    await page.getByText("Historial de la biblioteca familiar").waitFor();
    await button("Volver").click();
    console.log(
      "Bandeja, persona y descendientes, revisión dirigida, historial y documento OK",
    );
    await button("Bandeja de revisión · 1").click();
    await button("Revisar datos de audio · 1").click();
    await button("Sí, es correcto").waitFor();
    await shot("review312");
    await button("No estoy seguro").click();
    await page.getByText("El dato sigue pendiente").waitFor();
    await button("Aclarar por escrito o por voz").click();
    await button("Grabar respuesta").waitFor();
    await page.getByLabel("Tu respuesta").fill("Tengo dudas");
    await button("Volver a las opciones").click();
    if (process.env.CHECK_DEFERRALS) {
      await page.evaluate(() => {
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key.startsWith("origins-deferred-claims-v1/")) {
            Storage.prototype.setItem = save;
            throw new DOMException("Sin espacio", "QuotaExceededError");
          }
          return save.call(this, key, value);
        };
      });
      await button("Revisar más tarde").click();
      await page
        .getByText(/^No se pudo guardar el cambio en este dispositivo/)
        .waitFor();
      await button("Sí, es correcto").waitFor();
    }
    await button("Revisar más tarde").click();
    await page.getByText("Fin de esta revisión").waitFor();
    assert.equal(writes.length, 0);
    await button("Volver a la bandeja").click();
    await button("Aplazados · 1").waitFor();
    await button("Volver").click();
    await page.reload();
    await button("Bandeja de revisión").click();
    await button("Aplazados · 1").click();
    await button("Abrir fuente · Recuerdo familiar").click();
    await page
      .getByText(/^Fragmento original ·/)
      .first()
      .waitFor();
    await button("Volver").click();
    await button("Recuperar dato").waitFor();
    await button("Ver datos aplazados · 1").click();
    assert.equal(await button("Revisar 1 dato pendiente").count(), 0);
    await button("Revisar ahora").click();
    await page.reload();
    await page.getByText("1 dato pendiente", { exact: true }).waitFor();
    await button("Sí, es correcto").click();
    await page.getByText("No quedan datos por revisar").waitFor();
    assert.deepEqual(writes, ["PATCH /api/claims/" + simple.id]);
    assert.equal(
      (await db.all("SELECT certainty FROM claims WHERE id=?", [simple.id]))[0]
        .certainty,
      "confirmed",
    );
    console.log("Duda, aplazamiento y confirmación directa sin IA OK");
    const link = randomUUID(),
      person = randomUUID(),
      linked = randomUUID(),
      before = "Ana es tía de Eva Pérez.",
      after = "Ana es hermana de Eva Pérez.";
    await db.all("INSERT INTO people(id,name,family_id) VALUES(?,'Ana',?)", [
      person,
      f,
    ]);
    await db.all("INSERT INTO claims VALUES (?,?,?,?,?,?,'approximate')", [
      linked,
      id,
      person,
      s,
      q,
      before,
    ]);
    await db.all("INSERT INTO relationships VALUES(?,?,?,?,?,?)", [
      link,
      f,
      person,
      p,
      "tía",
      linked,
    ]);
    await db.all(
      "INSERT INTO account_preferences(user_id,ai_consent) VALUES(?,'v1') ON CONFLICT(user_id) DO UPDATE SET ai_consent='v1'",
      [user.id],
    );
    await page.route("**/api/review/transcribe", (route) =>
      route.fulfill({ json: { text: "Es su hermana" } }),
    );
    await page.route("**/api/claims/" + linked + "/review", (route) =>
      route.fulfill({
        json: {
          action: "correct",
          statement: after,
          originalStatement: before,
          relationshipId: link,
          relationshipType: "hermana",
          message: "Revisa el parentesco.",
        },
      }),
    );
    await go("/review");
    await button("Sí, es correcto").click();
    await button("Confirmar solo el dato").waitFor();
    await button("Volver a las opciones").click();
    await button("Corregir").click();
    await button("Grabar respuesta").click();
    await button("Terminar grabación").click();
    await page.waitForFunction(
      () => document.querySelector("textarea")?.value === "Es su hermana",
    );
    await page.getByLabel("Tu respuesta").fill(after);
    await button("Enviar respuesta").click();
    await page.getByText("Antes · Ana · tía de Eva Pérez").waitFor();
    await page.getByText("Después · Ana · hermana de Eva Pérez").waitFor();
    const apply = button("Confirmar dato y cambiar parentesco");
    await apply.scrollIntoViewIfNeeded();
    await shot("change312");
    const relationship = async () =>
      (await db.all("SELECT type FROM relationships WHERE id=?", [link]))[0]
        .type;
    assert.equal(await relationship(), "tía");
    await button("Seguir aclarando").click();
    assert.equal(await relationship(), "tía");
    await page.getByLabel("Tu respuesta").fill(after);
    await button("Enviar respuesta").click();
    await apply.click();
    await page.getByText("No quedan datos por revisar").waitFor();
    assert.equal(await relationship(), "hermana");
    await db.all(
      "UPDATE account_preferences SET ai_consent='off' WHERE user_id=?",
      [user.id],
    );
    console.log(
      "Voz simulada, escritura y revisión del cambio de parentesco OK",
    );
    if (remaining < 70 && resetAt > Date.now())
      await page.waitForTimeout(resetAt - Date.now() + 250);
  }
  if (process.env.CHECK_DEFERRALS) {
    const peer = await createAccount(db, "segunda", pass);
    await db.all("UPDATE app_family_members SET family_id=? WHERE user_id=?", [
      f,
      peer.id,
    ]);
    const switchUser = async (account: typeof user) => {
      await go("/settings");
      await button("Cerrar sesión").click();
      await button("Iniciar sesión").waitFor();
      await page
        .getByPlaceholder("Correo o nombre de usuario")
        .fill(account.username);
      await page.getByPlaceholder("Contraseña").fill(pass);
      await button("Iniciar sesión").click();
      await page.waitForFunction(
        (id) =>
          JSON.parse(
            localStorage.getItem("raices-account-session-v1") || "null",
          )?.user.id === id &&
          !!localStorage.getItem("raices-library-" + id + "-v1"),
        account.id,
      );
      await go("/memories");
    };
    const newIds = [randomUUID(), randomUUID()];
    for (const [i, statement] of [
      "Eva nació en Andalucía.",
      "Eva recuerda su ciudad natal.",
    ].entries())
      await db.all("INSERT INTO claims VALUES (?,?,?,?,?,?,'approximate')", [
        newIds[i],
        id,
        p,
        s,
        q,
        statement,
      ]);
    await go("/memories");
    await button("Bandeja de revisión · 2").click();
    await button("Revisar datos de audio · 2").click();
    await button("Revisar más tarde").click();
    await page.getByText("1 dato pendiente", { exact: true }).waitFor();
    await button("Volver").click();
    await button("Aplazados · 1").waitFor();
    await shot("counts314");
    await button("Revisar datos de audio · 1").click();
    await button("Revisar más tarde").click();
    await page.getByText("Fin de esta revisión").waitFor();
    await switchUser(peer);
    await button("Bandeja de revisión · 2").waitFor();
    assert.equal(await button("Ver 2 datos aplazados").count(), 0);
    await switchUser(user);
    await button("Bandeja de revisión").click();
    await button("Aplazados · 2").click();
    await button("Ver datos aplazados · 2").click();
    await button("Recuperar todos").waitFor();
    await shot("later314");
    await button("Recuperar todos").click();
    await page.getByText("2 datos pendientes", { exact: true }).waitFor();
    await page.reload();
    await page.getByText("2 datos pendientes", { exact: true }).waitFor();
    assert.equal(
      (
        await db.all(
          "SELECT id FROM claims WHERE conversation_id=? AND certainty='approximate'",
          [id],
        )
      ).length,
      2,
    );
    for (const claim of newIds)
      await db.all("DELETE FROM claims WHERE id=?", [claim]);
    console.log(
      "Recuentos, dos cuentas de la misma familia, recarga y recuperación conjunta OK",
    );
    if (remaining < 70 && resetAt > Date.now())
      await page.waitForTimeout(resetAt - Date.now() + 250);
  }
  if (process.env.CHECK_TESTIMONY) {
    const text = (label: string) =>
      page.getByText(label, { exact: true }).filter({ visible: true }).first();
    const before = writes.length;
    const sid = randomUUID(),
      cid = randomUUID(),
      initial = "El tren salió de día.",
      correction = "El tren salió de noche.";
    await db.all("INSERT INTO segments VALUES (?,?,2,4,?,'Voz')", [
      sid,
      id,
      initial,
    ]);
    await db.all("INSERT INTO claims VALUES (?,?,?,?,?,?,'pending')", [
      cid,
      id,
      p,
      sid,
      initial,
      "El viaje fue diurno.",
    ]);
    await db.all("UPDATE segments SET text=? WHERE id=?", [correction, sid]);
    await db.all(
      "UPDATE claims SET quote=?, statement='El viaje fue nocturno.' WHERE id=?",
      [correction, cid],
    );
    await go("/review");
    await text("Interpretación corregida").waitFor();
    await text("“" + initial + "”").waitFor();
    await text("“" + correction + "”").waitFor();
    await button("Escuchar en 00:02").click();
    await button("Pausar audio").click();
    await page.getByText(/^00:0[23] *\//).waitFor();
    await button("Escuchar audio").waitFor();
    await shot("audio313");
    await button("Ver fragmento original").click();
    await text("Fragmento original · 00:02").waitFor();
    await text(initial).waitFor();
    await button("Volver").click();
    await button("Sí, es correcto").waitFor();
    await db.all("UPDATE conversations SET keep_audio=0 WHERE id=?", [id]);
    await page.reload();
    await text(
      "Audio no disponible. Puedes consultar la transcripción.",
    ).waitFor();
    assert.equal(await button("Escuchar en 00:02").count(), 0);
    await button("Ver fragmento original").waitFor();
    await db.all("UPDATE conversations SET keep_audio=1 WHERE id=?", [id]);
    const unsupported = "Una conclusión sin respaldo.";
    await db.all("INSERT INTO claims VALUES(?,?,?,?,?,?,'confirmed')", [
      randomUUID(),
      id,
      p,
      sid,
      unsupported,
      unsupported,
    ]);
    await go("/memory/" + id);
    await button("Datos").click();
    await text("Confirmado por la familia").waitFor();
    await text("No se ha podido localizar la cita en la fuente.").waitFor();
    assert.equal(
      await page.getByText("“" + unsupported + "”", { exact: true }).count(),
      0,
    );
    fs.mkdirSync(join(process.env.DATA_DIR, "documents"), { recursive: true });
    fs.writeFileSync(
      join(process.env.DATA_DIR, "documents", "a"),
      q + " " + literal,
    );
    await go("/document/" + d + "?citation=" + docClaim);
    await text("Cita del archivo").waitFor();
    await text("“" + literal + "”").waitFor();
    await shot("doc313");
    const routePattern = "https://origins.test/api/document-file/**";
    await page.context().route(routePattern, async (route) => {
      const target = new URL(route.request().url());
      await route.fulfill({
        response: await route.fetch({
          url:
            "http://127.0.0.1:39771" + target.pathname.slice(4) + target.search,
        }),
      });
    });
    const opened = page.context().waitForEvent("page");
    await page
      .getByRole("button", { name: "Abrir original privado", exact: true })
      .last()
      .click();
    const original = await opened;
    await original
      .getByText(q + " " + literal, { exact: true })
      .waitFor({ timeout: 5000 });
    await original.close();
    await page.context().unroute(routePattern);
    await go("/document/" + d + "?citation=" + randomUUID());
    await text(
      "No se encuentra la cita vinculada. Puedes consultar el documento original.",
    ).waitFor();
    assert.equal(writes.length, before);
    console.log(
      "Audio desde la revisión, versiones, pausa, sin audio, cita ausente y original documental sin escrituras OK",
    );
    if (remaining < 70 && resetAt > Date.now())
      await page.waitForTimeout(resetAt - Date.now() + 250);
  }
  // Reserve enough requests for the recording and session recovery scenarios.
  if (remaining < 70 && resetAt > Date.now())
    await page.waitForTimeout(resetAt - Date.now() + 250);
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
  await button("Texto").click();
  assert.equal(await noteText(nameNote).count(), 0);
  await button("Personas").click();
  await removeEva();
  await page.reload();
  await button("Personas").click();
  await button("Participantes (0) · Elegir").waitFor();
  await go("/memory/" + id);
  await button("Personas").click();
  await addEva();
  await page.reload();
  await button("Personas").click();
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
  if (process.env.CHECK_ACCESSIBILITY) {
    await page.setViewportSize({ width: 390, height: 844 });
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    for (const [i, key] of ids.entries()) {
      await db.all(
        "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type,duration) VALUES(?,?,'Verano',?,'ready','qa','audio/mpeg',?)",
        [key, f, new Date(2030, 6, 12 - i, 12).toISOString(), [61, 3600, 0][i]],
      );
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await go("/memories");
    const search = page.getByLabel("Buscar recuerdos");
    await search.fill("Verano");
    const cards = page.getByRole("button", { name: /^Abrir Verano\./ });
    await cards.nth(2).waitFor();
    const session = await page.context().newCDPSession(page);
    const { nodes } = await session.send("Accessibility.getFullAXTree");
    const names = nodes
      .filter((n: any) => !n.ignored && n.role.value === "button")
      .map((n: any) => n.name?.value);
    assert.ok(names.includes("Ajustes"));
    assert.ok(names.includes("Actualizar actividad"));
    assert.ok(
      names.every(
        (name: string) => name?.trim() && !/[\uE000-\uF8FF]/.test(name),
      ),
    );
    const labels = names.filter((name: string) =>
      name.startsWith("Abrir Verano."),
    );
    assert.equal(labels.length, 3);
    for (const [i, duration] of [
      "1 minuto, 1 segundo",
      "1 hora",
      "Duración desconocida",
    ].entries()) {
      assert.ok(
        labels[i].startsWith(
          "Abrir Verano. Listo. " + (12 - i) + " de julio de 2030",
        ),
      );
      assert.ok(labels[i].includes(duration));
      assert.ok(names.includes("Añadir a favoritos · " + labels[i].slice(6)));
    }
    await session.detach();
    const focused = () =>
      page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
    for (let i = 0; i < 35 && (await focused()) !== labels[0]; i++)
      await page.keyboard.press("Tab");
    assert.equal(await focused(), labels[0]);
    assert.deepEqual(
      await cards
        .first()
        .evaluate((el: HTMLElement) => [
          el.matches(":focus-visible"),
          getComputedStyle(el).outlineWidth,
          getComputedStyle(el).transitionDuration,
        ]),
      [true, "3px", "0s"],
    );
    await shot("keyboard324");
    await page.keyboard.press("Tab");
    assert.equal(await focused(), "Añadir a favoritos · " + labels[0].slice(6));
    await page.keyboard.press("Shift+Tab");
    assert.equal(await focused(), labels[0]);
    await page.keyboard.press("Enter");
    await page.waitForURL("**/memory/" + ids[0]);
    await button("Volver").waitFor();
    await page.route(
      "**/library/sync",
      (route) =>
        route.fulfill({ status: 503, json: { error: "Sin conexión" } }),
      { times: 1 },
    );
    await go("/family");
    const alert = page.getByRole("button", { name: /Cerrar aviso/ });
    await alert.waitFor();
    const announcement = page
      .getByRole("alert")
      .filter({ hasText: "HTTP 503" });
    await announcement.waitFor({ state: "attached" });
    await alert.press("Space");
    await alert.waitFor({ state: "detached" });
    await announcement.waitFor({ state: "detached" });
    for (const key of ids)
      await db.all("DELETE FROM conversations WHERE id=?", [key]);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await go("/");
    await button("Participantes (0) · Elegir").waitFor();
    console.log("Accesibilidad OK");
  }
  if (process.env.CHECK_TABS) {
    if (remaining < 85 && resetAt > Date.now())
      await page.waitForTimeout(resetAt - Date.now() + 250);
    await go("/");
    const tabs = page.getByRole("tab");
    const labels = ["Grabar", "Recuerdos", "Familia", "Archivo IA"];
    const resize = async (width: number, height: number) => {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(350);
    };
    const measure = async () => {
      await tabs.first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      return tabs.evaluateAll((elements: HTMLElement[]) =>
        elements.map((node) => {
          const el = node.lastElementChild as HTMLElement;
          const rect = el.getBoundingClientRect();
          const bar = node
            .closest('[role="tablist"]')!
            .parentElement!.getBoundingClientRect();
          const style = getComputedStyle(el);
          const context = document.createElement("canvas").getContext("2d")!;
          context.font = style.fontSize + " " + style.fontFamily;
          const tab = node.getBoundingClientRect();
          return {
            inside:
              rect.left >= tab.left - 1 &&
              rect.right <= tab.right + 1 &&
              rect.bottom <= bar.bottom + 1 &&
              rect.top >= bar.top - 1,
            name: el.textContent,
            h: rect.height,
            w: rect.width,
            bar: bar.height,
            line: parseFloat(style.lineHeight),
            size: parseFloat(style.fontSize),
            required: context.measureText(el.textContent!).width,
            alternatives: ["Archivo IA", "Explorar", "Preguntar"].map((label) =>
              Math.ceil(context.measureText(label).width),
            ),
          };
        }),
      );
    };
    const change = async (name: string, simple = false) => {
      await button("Ajustes").click();
      await button("Accesibilidad").click();
      await page.getByRole("radio", { name, exact: true }).click();
      await page
        .getByRole("radio", { name, checked: true, exact: true })
        .waitFor();
      if (simple)
        await page.getByRole("switch", { name: "Letra sencilla" }).click();
      await button("Volver").click();
      await button("Accesibilidad").waitFor();
      await button("Volver").click();
      await button("Grabar conversación").waitFor();
    };
    const inspect = async (tag: string) => {
      const rows = await measure();
      const active = await page
        .getByRole("tab", { selected: true })
        .boundingBox();
      const marker = await page.getByTestId("tab-selection").boundingBox();
      assert.ok(
        active &&
          marker &&
          Math.abs(active.x + active.width / 2 - marker.x - marker.width / 2) <
            1,
        tag + " · posición del indicador",
      );
      assert.deepEqual(
        rows.map((row) => row.name),
        labels,
      );
      for (const row of rows) {
        assert.ok(
          row.h <= row.line + 1 && row.w + 0.5 >= row.required && row.inside,
          tag + " · " + JSON.stringify(row),
        );
      }
      console.log(tag, rows[0].bar, rows[0].size, rows[0].alternatives);
      return rows[0].bar;
    };
    const start = await page.evaluate(() => performance.timeOrigin);
    for (const [w, h] of [
      [320, 640],
      [768, 1024],
    ]) {
      await resize(w, h);
      const normal = await inspect("Normal " + w);
      await change("Grande");
      const large = await inspect("Grande " + w);
      await change("Muy grande", true);
      const max = await inspect("Muy grande " + w);
      assert.ok(normal < large && large < max);
      await shot("tabs" + w);
      if (w === 320) {
        for (const [x, y] of [
          [360, 800],
          [375, 812],
          [390, 844],
          [430, 932],
          [640, 320],
          [768, 1024],
          [1024, 768],
          [320, 640],
        ]) {
          await resize(x, y);
          await inspect("Rotación y tamaño " + x);
        }
        await tabs.nth(3).click();
        await button("Explorar").click();
        await page
          .getByPlaceholder("Nombre, alias, lugar o parentesco…")
          .waitFor();
        await inspect("Archivo IA");
        await shot("archive323");
        await button("Preguntar").click();
        await page.getByPlaceholder("Escribe tu pregunta…").waitFor();
        await button("Aportar").click();
        await button("Carta").waitFor();
        for (const i of [1, 2, 0]) {
          await tabs.nth(i).click();
          await inspect(labels[i]);
        }
        await button("Grabar conversación").waitFor();
      }
      await change("Grande", true);
      assert.equal(await inspect("Vuelta a grande " + w), large);
      await change("Normal");
      assert.equal(await inspect("Vuelta a normal " + w), normal);
      await shot("normal" + w);
    }
    assert.equal(await page.evaluate(() => performance.timeOrigin), start);
    await resize(390, 844);
    console.log(
      "Cuatro pestañas, escala reversible sin recargar y tres modos de Archivo IA OK",
    );
  }
  if (process.env.CHECK_SCAN) {
    await db.all(
      "INSERT INTO account_preferences(user_id,ai_consent) VALUES(?,'v1') ON CONFLICT(user_id) DO UPDATE SET ai_consent='v1'",
      [user.id],
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await go("/relic");
    const photo = execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "testsrc=size=320x200",
      "-frames:v",
      "1",
      "-c:v",
      "mjpeg",
      "-f",
      "image2pipe",
      "pipe:1",
    ]);
    const image = page.getByLabel("Imagen de la página").first();
    const pick = async (camera: boolean) => {
      const choice = page.waitForEvent("filechooser");
      await button(camera ? "Hacer foto" : "Elegir imagen").click();
      const chooser = await choice;
      assert.equal(
        await chooser.element().getAttribute("capture"),
        camera ? "environment" : null,
      );
      await chooser.setFiles({
        name: "Original.jpg",
        mimeType: "image/jpeg",
        buffer: photo,
      });
      await image.waitFor();
    };
    const point = async (x: number, y: number) => {
      await image.scrollIntoViewIfNeeded();
      const box = await image.boundingBox();
      await image.click({
        position: { x: box!.width * x, y: box!.height * y },
      });
    };
    const docs = () =>
      db.all(
        "SELECT id,storage_path,mime_type FROM documents WHERE family_id=? AND title IN ('Original','Escaneo')",
        [f],
      );
    await button("Cámara y escáner").click();
    await pick(true);
    await button("Girar 90°").click();
    await button("Restaurar original").waitFor();
    const rotated = await image.boundingBox();
    assert.ok(rotated!.height > rotated!.width);
    await button("Restaurar original").click();
    await button("Restaurar original").waitFor({ state: "hidden" });
    await button("Recortar").click();
    await point(0.12, 0.12);
    await point(0.89, 0.84);
    await shot("crop321");
    await button("Aplicar ajuste").click();
    await button("Restaurar original").waitFor();
    await button("Cancelar escaneo").click();
    await button("Elegir archivo").waitFor();
    assert.equal((await docs()).length, 0);
    await button("Cámara y escáner").click();
    await pick(false);
    await button("Perspectiva").click();
    for (const [x, y] of [
      [0.13, 0.09],
      [0.86, 0.14],
      [0.94, 0.88],
      [0.04, 0.93],
    ])
      await point(x, y);
    await shot("frame321");
    await button("Aplicar ajuste").click();
    await button("Restaurar original").waitFor();
    await pick(true);
    await button("Mover antes").click();
    await button("Mover después").waitFor();
    await shot("pages321");
    await button("Añadir originales · No").click();
    await button("Preparar PDF · 2 páginas").click();
    await button("Guardar listos (3)").click();
    await page.getByText("2 de 3 guardados").waitFor();
    await button("Original.jpg · Repetido").waitFor();
    const rows = await docs();
    assert.equal(rows.length, 2);
    const { readDocumentFile } =
      await import("../apps/server/src/documents.ts");
    const original = rows.find((r) => r.mime_type === "image/jpeg")!;
    assert.deepEqual(await readDocumentFile(original.storage_path), photo);
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await PDFDocument.load(
      await readDocumentFile(
        rows.find((r) => r.mime_type === "application/pdf")!.storage_path,
      ),
    );
    assert.equal(pdf.getPageCount(), 2);
    const [first, second] = pdf.getPages();
    assert.ok(Math.abs(first.getWidth() / first.getHeight() - 1.6) < 0.01);
    assert.ok(Math.abs(second.getWidth() / second.getHeight() - 1.6) > 0.01);
    await go("/document/" + original.id);
    const settings = button("Etiquetar personas y revisar permisos");
    await settings.click();
    await button("Vincular a Eva Pérez").click();
    await button("Guardar permisos y etiquetas").click();
    await page
      .getByText("Personas en la foto · Eva Pérez", { exact: true })
      .waitFor();
    await settings.click();
    await button("Quitar de Eva Pérez").click();
    await button("Vincular a Rosa").click();
    await button("Guardar permisos y etiquetas").click();
    await page
      .getByText("Personas en la foto · Rosa", { exact: true })
      .waitFor();
    await page.reload();
    await page
      .getByText("Personas en la foto · Rosa", { exact: true })
      .scrollIntoViewIfNeeded();
    await shot("tags321");
    const [media] = await db.all(
      "SELECT subjects,policy FROM media_permissions WHERE document_id=?",
      [original.id],
    );
    assert.deepEqual(JSON.parse(media.subjects), [relative]);
    assert.equal(media.policy, "archive");
    for (const row of rows)
      await db.all("DELETE FROM documents WHERE id=?", [row.id]);
    await db.all(
      "UPDATE account_preferences SET ai_consent='off' WHERE user_id=?",
      [user.id],
    );
    await go("/");
    console.log(
      "Escáner · cancelación, original, giro, recorte, perspectiva, PDF, orden y etiquetas privadas OK",
    );
  }
  if (process.env.CHECK_THEME) {
    const { paletteFor } =
      await import("../apps/mobile/src/components/theme.ts");
    const text = (label: string) =>
      page.getByText(label, { exact: true }).filter({ visible: true }).first();
    const rgb = (hex: string) =>
      "rgb(" +
      hex
        .slice(1)
        .match(/../g)!
        .map((x) => parseInt(x, 16))
        .join(", ") +
      ")";
    const paint = async (label: string) => {
      const el = text(label);
      await el.waitFor();
      return el.evaluate((node: HTMLElement) => {
        const { color, fontFamily } = getComputedStyle(node);
        let parent: HTMLElement | null = node;
        while (
          parent &&
          getComputedStyle(parent).backgroundColor === "rgba(0, 0, 0, 0)"
        )
          parent = parent.parentElement;
        return {
          color,
          fontFamily,
          background: parent ? getComputedStyle(parent).backgroundColor : "",
        };
      });
    };
    const previous = await page.evaluate(() =>
      localStorage.getItem("origins-device-v1"),
    );
    const quote = "“¿Cómo era la casa de tu madre en Jaén?”";
    await page.setViewportSize({ width: 390, height: 844 });
    for (const dark of [false, true])
      for (const contrast of [false, true]) {
        const prefs = {
          theme: dark ? "dark" : "light",
          contrast,
          simpleFont: contrast,
          reduceMotion: true,
        };
        const pal = paletteFor(dark, contrast);
        await page.evaluate(
          (value) =>
            localStorage.setItem("origins-device-v1", JSON.stringify(value)),
          prefs,
        );
        await go("/conversation-mode");
        const heading = await paint("Modo Entrevistar");
        assert.equal(heading.color, rgb(pal.ink));
        assert.ok(
          heading.fontFamily.includes(contrast ? "JakartaSemi" : "Newsreader"),
        );
        const sample = await paint(quote);
        assert.equal(sample.background, rgb(pal.soft));
        assert.ok(
          sample.fontFamily.includes(
            contrast ? "JakartaSemi" : "NewsreaderItalic",
          ),
        );
        const hint = await paint("RECOMENDADO PARA SOBREMESAS ESPONTÁNEAS");
        assert.equal(hint.color, rgb(pal.warning));
        assert.equal(
          (
            await paint(
              "Deja que la conversación fluya o permite que Origins sugiera preguntas con voz suave.",
            )
          ).color,
          rgb(pal.muted),
        );
        await text(quote).scrollIntoViewIfNeeded();
        await shot("mode322-" + prefs.theme + (contrast ? "-high" : ""));
      }
    await go("/archive");
    const darkPalette = paletteFor(true, true);
    const selected = await paint("Preguntar");
    assert.equal(selected.background, rgb(darkPalette.primary));
    assert.equal(selected.color, rgb(darkPalette.card));
    await button("Explorar").click();
    assert.equal((await paint("Preguntar")).background, rgb(darkPalette.soft));
    assert.equal(
      (await paint("Explorar")).background,
      rgb(darkPalette.primary),
    );
    await text("0 personas · 1 relación").waitFor();
    await shot("selection322");
    await go("/document/" + d);
    await button("Eliminar documento").click();
    const danger = await paint("Confirmar eliminación");
    assert.equal(danger.background, rgb(darkPalette.dangerFill));
    assert.equal(danger.color, rgb(darkPalette.onAccent));
    await button("Confirmar eliminación").scrollIntoViewIfNeeded();
    await shot("danger322");
    assert.equal(
      (await db.all("SELECT id FROM documents WHERE id=?", [d])).length,
      1,
    );
    await page.evaluate(
      (value) =>
        value === null
          ? localStorage.removeItem("origins-device-v1")
          : localStorage.setItem("origins-device-v1", value),
      previous,
    );
    console.log(
      "Paleta · cuatro combinaciones, texto secundario, aviso, cursiva, selección y eliminación sin confirmar OK",
    );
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
    const star = page.getByRole("button", {
      name: /^Quitar de favoritos · Recuerdo familiar\./,
    });
    await page
      .getByRole("button", {
        name: /^Añadir a favoritos · Recuerdo familiar\./,
      })
      .click();
    await star.waitFor();
    await page.reload();
    await star.waitFor();
    await page.getByLabel("Buscar recuerdos").fill("jaen");
    await button("Ordenar y filtrar").click();
    await button("Orden").click();
    await button("Fecha histórica").click();
    await button("Década").click();
    await button("Personas").click();
    await button("Eva Pérez").click();
    await button("Contenido").click();
    await button("Favoritos").click();
    await button("Con destacados").click();
    await button("Con destacados").scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await shot("options37");
    await button("Cerrar opciones").click();
    await noteText("Historia · Hacia 1952").waitFor();
    await noteText("Década de 1950").waitFor();
    await noteText("1 resultado").waitFor();
    await noteText("«" + q + "»").waitFor();
    await page
      .getByRole("button", { name: /^\d+ destacados? · / })
      .first()
      .click();
    await page.waitForTimeout(350);
    await shot("matches37");
    await button("Ordenar y filtrar").click();
    await button("Copias pendientes · 2").click();
    await button("Quitar filtro").waitFor();
    await button("Completados · 2").click();
    await star.waitFor();
    await button("Orden").click();
    await button("Persona").click();
    await button("Cerrar opciones").click();
    await noteText("Eva Pérez").first().waitFor();
    await star.click();
    await button("Quitar filtro").click();
    assert.equal(
      await page.getByLabel("Buscar recuerdos").inputValue(),
      "jaen",
    );
    await page
      .getByRole("button", {
        name: /^Añadir a favoritos · Recuerdo familiar\./,
      })
      .waitFor();
    await page.setViewportSize({ width: 320, height: 640 });
    await button("Ordenar y filtrar").click();
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    console.log(
      "Favoritos, recarga, fechas, agrupaciones, participantes, destacados y búsqueda OK",
    );
  }
  if (process.env.CHECK_BATCH) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => localStorage.removeItem("origins-device-v1"));
    const restricted = randomUUID();
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Jaén en otoño',?,'ready',?,'audio/mpeg')",
      [restricted, f, new Date().toISOString(), f + "/private"],
    );
    await db.all(
      "INSERT INTO media_permissions(id,conversation_id,manager,policy) VALUES(?,?,?,'exclude')",
      ["audio:" + restricted, restricted, user.id],
    );
    fs.mkdirSync(join(process.env.DATA_DIR, "audio", f), { recursive: true });
    const audio = fs.readFileSync(join(process.env.DATA_DIR, "audio", "qa"));
    fs.writeFileSync(join(process.env.DATA_DIR, "audio", f, "qa"), audio);
    await db.all("UPDATE conversations SET audio_path=? WHERE id=?", [
      f + "/qa",
      id,
    ]);
    await go("/memories");
    await page
      .getByRole("button", { name: /^Añadir a favoritos · Jaén en otoño\./ })
      .waitFor();
    const search = page.getByLabel("Buscar recuerdos");
    await button("Ordenar y filtrar").click();
    await button("Audios").click();
    await button("Cerrar opciones").click();
    await search.fill("jaen");
    await noteText("3 resultados").waitFor();
    const select = async () => {
      await button("Seleccionar").click();
      assert(await button("Revisar (0)").isDisabled());
      await button("Seleccionar todos (3)").click();
      await button("Revisar (3)").waitFor();
    };
    await select();
    await page.getByRole("checkbox", { name: /en otoño/ }).click();
    await button("Revisar (2)").waitFor();
    await button("Cancelar").click();
    assert.equal(await search.inputValue(), "jaen");
    await page
      .getByRole("button", { name: /^Añadir a favoritos · Jaén en otoño\./ })
      .waitFor();
    await select();
    await page.waitForTimeout(300);
    await shot("selection38");
    await button("Revisar (3)").click();
    await shot("actions38");
    await button("Añadir a favoritos").click();
    await noteText("3 de 3 sin incidencias").waitFor();
    await button("Volver a recuerdos").click();
    await page.reload();
    await page
      .getByRole("button", { name: /^Quitar de favoritos · Jaén en otoño\./ })
      .waitFor();
    await button("Ordenar y filtrar").click();
    await button("Audios").click();
    await button("Cerrar opciones").click();
    await search.fill("jaen");
    await select();
    await button("Revisar (3)").click();
    await page.evaluate(() => {
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("origins-favorites-v1/")) {
          Storage.prototype.setItem = save;
          throw new DOMException("Sin espacio", "QuotaExceededError");
        }
        return save.call(this, key, value);
      };
    });
    await button("Quitar de favoritos").click();
    await noteText("0 de 3 sin incidencias").waitFor();
    await button("Revisar pendientes").click();
    await button("Quitar de favoritos").click();
    await noteText("3 de 3 sin incidencias").waitFor();
    await button("Volver a recuerdos").click();
    await page
      .getByRole("button", { name: /^Añadir a favoritos · Jaén en otoño\./ })
      .waitFor();
    await select();
    await button("Revisar (3)").click();
    await button("Preparar copia").click();
    const password = randomUUID();
    const prepare = async () => {
      await page.getByLabel("Contraseña para la copia").fill(password);
      assert(await button("Preparar ZIP cifrado").isDisabled());
      await page.getByLabel("Repetir contraseña").fill(password);
      await button("Preparar ZIP cifrado").click();
    };
    const downloads: string[] = [];
    page.on("download", (d) => downloads.push(d.suggestedFilename()));
    const hold = Promise.withResolvers<void>();
    await page.route(
      "**/api/export/complete",
      async (route) => {
        await hold.promise;
        await route.fallback();
      },
      { times: 1 },
    );
    await prepare();
    await button("Cancelar copia").click();
    hold.resolve();
    await noteText("Copia cancelada. Se mantiene la selección.").waitFor();
    assert.equal(downloads.length, 0);
    const next = page.waitForEvent("download");
    await prepare();
    const download = await next;
    await noteText("2 de 3 sin incidencias").waitFor();
    await page
      .getByText(/Excluido de las copias|Sin permiso de copia/)
      .first()
      .waitFor();
    await shot("result38");
    const { loadZip } =
      await import("../apps/mobile/src/lib/encrypted-export.ts");
    const { ZipReader, Uint8ArrayReader, Uint8ArrayWriter } = await loadZip();
    const { unzipSync } = await import("fflate");
    const reader = new ZipReader(
      new Uint8ArrayReader(fs.readFileSync(await download.path())),
      { useWebWorkers: false },
    );
    const [entry] = await reader.getEntries();
    assert(!entry.directory && entry.encrypted);
    const files = unzipSync(
      await entry.getData(new Uint8ArrayWriter(), {
        password,
        checkSignature: true,
      }),
    );
    await reader.close();
    assert(!files["cuenta.json"]);
    const decode = (path: string) =>
      JSON.parse(new TextDecoder().decode(files[path]));
    const data = decode("recuerdos.json");
    assert.deepEqual(Object.keys(data).sort(), ["conversations", "exportedAt"]);
    assert.deepEqual(data.conversations.map((c) => c.title).sort(), [
      "Las tardes en Jaén",
      "Recuerdo familiar",
    ]);
    assert(!JSON.stringify(data).includes(nameNote));
    const manifest = decode("inventario.json");
    assert.equal(manifest.files.length, 2);
    assert.deepEqual(
      Buffer.from(files[manifest.files.find((file) => file.id === id).path]),
      audio,
    );
    assert.equal(
      files[
        manifest.files.find((file) => file.path.startsWith("pendientes/")).path
      ].length,
      saved[0],
    );
    assert.equal(downloads.length, 1);
    await button("Revisar pendientes").click();
    await noteText("1 seleccionado").waitFor();
    await noteText("Jaén en otoño").waitFor();
    await button("Cancelar").click();
    await page.setViewportSize({ width: 320, height: 640 });
    await select();
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await button("Cancelar").click();
    await page.goto(firstSaved);
    await noteText(nameNote).waitFor();
    await button("Escuchar audio").click();
    await button("Pausar audio").click();
    console.log(
      "Selección, cancelación, favoritos, ZIP cifrado parcial y originales intactos OK",
    );
  }
  if (process.env.CHECK_SAVED) {
    await page.goto(firstSaved);
    await local.waitFor();
    await button("Comparar antes y después").click();
    await page
      .getByText(/^Historias · \d+ → \d+$/)
      .first()
      .waitFor();
    await button("Ocultar comparación").click();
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
    await page
      .getByText(/^No se guardaron las cifras anteriores/)
      .first()
      .waitFor();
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
  if (process.env.CHECK_IMPORT) {
    await db.all(
      "INSERT INTO account_preferences(user_id,ai_consent) VALUES(?,'v1') ON CONFLICT(user_id) DO UPDATE SET ai_consent='v1'",
      [user.id],
    );
    const chooseFiles = async (...names: string[]) => {
      const chooser = page.waitForEvent("filechooser");
      await button("Elegir archivo").click();
      await (
        await chooser
      ).setFiles(
        names.map((name) => ({
          name,
          mimeType: "text/plain",
          buffer: Buffer.from("Recuerdo familiar de " + name),
        })),
      );
    };
    const documents = () =>
      db.all("SELECT id,title FROM documents WHERE family_id=?", [f]);
    const before = (await documents()).length;
    await go("/relic");
    await chooseFiles("carta-abril.txt");
    await page
      .getByText("Recuerdo familiar de carta-abril.txt", { exact: true })
      .waitFor();
    await button("Usar categoría sugerida · Carta").click();
    await page.getByLabel("Fecha aproximada").fill("Primavera de 1960");
    await page
      .getByText("Recuerdo familiar de carta-abril.txt", { exact: true })
      .scrollIntoViewIfNeeded();
    await shot("preview320");
    assert.equal((await documents()).length, before);
    await button("Guardar y analizar").click();
    await page.getByText("Fecha aproximada · Primavera de 1960").waitFor();
    const original = (await documents()).find(
      (d) => d.title === "carta-abril",
    )!.id;
    assert.ok(page.url().includes(original));
    await go("/relic?kind=Carta");
    await chooseFiles("carta-abril.txt", "segunda.txt", "tercera.txt");
    let sends = 0;
    await page.route("**/api/documents", (route) => {
      if (route.request().method() === "POST" && ++sends === 2)
        return route.abort();
      return route.fallback();
    });
    await button("Guardar listos (3)").click();
    await button("tercera.txt · Guardado").waitFor();
    await button("Abrir documento existente").scrollIntoViewIfNeeded();
    await shot("duplicate320");
    await button("segunda.txt · Error").click();
    await button("Reintentar este archivo").click();
    await page.getByText("2 de 3 guardados").waitFor();
    await button("carta-abril.txt · Repetido").click();
    await shot("batch320");
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    assert.equal(sends, 4);
    assert.equal((await documents()).length, before + 3);
    await button("Abrir documento existente").click();
    await page.getByText("Fecha aproximada · Primavera de 1960").waitFor();
    assert.ok(page.url().includes(original));
    console.log(
      "Importación individual, fecha, lote, duplicado y reintento OK",
    );
  }
  assert.deepEqual(limited, [], "Respuestas 429 en los recorridos móviles");
  console.log("Apariencia, accesibilidad y preferencias tras recarga OK");
} catch (e) {
  if (limited.length) console.error("Respuestas 429", limited);
  console.error(
    e.message.slice(0, 350),
    ...(process.env.CHECK_SCAN
      ? [(await page.locator("body").innerText()).slice(-430)]
      : []),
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

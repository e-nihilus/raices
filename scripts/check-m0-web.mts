import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import express from "express";
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
const requireTool = createRequire(
  resolve(process.env.M0_TOOLS || ".", "package.json"),
);
const { chromium } = requireTool("playwright-core");
const [legacyRoot, currentRoot] = process.argv.slice(2);
if (!legacyRoot || !currentRoot)
  throw Error(
    "Indica las dos exportaciones locales de prueba, Raíces y Origins.",
  );
if (
  ["DATABASE_URL", "SUPABASE_URL", "OPENAI_API_KEY", "ELEVENLABS_API_KEY"].some(
    (key) => process.env[key],
  )
)
  throw Error("Solo entornos aislados");
process.env.DATA_DIR = fs.mkdtempSync(join(tmpdir(), "origins-m0-"));
const { createDatabase } = await import("../apps/server/src/db.ts");
const { createApp } = await import("../apps/server/src/app.ts");
const { createAccount } = await import("../apps/server/src/auth.ts");
const web = "http://127.0.0.1:39772";
process.env.ALLOWED_ORIGINS = web;
const db = createDatabase(":memory:");
let api = createApp(db).listen(39771, "127.0.0.1");
let old = true;
const legacy = express.static(legacyRoot);
const current = express.static(currentRoot);
const site = express()
  .use((req, res, next) => (old ? legacy : current)(req, res, next))
  .use((req, res) =>
    res.sendFile(resolve(old ? legacyRoot : currentRoot, "index.html")),
  )
  .listen(39772, "127.0.0.1");
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const page = await browser.newPage({ viewport: { width: 430, height: 860 } });
page.setDefaultTimeout(6000);
try {
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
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
  for (let i = 0; i < 8; i++) {
    const key = randomUUID();
    await db.all("INSERT INTO people(id,name,family_id) VALUES(?,?,?)", [
      key,
      "Eva " + i,
      f,
    ]);
    await db.all("INSERT INTO document_pending_people VALUES(?)", [key]);
    await db.all("INSERT INTO document_people VALUES(?,?)", [d, key]);
  }
  await db.all("INSERT INTO person_source_searches VALUES(?,?,?,?,?,?)", [
    randomUUID(),
    f,
    p,
    "Origen de Eva",
    JSON.stringify({
      text: "Referencia de prueba",
      citations: [
        { title: "Hemeroteca", url: "https://example.org", start: 0, end: 10 },
      ],
    }),
    new Date().toISOString(),
  ]);
  page.on("pageerror", () => {
    process.exitCode = 1;
    console.error("Error en el navegador");
  });
  await page.goto(web);
  const click = async (text) =>
    page.getByText(text, { exact: true }).first().click();
  await page.getByPlaceholder("Nombre de usuario").fill("prueba");
  await page.getByPlaceholder("Contraseña").fill(pass);
  if ((await page.title()) !== "Raíces") throw Error("legacy");
  await click("Iniciar sesión");
  await page.getByRole("button", { name: "Escuchar", exact: true }).waitFor();
  old = false;
  await page.reload();
  await page.getByText("Origins", { exact: true }).first().waitFor();
  if (
    (await page.title()) !== "Origins" ||
    (await page.locator("html").getAttribute("lang")) !== "es" ||
    !(await page.locator('link[rel*="icon"]').count())
  )
    throw Error("branding");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Escuchar").waitFor();
  await page.getByText("Origins", { exact: true }).first().waitFor();
  console.log("Origins, español, favicon, acceso e inicio OK");
  await page.keyboard.press("Tab");
  for (
    let i = 0;
    i < 10 &&
    !(await button("Escuchar").evaluate((e) => e === document.activeElement));
    i++
  )
    await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  if (
    !(await button("Entrevistar").evaluate(
      (e) =>
        e === document.activeElement &&
        parseFloat(getComputedStyle(e).outlineWidth) >= 2,
    ))
  )
    throw Error(
      "focus " +
        (await page.evaluate(() =>
          document.activeElement.outerHTML.slice(0, 210),
        )),
    );
  await page.keyboard.press("Enter");
  await button("Empezar entrevista").waitFor();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Space");
  await button("Grabar conversación").waitFor();
  console.log("keyboard, visible focus, mode OK");
  const scale = async (screen) => {
    await page.evaluate(() => {
      for (const el of document.querySelectorAll(
        "h1,h2,h3,h4,h5,h6,div,span,textarea,input",
      )) {
        if (el.dataset.zoom) continue;
        if (
          ![...el.childNodes].some(
            (n) => n.nodeType === 3 && n.textContent.trim(),
          ) &&
          !el.matches("input,textarea")
        )
          continue;
        const style = getComputedStyle(el);
        if (style.fontFamily.toLowerCase().includes("feather")) continue;
        el.dataset.zoom = "1";
        const h = parseFloat(style.lineHeight),
          f = parseFloat(style.fontSize);
        el.style.lineHeight = (isNaN(h) ? 2.7 * f : 2 * h) + "px";
        el.style.fontSize = f * 2 + "px";
      }
    });
    await page.waitForTimeout(200);
    const issues = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          "h1,h2,h3,h4,h5,h6,div,span,button,input,textarea",
        ),
      ].flatMap((e) => {
        const rect = e.getBoundingClientRect();
        if (!rect.width || rect.right < 0 || rect.left > innerWidth) return [];
        const b = e.getAttribute("role") === "button";
        if (
          (b && (rect.height < 44 || rect.width < 44)) ||
          rect.right > innerWidth + 2 ||
          rect.left < -2 ||
          (e.scrollWidth > e.clientWidth + 3 &&
            e.clientWidth > 0 &&
            !e.matches("input,textarea"))
        )
          return [
            [
              e.getAttribute("role"),
              e.innerText?.trim().slice(0, 17),
              rect.width,
              rect.height,
              e.scrollWidth,
            ],
          ];
        return [];
      }),
    );
    console.log(screen, JSON.stringify(issues.slice(0, 10)));
    if (issues.length) throw Error("Geometría o botones en " + screen);
  };
  await button("Omitir esta pregunta").click();
  await button("Recuperar preguntas omitidas").waitFor();
  await page.reload();
  await button("Recuperar preguntas omitidas").click();
  await button("Recuperar preguntas omitidas").waitFor({ state: "hidden" });
  await scale("home");
  await button("Grabar conversación").click();
  await button("Terminar y guardar recuerdo").waitFor();
  await page.waitForTimeout(1400);
  await scale("record");
  await button("Terminar y guardar recuerdo").click();
  await page
    .getByText("Audio guardado en el servidor", { exact: true })
    .waitFor();
  await scale("saved");
  const rows = await db.all("select * from conversations where id<>?", [id]);
  if (
    rows.length !== 1 ||
    !fs.statSync(process.env.DATA_DIR + "/audio/" + rows[0].audio_path).size
  )
    throw Error("audio");
  await page.reload();
  await page
    .getByText("Audio guardado en el servidor", { exact: true })
    .waitFor();
  console.log("Grabación con micro simulado, subida, recarga OK");
  await page.goto(web + "/archive");
  await page
    .getByPlaceholder("Escribe tu pregunta…")
    .fill("¿Dónde nació Eva Pérez?");
  await button("Enviar pregunta").click();
  await page
    .getByText("«" + q + "»", { exact: true })
    .first()
    .waitFor();
  await page
    .getByPlaceholder("Escribe tu pregunta…")
    .fill("¿Cuál es el lugar de nacimiento de Eva Pérez?");
  await button("Enviar pregunta").click();
  await page.getByText(/^Según la fuente, «Eva Pérez nació en Jaén/).waitFor();
  await scale("archive");
  const oldAudio = page.waitForResponse(
    (r) => r.url().includes("/audio/" + id) && r.ok(),
  );
  await page
    .getByText("«" + q + "»", { exact: true })
    .first()
    .click();
  await page
    .getByText("Escuchar desde 00:00", { exact: true })
    .first()
    .waitFor();
  await scale("memory");
  await oldAudio;
  console.log("Pregunta, cita y acceso al audio anterior OK");
  await button("Más opciones del recuerdo").click();
  await button("Revisar permisos y perfiles").click();
  await button("Autorizar uso multimedia").click();
  await button("Vincular a Eva Pérez").click();
  await button("Guardar permisos y etiquetas").click();
  await button("Texto").click();
  await button("Crear clip desde 00:00").click();
  await button("Añadir 1 s después").click();
  await button("Preparar escucha previa").click();
  await button("Escuchar clip").click();
  await button("Confirmo que puedo compartir todas las voces").click({
    timeout: 12000,
  });
  const clipDownload = page.waitForEvent("download");
  await button("Exportar copia MP3").click();
  if ((await clipDownload).suggestedFilename() !== "origins-clip.mp3")
    throw Error("clip");
  console.log("M4 · escucha y exportación MP3 OK");
  // M1. Add synthetic evidence only after the previous session check.
  fs.copyFileSync(
    join(process.env.DATA_DIR, "audio", "qa"),
    join(process.env.DATA_DIR, "audio", "original"),
  );
  await db.all(
    "INSERT INTO interview_originals VALUES(?,1,'original','audio/mpeg',NULL)",
    [id],
  );
  await db.all("INSERT INTO interview_comparisons VALUES(?,?)", [
    id,
    JSON.stringify({
      total: 1,
      available: 1,
      turnVoices: [1],
      mixVoices: 1,
      sameWords: true,
      reused: true,
    }),
  ]);
  for (const year of [1947, 1948]) {
    const citation = randomUUID(),
      fragment = randomUUID(),
      event = randomUUID();
    const text = "Eva Pérez nació en " + year + ".";
    await db.all("INSERT INTO segments VALUES (?,?,0,5,?,'Voz')", [
      fragment,
      id,
      text,
    ]);
    await db.all("INSERT INTO claims VALUES(?,?,?,?,?,?,'pending')", [
      citation,
      id,
      p,
      fragment,
      text,
      text,
    ]);
    await db.all(
      "INSERT INTO events VALUES(?,?,?,'nacimiento',?,NULL,'pending')",
      [event, id, text, year],
    );
    await db.all("INSERT INTO event_people VALUES(?,?)", [event, p]);
    await db.all("INSERT INTO event_claims VALUES(?,?)", [event, citation]);
  }
  await page.reload();
  await button("Datos").click();
  await button("Abrir cita de 1947").waitFor();
  await button("Abrir cita de 1948").waitFor();
  const original = page.waitForResponse(
    (r) => r.url().includes("/audio/" + id + "?position=1") && r.ok(),
  );
  await button("Abrir respuesta 1").click();
  await original;
  await scale("originals");
  console.log("Dos fechas con citas y audio original OK");
  await page.goto(web + "/memories");
  await button("Cronología familiar").click();
  await page
    .getByText(/Otra versión de la fecha/)
    .first()
    .waitFor();
  await scale("timeline");
  await button("Abrir fragmento del recuerdo").first().click();
  await page
    .getByText("Escuchar desde 00:00", { exact: true })
    .first()
    .waitFor();
  await page.goto(web + "/person/" + p);
  await button("Cronología personal").click();
  await page
    .getByText(/Otra versión de la fecha/)
    .first()
    .waitFor();
  await button("Ver cronología familiar").click();
  await page.getByText("Historia familiar", { exact: true }).waitFor();
  console.log("M2 · preguntas, Archivo IA y cronologías con citas OK");
  await page.goto(web + "/document/" + d);
  await button("Comparar lectura manuscrita").click();
  await page
    .getByLabel("Transcripción humana")
    .fill(q + " Rosa es madre de Eva Pérez.");
  await page
    .getByLabel("Lectura especializada")
    .fill("Eva Perez nació en Jaén. Rosa es madre de Eva Pérez.");
  await button("Evaluar línea").click();
  await page.getByText("Muestra de 1 línea", { exact: true }).waitFor();
  await button("Cerrar comparación").click();
  await click("Personas · 8");
  await click("Siguiente");
  await page.getByText("7–8 de 8", { exact: true }).waitFor();
  await page.getByLabel("Buscar detecciones").fill("P01");
  await click(
    "P01 · " +
      (await page
        .getByText(/^P01 · /)
        .first()
        .innerText()
        .then((s) => s.split(" · ")[1])),
  );
  await page.getByText("Dejar pendiente", { exact: true }).waitFor();
  await scale("document");
  await button("Localizar cita en el original").click();
  await page.getByLabel("Zona del original").fill("Centro");
  await button("Guardar pasajes").click();
  await button("Editar pasajes").waitFor();
  await page.reload();
  await page.getByText("Página 1 · Centro", { exact: true }).waitFor();
  const libraryUrl = "http://127.0.0.1:39771/library";
  await page.route(libraryUrl, (route) =>
    route.fulfill({
      status: 503,
      headers: { "access-control-allow-origin": web },
      json: { code: "SCHEMA_MISSING" },
    }),
  );
  await page.goto(web + "/family");
  await page.getByText(/Falta actualizar la base de datos/).waitFor();
  await button("Buscar y centrar a un familiar").waitFor();
  if (await page.getByText(/No encontramos una única ficha/).count())
    throw Error("Aviso de identidad prematuro");
  await page.unroute(libraryUrl);
  await button("Volver a actualizar").click();
  await button("Volver a actualizar").waitFor({ state: "hidden" });
  await page
    .getByText(/Falta actualizar la base de datos/)
    .waitFor({ state: "hidden" });
  console.log("Sincronización · caché, migración y reintento OK");
  await button("Buscar y centrar a un familiar").click();
  await button("Rosa").click();
  await button("Herramientas").click();
  await button("Ver recorrido entre personas").click();
  await button("Eva Pérez").click();
  await page
    .getByText("Cada paso tiene una cita confirmada.", { exact: true })
    .waitFor();
  await button("Abrir fuente del paso").click();
  await page.getByText("Cita del archivo", { exact: true }).waitFor();
  console.log("M3 · pasaje persistente, centro temporal, recorrido y cita OK");
  const photoId = randomUUID();
  fs.mkdirSync(join(process.env.DATA_DIR, "documents"), { recursive: true });
  fs.writeFileSync(
    join(process.env.DATA_DIR, "documents", photoId),
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=blue:s=600x400",
      "-frames:v",
      "1",
      "-c:v",
      "mjpeg",
      "-f",
      "image2pipe",
      "pipe:1",
    ]),
  );
  await db.all(
    "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES (?,?,'Foto de ensayo','foto','a.jpg','image/jpeg',?,?,'ready')",
    [photoId, f, photoId, new Date().toISOString()],
  );
  await page.goto(web + "/document/" + photoId);
  await button("Etiquetar personas y revisar permisos").click();
  await button("Autorizar uso multimedia").click();
  await button("Vincular a Eva Pérez").click();
  await page.getByLabel("Etiquetas de la imagen").fill("Playa");
  await button("Guardar permisos y etiquetas").click();
  await page.getByText("Playa", { exact: true }).waitFor();
  await button("Etiquetar personas y revisar permisos").click();
  await page.getByLabel("Etiquetas de la imagen").fill("Cielo azul");
  await button("Guardar permisos y etiquetas").click();
  await page.getByText("Cielo azul", { exact: true }).waitFor();
  await page.goto(web + "/person/" + p);
  await button("Perfil multimedia").click();
  await page.getByLabel("Miniatura de la fotografía").first().waitFor();
  await page.getByText("Cielo azul", { exact: true }).waitFor();
  console.log("M4 · etiqueta corregida y miniatura OK");
  await button("Ver biografía").click();
  await button("Guardar borrador privado").click();
  await button("He revisado las fuentes y autorizo compartir").click();
  const textDownload = page.waitForEvent("download");
  await button("Exportar historia revisada").click();
  if ((await textDownload).suggestedFilename() !== "origins-historia.txt")
    throw Error("historia");
  console.log("M4 · perfil, revisión y exportación de historia OK");
  await button("Volver").click();
  await button("Custodia del legado").click();
  await button("Añadir · Recuerdo familiar").click();
  await button("Confirmar selección y permisos").click();
  const legacyDownload = page.waitForEvent("download");
  await button("Exportar legado autorizado").click();
  if ((await legacyDownload).suggestedFilename() !== "origins-legado.tar")
    throw Error("legado");
  await button("Cerrar custodia").click();
  console.log("M5 · lectura y legado OK");
  await click("Revisar referencia");
  await click("Elegir · Recuerdo familiar");
  await page
    .getByLabel("Motivo de la decisión")
    .fill("Coincide el dato citado");
  await click("Aceptar como referencia");
  await page.getByText("Referencia aceptada", { exact: true }).waitFor();
  await page.reload();
  await click("Abrir cita · Recuerdo familiar");
  await page.getByText("Escuchar desde 00:00", { exact: true }).waitFor();
  console.log("document, external and citation OK");
  const apiRoot = "http://127.0.0.1:39771/interview/";
  await page.route(apiRoot + "question", (route) =>
    route.fulfill({
      json: {
        question: "¿Qué recuerdas de la plaza?",
        speechUrl: "/interview/speech/fixture",
      },
    }),
  );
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
  await page.route(apiRoot + "turn", (route) =>
    route.fulfill({
      json: {
        question: "¿Cómo era esa plaza?",
        answer: "Era grande.",
        speechUrl: "/interview/speech/fixture",
      },
    }),
  );
  await button("Reintentar siguiente pregunta").click();
  await button("Interrumpir y responder").click();
  await page.getByText(/Grabando respuesta/).waitFor();
  await page.waitForTimeout(1000);
  await page.route(
    apiRoot + "finish",
    async (route) => {
      const saved = await route.fetch();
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
  console.log(
    "M5 · entrevista, dos cortes, recarga y guardado sin duplicar OK",
  );
  await page.goto(web + "/settings");
  await button("Información personal").waitFor();
  await button("Privacidad y permisos").click();
  await page.getByText("Fichas que comparto", { exact: true }).waitFor();
  await button("Volver").click();
  await button("Familia y conexiones").waitFor();
  if (process.env.EXPO_PUBLIC_ENABLE_PILOTS === "true") {
    await button("Pruebas de archivo y voces").click();
    await button("Probar investigación histórica").click();
    await button("Autorizar y consultar el fondo local").click();
    await page.getByText(/3 de 3 consultas/).waitFor();
    for (const [index, label] of [
      "Útil",
      "No corresponde",
      "Útil",
      "No corresponde",
    ].entries()) {
      await button(label).click();
      await button("✓ " + label).waitFor();
      if (index < 3) await button("Siguiente registro").click();
    }
    await page.getByText(/Comparación con tu revisión/).waitFor();
    await scale("history-pilot");
    await page.reload();
    await button("Probar investigación histórica").click();
    await page.getByText(/Comparación con tu revisión/).waitFor();
    await button("Teo Navas Soto").click();
    await button("4 céntimos simulados").click();
    await button("Autorizar y consultar el fondo local").click();
    await page.getByText(/superaría el presupuesto/).waitFor();
    await button("Salir de la prueba").click();
    await button("Probar selección de hablantes").click();
    await button("Empezar selección manual").click();
    await button("Joel Mar").click();
    await page.getByLabel("Identificar Voz 2").fill("Nori");
    await button("Nora Sol").click();
    await button("Dejar sin identificar").click();
    await button("Ensayar solo con señales sintéticas").click();
    await button("Autorizar señal A").click();
    await button("Autorizar señal B").click();
    await button("Comparar segunda sesión").click();
    await page.getByText(/3 pendientes/).waitFor();
    await button("Confirmar fragmento 1").click();
    await button("Confirmar fragmento 2").click();
    await button("Rechazar fragmento 5").click();
    await page.getByText(/0 pendientes.*2 confirmadas/).waitFor();
    await scale("voice-pilot");
    await button("Revocar permiso de A").click();
    await button("Revocar permiso de B").click();
    await page.getByText(/Muestras · 0 · Representaciones · 0/).waitFor();
    await button("Borrar ensayo y permisos").click();
    await button("Empezar selección manual").waitFor();
    console.log("M6 · revisión, límites, selección manual y revocación OK");
  } else {
    if (await button("Pruebas de archivo y voces").count())
      throw Error("Pruebas visibles en producción");
    await page.goto(web + "/pilots");
    await button("Información personal").waitFor();
  }
  // Isolate this flow from the preceding scenarios' per-minute request quota.
  // Keep the database and browser session to exercise a real reload.
  await new Promise<void>((resolve) => api.close(() => resolve()));
  api = createApp(db).listen(39771, "127.0.0.1");
  await new Promise<void>((resolve) => api.once("listening", resolve));
  const partner = randomUUID();
  await db.all("INSERT INTO people(id,name,family_id) VALUES(?,'Luis',?)", [
    partner,
    f,
  ]);
  for (const [other, type] of [
    [relative, "cónyuge"],
    [p, "padre"],
  ]) {
    await db.all(
      "INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,?)",
      [randomUUID(), f, partner, other, type],
    );
  }
  await page.goto(web + "/person/" + relative);
  await button("Editar relación con Luis, Matrimonio").waitFor();
  // Hold library reads until the editor has shown the confirmed writes.
  let resume!: () => void;
  const paused = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route(libraryUrl, async (route) => {
    await paused;
    await route.continue();
  });
  const title = page.getByText("Relaciones de Rosa", { exact: true });
  for (const [before, after] of [
    ["Matrimonio", "Pareja"],
    ["Pareja", "Separación"],
    ["Separación", "Divorcio"],
  ]) {
    await button("Editar relación con Luis, " + before).click();
    await button(after).click();
    await button("Editar relación con Luis, " + after).waitFor();
    if (
      (await title.count()) !== 1 ||
      (await page.getByText("Guardando…", { exact: true }).count())
    )
      throw Error("Tarjeta duplicada o bloqueada");
    await page.getByText("En común · Eva Pérez", { exact: true }).waitFor();
  }
  resume();
  await page.unroute(libraryUrl);
  await page.goto(web + "/person/" + partner);
  await button("Editar relación con Rosa, Divorcio").waitFor();
  await page.reload();
  await button("Editar relación con Rosa, Divorcio").waitFor();
  console.log(
    "Relaciones · tarjeta única, hijos compartidos y ambas fichas OK",
  );
  await button("Añadir cumpleaños").click();
  const birthdayField = (name: string) =>
    page.getByLabel(name + " de nacimiento", { exact: true });
  await birthdayField("Día").fill("29");
  await birthdayField("Mes").fill("02");
  await birthdayField("Año").fill("2001");
  await button("Guardar cumpleaños").click();
  await page.getByText(/Indica un día, mes y año/).waitFor();
  await birthdayField("Año").fill("2000");
  await button("Guardar cumpleaños").click();
  await page.getByText("29/02/2000", { exact: true }).waitFor();
  await button("Editar cumpleaños").click();
  await birthdayField("Día").fill("01");
  await birthdayField("Mes").fill("01");
  await button("Guardar cumpleaños").click();
  await page.getByText("01/01/2000", { exact: true }).waitFor();
  await page.reload();
  await page
    .getByText(new Date().getFullYear() - 2000 + " años", { exact: true })
    .waitFor();
  await button("Editar cumpleaños").click();
  await button("Quitar cumpleaños").click();
  await button("Confirmar eliminación").click();
  await button("Añadir cumpleaños").waitFor();
  if ((await db.all("SELECT * FROM person_birthdays")).length)
    throw Error("Fecha sin quitar");
  console.log(
    "Cumpleaños · validación, alta, cambio, recarga, edad y eliminación OK",
  );
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await page.goto(web);
  await page.getByPlaceholder("Correo o nombre de usuario").waitFor();
  await scale("signup");
  let otp = "";
  process.env.RESEND_API_KEY = "test";
  process.env.AUTH_EMAIL_FROM = "test@example.org";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (input !== "https://api.resend.com/emails")
      return originalFetch(input, init);
    otp = JSON.parse(String(init?.body)).text.match(/\d{8}/)[0];
    return Response.json({ id: "mock" });
  };
  await click("Crear cuenta");
  await page.getByPlaceholder("Correo electrónico").fill("test@example.org");
  await click("Enviar código");
  await page.getByPlaceholder("Código de 8 cifras").waitFor();
  globalThis.fetch = originalFetch;
  await page.getByPlaceholder("Código de 8 cifras").fill(otp);
  await page.getByPlaceholder("Nueva contraseña").fill(randomUUID());
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
  await button("Escuchar").waitFor();
  console.log("Alta OK");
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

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
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" && r.method() !== "OPTIONS")
      writes.push(r.method() + " " + new URL(r.url()).pathname);
  });
  for (const width of [320, 360, 375, 390, 393, 414, 430, 768]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
    await page.waitForTimeout(200);
    const mic = await button("Empezar a grabar en modo Escuchar").boundingBox();
    const tabs = await page
      .getByText("Recuerdos", { exact: true })
      .last()
      .boundingBox();
    if (
      !mic ||
      !tabs ||
      mic.y + mic.height > tabs.y ||
      (await page.evaluate(() => document.body.scrollWidth > innerWidth))
    )
      throw Error("Grabadora fuera de pantalla " + width);
    await shot("home" + width);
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
  await button("Empezar a grabar en modo Entrevistar").waitFor();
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
  await button("Empezar a grabar en modo Escuchar").click();
  await button("Pausar").click();
  await button("Continuar").click();
  await page.waitForTimeout(1400);
  await button("Terminar y guardar recuerdo").click();
  await page
    .getByText("Audio guardado en el servidor", { exact: true })
    .waitFor();
  await page.reload();
  await page
    .getByText("Audio guardado en el servidor", { exact: true })
    .waitFor();
  const recorded = await db.all(
    "SELECT audio_path FROM conversations WHERE id<>?",
    [id],
  );
  if (
    recorded.length !== 1 ||
    !fs.statSync(join(process.env.DATA_DIR, "audio", recorded[0].audio_path))
      .size
  )
    throw Error("Audio simulado sin guardar");
  console.log("Pausa, reanudación, guardado y recarga OK");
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

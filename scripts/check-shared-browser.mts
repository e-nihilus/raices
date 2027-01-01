// Use an isolated Expo export with EXPO_PUBLIC_API_URL=https://origins.test/api.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import express from "express";

const root = process.argv[2];
if (!root) throw Error("Indica la ruta de la exportación de prueba.");
const { chromium } = createRequire(
  resolve(process.env.M0_TOOLS || ".", "package.json"),
)("playwright-core");
const origin = "https://origins.test";
for (const name of [
  "DATABASE_URL",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "OPENAI_API_KEY",
  "ELEVENLABS_API_KEY",
])
  if (process.env[name]) throw Error("Solo entornos aislados");
const dir = mkdtempSync(join(tmpdir(), "origins-browser-"));
process.env.DATA_DIR = dir;
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
process.env.ALLOWED_ORIGINS = origin;
const { createDatabase } = await import("../apps/server/src/db.ts");
const { createApp } = await import("../apps/server/src/app.ts");
const { createAccount } = await import("../apps/server/src/auth.ts");
const db = createDatabase(":memory:");
const password = randomUUID();
const a = await createAccount(db, "pruebaA", password);
const b = await createAccount(db, "pruebaB", password);
assert(a && b);
const browser = await chromium.launch();
const server = express()
  .use("/api", createApp(db))
  .use(express.static(resolve(root)))
  .use((_req, res) => res.sendFile(resolve(root, "index.html")))
  .listen(0, "127.0.0.1");
try {
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
  });
  context.setDefaultTimeout(9000);
  const errors: string[] = [];
  context.on("page", (p) =>
    p.on("pageerror", (error) => errors.push(error.message)),
  );
  let holdExport: Promise<void> | undefined;
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/export/complete") await holdExport;
    const response = await route.fetch({
      url: "http://127.0.0.1:" + address.port + url.pathname + url.search,
      maxRedirects: 0,
    });
    await route.fulfill({ response });
  });
  const page = await context.newPage();
  const button = (name: string, tab = page) =>
    tab.getByRole("button", { name, exact: true }).first();
  const login = async (account: typeof a) => {
    await page
      .getByPlaceholder("Correo o nombre de usuario")
      .fill(account.username);
    await page.getByPlaceholder("Contraseña").fill(password);
    await button("Iniciar sesión").click();
    await page.waitForFunction(
      (id) =>
        JSON.parse(localStorage.getItem("raices-account-session-v1") || "null")
          ?.user.id === id &&
        !!localStorage.getItem("raices-library-" + id + "-v1"),
      account.id,
    );
    if (new URL(page.url()).pathname !== "/settings")
      await page.goto(origin + "/settings");
    await button("Cerrar sesión")
      .waitFor()
      .catch(async (e) => {
        console.error(
          page.url(),
          (await page.locator("body").innerText()).slice(0, 350),
          errors,
        );
        throw e;
      });
  };
  const session = "raices-account-session-v1";
  const storage = async (id: string) =>
    page.evaluate(
      async ([id, session]) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open("raices-audio", 1);
          req.onupgradeneeded = () => req.result.createObjectStore("audio");
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const sounds = await new Promise<IDBValidKey[]>((resolve, reject) => {
          const req = db.transaction("audio").objectStore("audio").getAllKeys();
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        db.close();
        return {
          account:
            JSON.parse(localStorage.getItem(session) || "null")?.user.id ??
            null,
          library:
            JSON.parse(
              localStorage.getItem("raices-library-" + id + "-v1") || "null",
            )?.conversations.map((c) => c.title) ?? null,
          keys: Object.keys(localStorage).filter((k) => k.includes(id)),
          sounds,
        };
      },
      [id, session],
    );
  async function seed(id: string) {
    await page.evaluate(async (id) => {
      const key = "raices-library-" + id + "-v1";
      const library = JSON.parse(localStorage.getItem(key)!);
      library.conversations.push({
        id,
        title: "Privado " + id,
        status: "local",
        createdAt: new Date().toISOString(),
        duration: 2,
        summary: "",
        bookmarks: [],
        participantIds: [],
        segments: [],
        events: [],
        claims: [],
        audioUri: "idb:" + id,
      });
      localStorage.setItem(key, JSON.stringify(library));
      localStorage.setItem("origins-skipped-v1/" + id, "[]");
      localStorage.setItem("origins-history-pilot-v1/" + id + "/luz", "{}");
      localStorage.setItem(
        "origins-interview-v1/" + id,
        JSON.stringify({
          id,
          clips: [{ uri: "idb:shared" }, { uri: "idb:draft-" + id }],
        }),
      );
      const req = indexedDB.open("raices-audio", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("audio");
      await new Promise<void>((resolve, reject) => {
        req.onsuccess = () => {
          const tx = req.result.transaction("audio", "readwrite");
          for (const name of [id, "draft-" + id, "shared"])
            tx.objectStore("audio").put(new Blob(["test"]), name);
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    }, id);
  }
  async function checkMemories(visible: string, hidden: string) {
    await page.goto(origin + "/memories");
    await page.getByText("Privado " + visible, { exact: true }).waitFor();
    assert.equal(
      await page.getByText("Privado " + hidden, { exact: true }).count(),
      0,
    );
    await page.goto(origin + "/settings");
    await button("Cerrar sesión").waitFor();
  }
  await page.goto(origin + "/settings");
  await login(a);
  const pendingTest = process.argv.includes("--pending");
  const testingMap = process.argv.includes("--family-map");
  const testingBook = process.argv.includes("--book");
  if (process.argv.includes("--aliases")) {
    const [{ family_id: f }] = await db.all(
      "SELECT family_id FROM app_family_members WHERE user_id=?",
      [a.id],
    );
    const id = randomUUID(),
      sibling = randomUUID();
    await db.all(
      "INSERT INTO people(id,name,family_id,aliases) VALUES(?,?,?,?),(?,?,?,?)",
      [
        id,
        "Daniel Pardo",
        f,
        JSON.stringify(["Ágata"]),
        sibling,
        "Javier Pardo Gil",
        f,
        "[]",
      ],
    );
    await db.all("INSERT INTO manual_relationships VALUES(?,?,?,?,?)", [
      randomUUID(),
      f,
      sibling,
      id,
      "hermano",
    ]);
    await page.goto(origin + "/person/" + id);
    const aliases = page.getByRole("button", { name: /^Alias,/ });
    await button("Alias, Ágata · 1 por revisar").click();
    await page.getByText("Origen desconocido", { exact: true }).waitFor();
    await button("Confirmar alias · Ágata").click();
    await button("Sí, es su alias").click();
    await page
      .getByText("Origen desconocido · Confirmado", { exact: true })
      .waitFor();
    await button("Editar · Ágata").click();
    await page.getByLabel("Texto del alias").fill("Dani");
    await button("Guardar alias").click();
    await button("Alias, Dani").click();
    await page.getByText("Edición manual", { exact: true }).waitFor();
    await button("Eliminar · Dani").click();
    await button("Cancelar").click();
    await button("Eliminar · Dani").click();
    await button("Eliminar alias").click();
    await button("Alias, Añadir alias").click();
    await button("Añadir alias").click();
    await page.getByLabel("Texto del alias").fill("Dani");
    await button("Guardar alias").click();
    await button("Alias, Dani").waitFor();
    await page.reload();
    await aliases.waitFor();
    await button("Dudas por resolver, Apellidos").click();
    await page
      .getByText("Posible nombre: Daniel Pardo Gil", { exact: true })
      .waitFor();
    await button("Confirmar este nombre").click();
    await page.getByText("Daniel Pardo Gil", { exact: true }).first().waitFor();
    await aliases.click();
    await page.getByText("Nombre anterior", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "OK · revisión, edición, borrado, alta, recarga y segundo apellido confirmado",
    );
  } else if (
    testingBook ||
    testingMap ||
    process.argv.includes("--biography")
  ) {
    const { execFileSync } = await import("node:child_process");
    const { saveAudio } = await import("../apps/server/src/audio.ts");
    const { saveDocumentFile } =
      await import("../apps/server/src/documents.ts");
    const [{ family_id: f }] = await db.all(
      "SELECT family_id FROM app_family_members WHERE user_id=?",
      [a.id],
    );
    const p = randomUUID(),
      id = randomUUID(),
      segment = randomUUID(),
      doc = randomUUID();
    await db.all(
      "INSERT INTO people(id,name,family_id) VALUES(?,'Eva Pérez',?)",
      [p, f],
    );
    await saveAudio(
      "test/" + id,
      execFileSync("ffmpeg", [
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=16000:cl=mono",
        "-t",
        "6",
        "-f",
        "mp3",
        "pipe:1",
      ]),
      "audio/mpeg",
    );
    await saveDocumentFile(
      "test/" + doc,
      execFileSync("ffmpeg", [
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
      ]),
      "image/jpeg",
    );
    for (const year of [1952, 1953]) {
      const audio = year === 1952,
        source = audio ? id : doc,
        claim = randomUUID(),
        event = randomUUID(),
        quote = "Eva nació en Jaén en " + year + ".";
      const prefix = audio ? "" : "document_";
      if (audio) {
        await db.all(
          "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Entrevista','2026','ready',?,'audio/mpeg')",
          [id, f, "test/" + id],
        );
        await db.all("INSERT INTO segments VALUES (?,?,0,5,?,'Voz')", [
          segment,
          id,
          quote,
        ]);
        await db.all(
          "INSERT INTO conversation_speakers VALUES(?,'Voz',?,1,?)",
          [id, p, a.id],
        );
        await db.all("INSERT INTO claims VALUES(?,?,?,?,?,?,'confirmed')", [
          claim,
          id,
          p,
          segment,
          quote,
          quote,
        ]);
      } else {
        await db.all(
          "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status,extracted_text) VALUES (?,?,'Retrato','foto','a.jpg','image/jpeg',?,'2026','ready',?)",
          [doc, f, "test/" + doc, quote],
        );
        await db.all(
          "INSERT INTO document_claims VALUES(?,?,?,?,?,'confirmed')",
          [claim, doc, p, quote, quote],
        );
      }
      await db.all(
        "INSERT INTO media_permissions(id," +
          (audio ? "conversation" : "document") +
          "_id,manager,policy,subjects) VALUES(?,?,?,'include',?)",
        [
          (audio ? "audio:" : "document:") + source,
          source,
          a.id,
          JSON.stringify([p]),
        ],
      );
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
    if (testingBook) {
      const { readFileSync } = await import("node:fs");
      for (const [title, policy] of [
        ["Carta", "include"],
        ["Reservado", "exclude"],
        ["Archivo privado", "archive"],
        ["Otro documento", "include"],
      ]) {
        const source = randomUUID();
        await db.all(
          "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status,extracted_text) VALUES (?, ?,?,'other','a.txt','text/plain','a','2026','ready',?)",
          [source, f, title, title + " · Texto & <em>memoria</em>"],
        );
        await db.all(
          "INSERT INTO media_permissions(id,document_id,manager,policy,subjects) VALUES(?,?,?,?,?)",
          ["document:" + source, source, a.id, policy, JSON.stringify([p])],
        );
      }
      await db.all(
        "INSERT INTO account_preferences(user_id,ai_consent) VALUES(?,'v1') ON CONFLICT(user_id) DO UPDATE SET ai_consent='v1'",
        [a.id],
      );
      const archivePair = () =>
        db.all(
          "UPDATE media_permissions SET policy='archive',revision=revision+1 WHERE conversation_id=? OR document_id=?",
          [id, doc],
        );
      await archivePair();
      await page.goto(origin + "/book");
      await button("Crear con IA").click();
      await button("Elegir · Eva Pérez").click();
      await button("Elegir recuerdos para autorizar").click();
      await button("Seleccionar todos (3)").click();
      await button("Quitar · Archivo privado").click();
      await button("Autorizar uso multimedia (2)").click();
      await page
        .getByText("Se autorizaron 2 piezas.", { exact: true })
        .waitFor();
      const previousFetch = globalThis.fetch;
      let writes = 0;
      process.env.OPENAI_API_KEY = "isolated-test";
      globalThis.fetch = async (url, options) => {
        assert.equal(String(url), "https://api.openai.com/v1/responses");
        const payload = JSON.parse(String(options?.body));
        assert.equal(payload.store, false);
        assert.doesNotMatch(payload.input, /Reservado|Archivo privado/);
        const { fuentes } = JSON.parse(payload.input);
        assert.equal(fuentes.length, 4);
        writes++;
        const chapters = [
          {
            title: "Los recuerdos de Jaén",
            paragraphs: [
              {
                text: "La familia recuerda dos años distintos para el nacimiento de Eva.",
                citations: fuentes.map(({ source, text }) => ({
                  source,
                  quote: text,
                })),
              },
            ],
          },
        ];
        return Response.json({
          id: "resp_test",
          object: "response",
          status: "completed",
          output: [
            {
              type: "message",
              role: "assistant",
              id: "msg_test",
              status: "completed",
              content: [
                {
                  type: "output_text",
                  text: JSON.stringify({ chapters }),
                  annotations: [],
                },
              ],
            },
          ],
        });
      };
      try {
        await button("Generar biografía").click();
        await page
          .getByText("Los recuerdos de Jaén", { exact: true })
          .waitFor();
        await button("He revisado el libro").click();
        const ready = page.waitForEvent("download");
        await button("Descargar libro HTML").click();
        const bio = readFileSync(await (await ready).path(), "utf8");
        assert.match(bio, /La vida de Eva Pérez/);
        assert.match(bio, /href="#chapter-0"/);
        assert.match(bio, /Fuente 4/);
        assert.doesNotMatch(bio, /Reservado|Archivo privado|<em>/);
        assert.equal(writes, 1);
        await db.all(
          "UPDATE media_permissions SET revision=revision+1 WHERE document_id=?",
          [doc],
        );
        await button("Descargar libro HTML").click();
        await page
          .getByText(/El contenido o los permisos han cambiado/)
          .first()
          .waitFor();
        assert.equal(writes, 1);
        console.log(
          "OK · biografía automática con cuatro fuentes y respuesta simulada",
        );
      } finally {
        globalThis.fetch = previousFetch;
        delete process.env.OPENAI_API_KEY;
      }
      await archivePair();
      let downloads = 0;
      page.on("download", () => downloads++);
      await page.goto(origin + "/memories");
      await button("Libro de recuerdos").click();
      const preview = button("Vista previa del libro");
      assert(await preview.isDisabled());
      await page.getByLabel("Título del libro").fill("El álbum de Eva & Rosa");
      await button("Añadir · Entrevista").click();
      await button("Fotografías · 1").click();
      await button("Añadir · Retrato").click();
      await button("Documentos · 3").click();
      assert.equal(await button("Añadir · Reservado").count(), 0);
      await button("Seleccionar todos (3)").click();
      await button("Quitar todos (3)").click();
      await button("Añadir · Carta").click();
      await button("Personas · 1").click();
      await button("Añadir · Eva Pérez").click();
      await button("Revisar permisos (2)").click();
      await button("Volver sin cambios").click();
      const pair = () =>
        db.all(
          "SELECT policy FROM media_permissions WHERE conversation_id=? OR document_id=?",
          [id, doc],
        );
      assert((await pair()).every((r) => r.policy === "archive"));
      await button("Revisar permisos (2)").click();
      await button("Autorizar uso multimedia (2)").click();
      await page
        .getByText("Se autorizaron 2 piezas.", { exact: true })
        .waitFor();
      assert((await pair()).every((r) => r.policy === "include"));
      await preview.click();
      const approve = button("He revisado el libro");
      await page.getByText("Cronología", { exact: true }).first().waitFor();
      await button("Editar selección").click();
      await preview.click();
      await approve.click();
      assert.equal(downloads, 0);
      const download = page.waitForEvent("download");
      const save = button("Descargar libro HTML");
      await save.click();
      const file = await download;
      assert.equal(file.suggestedFilename(), "origins-libro.html");
      const html = readFileSync(await file.path(), "utf8");
      assert.doesNotMatch(
        html,
        /Reservado|Archivo privado|Otro documento|https?:|<em>|data:audio/,
      );
      const copy = await context.newPage();
      await copy.setViewportSize({ width: 320, height: 710 });
      await copy.setContent(html);
      await copy
        .getByText("Carta · Texto & <em>memoria</em>", { exact: true })
        .waitFor();
      const text = await copy.locator("body").innerText();
      for (const phrase of [
        "El álbum de Eva & Rosa",
        "Eva Pérez",
        "Versiones diferentes",
        "Audio · 00:00",
        "1952",
        "1953",
      ])
        assert(text.includes(phrase), phrase);
      assert(
        await copy.evaluate(
          () =>
            document.images.length === 1 &&
            document.images[0].naturalWidth > 0 &&
            document.body.scrollWidth <= innerWidth &&
            Array.from(document.links).every(
              (a) => !!document.getElementById(a.hash.slice(1)),
            ),
        ),
      );
      if (process.env.MOBILE_SHOTS)
        await copy.screenshot({
          path: process.env.MOBILE_SHOTS + "/book.png",
          fullPage: true,
        });
      await copy.emulateMedia({ media: "print" });
      assert((await copy.pdf({ format: "A4" })).length > 1000);
      await copy.close();
      await db.all(
        "UPDATE media_permissions SET policy='exclude',revision=revision+1 WHERE document_id=?",
        [doc],
      );
      await save.click();
      await button("Quitar elementos no disponibles").click();
      assert.equal(downloads, 1);
      await preview.click();
      await approve.click();
      await page.route("**/api/library/sync", (route) => route.abort(), {
        times: 1,
      });
      await save.click();
      await page
        .getByText(/^No se pudo preparar el libro/)
        .first()
        .waitFor();
      assert.equal(downloads, 1);
      assert.deepEqual(errors, []);
      console.log(
        "OK · libro, cronología, citas, foto, lectura a 320 px, impresión, permisos y corte de red",
      );
    } else if (testingMap) {
      await db.all("UPDATE events SET place='Jaén' WHERE conversation_id=?", [
        id,
      ]);
      await db.all(
        "UPDATE document_events SET type='migration',place='Calle Privada 42' WHERE document_id=?",
        [doc],
      );
      await page.goto(origin + "/timeline?personId=" + p);
      await button("Mapa familiar").click();
      const text = (s: string) =>
        page.getByText(s, { exact: true }).filter({ visible: true }).first();
      await text("0 localidades · 4 entradas").waitFor();
      const city = "Jaén · Andalucía · España",
        other = "Jaén · Cajamarca · Perú";
      const requests: string[] = [];
      const recordRequest = (req: {
        url(): string;
        postData(): string | null;
      }) => requests.push(req.url() + " " + (req.postData() ?? ""));
      page.on("request", recordRequest);
      await button("Nacimiento").click();
      await button("Revisar lugar").click();
      await button(city).waitFor();
      await button(other).waitFor();
      assert(await button("Confirmar localidad").isDisabled());
      await button("Cancelar").click();
      await text("0 localidades · 1 entrada").waitFor();
      await button("Revisar lugar").click();
      await button(city).click();
      await button("Confirmar localidad").click();
      await text("1 localidad · 1 entrada").waitFor();
      await button("Migración").click();
      await button("Revisar lugar").click();
      assert.equal(
        await page
          .getByLabel("Localidad de destino", { exact: true })
          .inputValue(),
        "",
      );
      await page
        .getByLabel("Localidad de destino", { exact: true })
        .fill("Madrid");
      await button("Madrid · Comunidad de Madrid · España").click();
      await page.getByLabel("Origen (opcional)", { exact: true }).fill("Jaen");
      await button(city).click();
      await button("Confirmar localidad").click();
      await text("2 localidades · 1 entrada").waitFor();
      page.off("request", recordRequest);
      assert(requests.every((url) => url.startsWith(origin + "/")));
      assert.doesNotMatch(
        requests.join(" "),
        /Jaén|Madrid|1159133781|1159151503|Calle Privada/i,
      );
      const stored = await page.evaluate(
        (key) => localStorage.getItem(key),
        "origins-map-v1/" + a.id,
      );
      assert.ok(stored);
      assert.doesNotMatch(stored, /Jaén|Madrid|Calle Privada/i);
      for (const kind of ["Fotografía", "Historia"]) {
        await button(kind).click();
        await button("Revisar lugar").click();
        await page.getByLabel("Localidad", { exact: true }).fill("Jaen");
        await button(city).click();
        await button("Confirmar localidad").click();
        await text("1 localidad · 1 entrada").waitFor();
        await button("Quitar del mapa").click();
        await text("0 localidades · 1 entrada").waitFor();
      }
      await button("Todo").click();
      await page.reload();
      await text("2 localidades · 4 entradas").waitFor();
      assert(
        !(await page.locator("body").innerText()).includes("Calle Privada"),
      );
      await page.setViewportSize({ width: 320, height: 710 });
      await page.evaluate(() => document.fonts.ready);
      assert(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
      if (process.env.MOBILE_SHOTS)
        await page.screenshot({ path: process.env.MOBILE_SHOTS + "/map.png" });
      await button("Acercar").click();
      await button("Ver conjunto").click();
      await button("Solo lista").click();
      await text(
        "1 · " + city + " → 2 · Madrid · Comunidad de Madrid · España",
      ).waitFor();
      await button("Abrir cita").click();
      await page
        .getByText(/^Fragmento original ·/)
        .first()
        .waitFor();
      await button("Volver").click();
      await button("Nacimiento").click();
      await button("Quitar del mapa").click();
      await text("0 localidades · 1 entrada").waitFor();
      await db.all(
        "UPDATE media_permissions SET policy='exclude',revision=revision+1 WHERE document_id=?",
        [doc],
      );
      await page.goto(origin + "/timeline");
      await button("Mapa familiar").click();
      await text("0 localidades · 2 entradas").waitFor();
      assert.deepEqual(errors, []);
      console.log(
        "OK · mapa familiar, Jaén, migración, lista, recarga, cita, retirada y permisos",
      );
    } else {
      await page.goto(origin + "/person/" + p);
      await button("Ver biografía").click();
      await page.getByLabel("Retrato", { exact: true }).first().waitFor();
      await button("Escuchar su voz").click();
      await button("Pausar audio").click();
      await button("Cerrar reproductor").click();
      await button("Comparar versiones").click();
      await page.waitForURL("**/contrast?**");
      await button("Elegir 1953 como referencia").click();
      await button("Guardar decisión").click();
      await page.getByText("Mi referencia", { exact: true }).first().waitFor();
      await button("Volver").click();
      await page
        .getByText("Referencia elegida · 1953 · Retrato", { exact: true })
        .waitFor();
      await button("Fuente · Entrevista · 00:00").click();
      await page
        .getByText(/^Fragmento original ·/)
        .first()
        .waitFor();
      await button("Volver").click();
      await button("Fuente · Retrato · Cita documental").click();
      await page
        .getByText("Cita del archivo", { exact: true })
        .first()
        .waitFor();
      await button("Volver").click();
      const note = "La familia recuerda el verano de 1952.";
      await button("Corregir párrafo").click();
      await page.getByLabel("Corrección personal", { exact: true }).fill(note);
      await button("Guardar corrección").click();
      await page.getByText(note, { exact: true }).waitFor();
      await db.all(
        "UPDATE conversations SET title='Entrevista corregida' WHERE id=?",
        [id],
      );
      await button("Actualizar biografía").click();
      await button("Fuente · Entrevista corregida · 00:00").waitFor();
      await page.reload();
      await page.getByText(note, { exact: true }).waitFor();
      await page.setViewportSize({ width: 320, height: 640 });
      assert(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
      await button("Excluir párrafo").click();
      await button("Leer biografía").click();
      assert.equal(await page.getByText(note, { exact: true }).count(), 0);
      await button("Volver a la revisión").click();
      await button("Incluir párrafo").click();
      await button("He revisado las fuentes y autorizo compartir").click();
      const download = page.waitForEvent("download");
      await button("Exportar historia revisada").click();
      assert.equal(
        (await download).suggestedFilename(),
        "origins-historia.txt",
      );
      await db.all(
        "UPDATE media_permissions SET policy='exclude',revision=revision+1 WHERE conversation_id=?",
        [id],
      );
      await button("Actualizar biografía").click();
      await page.getByText("1 de 1 párrafo incluido").first().waitFor();
      assert.equal(await page.getByText(note, { exact: true }).count(), 0);
      assert.equal(await button("Escuchar su voz").count(), 0);
      assert.equal(await button("Exportar historia revisada").count(), 0);
      await page.goto(origin + "/person/" + p);
      await button("Perfil multimedia").click();
      await button("Ver biografía").click();
      await button("Fuente · Retrato · Cita documental").waitFor();
      await button("Volver").click();
      await button("Cerrar perfil multimedia").waitFor();
      assert.deepEqual(errors, []);
      console.log(
        "OK · biografía, foto, voz, contraste, citas, corrección, actualización, exportación y retirada",
      );
    }
  } else if (process.argv.includes("--family-home")) {
    const toggle = page.getByRole("switch", { name: "Modo familiar" });
    const record = button("Grabar una historia");
    const home = page.getByRole("tab").first();
    const exit = button("Salir del modo familiar");
    await toggle.waitFor();
    assert.equal(await toggle.isChecked(), false);
    await toggle.click();
    await button("Ir al inicio familiar").click();
    await record.waitFor();
    await page.reload();
    await record.waitFor();
    assert.match(await home.innerText(), /Inicio/);
    if (process.env.MOBILE_SHOTS)
      await page.screenshot({
        path: process.env.MOBILE_SHOTS + "/family-home.png",
      });
    await button("Opciones avanzadas").click();
    await button("Accesibilidad").click();
    await page.getByRole("radio", { name: "Muy grande" }).click();
    await page
      .getByRole("radio", { name: "Muy grande", checked: true })
      .waitFor();
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(origin + "/");
    await record.waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const action of [
      record,
      button("Escuchar recuerdos"),
      button("Ver mi familia"),
      button("Opciones avanzadas"),
      button("Privacidad y permisos"),
      exit,
    ]) {
      const box = await action.boundingBox();
      assert(box && box.x >= 0 && box.x + box.width <= 320 && box.height >= 48);
    }
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    if (process.env.MOBILE_SHOTS)
      await page.screenshot({
        path: process.env.MOBILE_SHOTS + "/family-small.png",
      });
    await button("Escuchar recuerdos").click();
    await page.waitForURL("**/memories");
    await home.click();
    await button("Ver mi familia").click();
    await page.waitForURL("**/family");
    await home.click();
    await button("Privacidad y permisos").click();
    await page.waitForURL("**/preferences/privacy");
    await button("Volver").click();
    await page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        document.body.dataset.micRequested = "yes";
        throw new Error("Micrófono bloqueado por la prueba");
      };
    });
    await record.click();
    await button("Grabar conversación").waitFor();
    assert.equal(
      await page.evaluate(() => document.body.dataset.micRequested),
      undefined,
    );
    await home.click();
    await record.waitFor();
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "origins-device-v1") {
          Storage.prototype.setItem = original;
          throw new DOMException("Sin espacio", "QuotaExceededError");
        }
        original.call(this, key, value);
      };
    });
    await exit.click();
    await page
      .getByText("No se pudieron guardar los ajustes en este dispositivo.", {
        exact: true,
      })
      .first()
      .waitFor();
    await record.waitFor();
    await exit.click();
    await button("Grabar conversación").waitFor();
    await page.reload();
    await button("Grabar conversación").waitFor();
    assert.match(await home.innerText(), /Grabar/);
    assert.deepEqual(errors, []);
    console.log(
      "OK · modo familiar, texto muy grande, tres destinos, privacidad, ajustes, salida y recarga",
    );
  } else if (process.argv.includes("--sync")) {
    await seed(a.id);
    const [{ family_id }] = await db.all(
      "SELECT family_id FROM app_family_members WHERE user_id=?",
      [a.id],
    );
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES('remote',?,'Primer título','2026-01-01','ready','a','audio/webm')",
      [family_id],
    );
    await db.all(
      "INSERT INTO segments(id,conversation_id,start_time,end_time,text) VALUES('fragment','remote',0,1,'Viaje en ferrocarril')",
    );
    await db.all(
      "INSERT INTO people(id,family_id,name,aliases) VALUES('guest',?,'José Martín',?)",
      [family_id, JSON.stringify(["Tío Pepe"])],
    );
    await db.all(
      "INSERT INTO conversation_participants(conversation_id,person_id) VALUES('remote','guest')",
    );
    const endpoint = "**/api/library/sync";
    const update = button("Actualizar actividad");
    const visible = (text: string) =>
      page.getByText(text, { exact: true }).first().waitFor();
    const cached = () =>
      page.evaluate(
        (id) => localStorage.getItem("raices-library-" + id + "-v1"),
        a.id,
      );
    await page.goto(origin + "/memories");
    await visible("Primer título");
    const initial = await cached();
    assert(JSON.parse(initial!).syncRevision);
    await page.evaluate(() => {
      const save = Storage.prototype.setItem;
      (window as any).libraryWrites = 0;
      Storage.prototype.setItem = function (key, value) {
        save.call(this, key, value);
        if (key.startsWith("raices-library-")) (window as any).libraryWrites++;
      };
    });
    const stable = page.waitForResponse(endpoint);
    await update.click();
    assert.equal((await (await stable).json()).type, "unchanged");
    assert.equal(await cached(), initial);
    await page.route(endpoint, (route) => route.abort("internetdisconnected"), {
      times: 1,
    });
    const failed = page.waitForEvent("requestfailed", (req) =>
      req.url().endsWith("/library/sync"),
    );
    await update.click();
    await failed;
    const search = page.getByLabel("Buscar recuerdos", { exact: true });
    await context.setOffline(true);
    for (const term of [
      "ferrocarril",
      "Jose",
      "José",
      "tio pepe",
      "primer titulo",
    ]) {
      await search.fill("sincoincidencias");
      await visible("No encontramos ese recuerdo");
      await search.fill(term);
      await visible("Primer título");
      assert.equal(
        await page.getByText("Privado " + a.id, { exact: true }).count(),
        0,
      );
    }
    await context.setOffline(false);
    assert.equal(await cached(), initial);
    assert.equal(await page.evaluate(() => (window as any).libraryWrites), 0);

    // A people-only delta must invalidate an active alias search.
    await search.fill("tio pepe");
    await db.all("UPDATE people SET name='Lucía',aliases=? WHERE id='guest'", [
      JSON.stringify(["Luci"]),
    ]);
    const renamed = page.waitForResponse(endpoint);
    await update.click();
    assert.deepEqual(Object.keys((await (await renamed).json()).changes), [
      "people",
    ]);
    await visible("No encontramos ese recuerdo");
    await search.fill("lucia");
    await visible("Primer título");
    await search.fill("");

    // Hold a real response while another editor commits a second change.
    const held = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    await page.route(
      endpoint,
      async (route) => {
        const response = await route.fetch({
          url: "http://127.0.0.1:" + address.port + "/api/library/sync",
        });
        held.resolve();
        await release.promise;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    await db.all("UPDATE conversations SET title='Edición antigua'");
    await update.click();
    await held.promise;
    await db.all("UPDATE conversations SET title='Edición nueva'");
    await update.click();
    await visible("Edición nueva");
    const delayed = page.waitForResponse(endpoint);
    release.resolve();
    assert.equal(
      (await (await delayed).json()).changes.conversations.upsert[0].title,
      "Edición antigua",
    );
    await page.waitForTimeout(200);
    await visible("Edición nueva");
    assert(!(await cached())!.includes("Edición antigua"));
    await db.all("DELETE FROM conversations WHERE id='remote'");
    const deletion = page.waitForResponse(endpoint);
    await update.click();
    assert.deepEqual(
      (await (await deletion).json()).changes.conversations.deleted,
      ["remote"],
    );
    await page
      .getByText("Edición nueva", { exact: true })
      .waitFor({ state: "hidden" });
    await visible("Privado " + a.id);
    assert.deepEqual((await storage(a.id)).library, ["Privado " + a.id]);
    assert((await storage(a.id)).sounds.includes(a.id));
    await page.route(
      endpoint,
      (route) => route.fulfill({ status: 404, body: "" }),
      { times: 1 },
    );
    const legacy = page.waitForResponse("**/api/library");
    await update.click();
    assert((await legacy).ok());
    await page.waitForFunction(
      (id) =>
        !JSON.parse(localStorage.getItem("raices-library-" + id + "-v1")!)
          .syncRevision,
      a.id,
    );
    await page.goto(origin + "/settings");
    await button("Cerrar sesión").click();
    await button("Iniciar sesión").waitFor();
    await login(b);
    assert.deepEqual((await storage(b.id)).library, []);
    assert((await storage(a.id)).sounds.includes(a.id));
    console.log(
      "OK · búsqueda sin red por texto, participante y alias, cambio de nombre, respuesta tardía, borrado remoto, audio local, servidor anterior y cambio de cuenta",
    );
  } else if (process.argv.includes("--processing")) {
    const [{ family_id }] = await db.all(
      "SELECT family_id FROM app_family_members WHERE user_id=?",
      [a.id],
    );
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES('audio',?,'Inicio','2026-01-01','queued','file','audio/webm')",
      [family_id],
    );
    await db.all(
      "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES('doc',?,'Documento','other','a.txt','text/plain','file','2026-01-01','reading')",
      [family_id],
    );
    await page.goto(origin + "/memories");
    await page.getByText("En cola", { exact: true }).first().waitFor();
    const key = "raices-library-" + a.id + "-v1";
    const cached = () => page.evaluate((k) => localStorage.getItem(k), key);
    const original = await cached();
    assert(original?.includes("queued"));
    const requests: string[] = [];
    page.on("request", (r) => {
      const path = new URL(r.url()).pathname;
      if (path.startsWith("/api/library")) requests.push(path);
    });
    await db.all("UPDATE conversations SET status='extracting'");
    await page
      .getByText("Organizando recuerdos", { exact: true })
      .first()
      .waitFor();
    assert.equal(await cached(), original);
    await db.all("UPDATE conversations SET status='ready',title='Terminado'");
    await db.all(
      "UPDATE documents SET status='failed',error='Fallo de prueba'",
    );
    await page.getByText("Terminado", { exact: true }).first().waitFor();
    const final = JSON.parse((await cached())!);
    assert.equal(final.conversations[0].status, "ready");
    assert.equal(final.documents[0].status, "failed");
    assert.equal(final.documents[0].error, "Fallo de prueba");
    await page.waitForTimeout(11000);
    assert.deepEqual(requests, [
      "/api/library/status",
      "/api/library/status",
      "/api/library/sync",
    ]);
    console.log(
      "OK · cambio en memoria, una actualización final y fin del sondeo",
    );
  } else if (process.argv.includes("--deletion")) {
    // These identities exist only in this test's in-memory database.
    for (const [current, next] of [
      [a, b],
      [b, a],
    ]) {
      await seed(current.id);
      await button("Cerrar sesión").click();
      await button("Iniciar sesión").waitFor();
      await login(next);
    }
    await page.goto(origin + "/preferences/security");
    await button("Eliminar mi cuenta").click();
    await page
      .getByLabel("Nombre de usuario", { exact: true })
      .fill(a.username);
    await page.getByLabel("Escribe ELIMINAR").fill("ELIMINAR");
    const field = page.getByLabel("Contraseña actual", { exact: true });
    const confirm = button("Eliminar cuenta definitivamente");
    await field.fill(randomUUID());
    await confirm.click();
    await page
      .getByText("Comprueba tu contraseña actual.", { exact: true })
      .waitFor();
    const before = await storage(a.id);
    assert.deepEqual(before.library, ["Privado " + a.id]);
    assert(before.sounds.includes("draft-" + a.id));
    assert.equal(before.account, a.id);
    await field.fill(password);
    await confirm.click();
    await button("Iniciar sesión").waitFor();
    await page.reload();
    await button("Iniciar sesión").waitFor();
    const after = await storage(a.id);
    assert.equal(after.account, null);
    assert.deepEqual(after.keys, []);
    assert.deepEqual(
      after.sounds.sort(),
      [b.id, "draft-" + b.id, "shared"].sort(),
    );
    assert.equal(
      (await db.all("SELECT id FROM app_users WHERE id=?", [a.id])).length,
      0,
    );
    await login(b);
    assert.deepEqual((await storage(b.id)).library, ["Privado " + b.id]);
    console.log(
      "OK · baja rechazada, baja confirmada y recarga sin borrar la cuenta B",
    );
  } else if (pendingTest || process.argv.includes("--providers")) {
    const uploads: string[] = [];
    page.on("request", (req) => {
      const path = new URL(req.url()).pathname;
      if (req.method() === "POST" && path === "/api/conversations")
        uploads.push(path);
    });
    const checkPrefs = async (consent: string, automatic: boolean) => {
      const [row] = await db.all(
        "SELECT ai_consent,auto_send FROM account_preferences WHERE user_id=?",
        [a.id],
      );
      assert.equal(row.ai_consent, consent);
      assert.equal(!!row.auto_send, automatic);
    };
    const grant = "Autorizo el uso de IA";
    const revoke = "Retirar permiso y desactivar envíos automáticos";
    await page.goto(origin + "/preferences/privacy");
    await button("Política de privacidad · borrador").click();
    for (const section of [
      "Grabación local e importación",
      "Transcripción",
      "Análisis y documentos",
      "Entrevista en directo",
      "Entrevista por turnos",
      "Consultas de voz",
      "Dictado y revisión",
      "Mi voz",
      "Exportación",
    ])
      await page.getByText(section, { exact: true }).first().waitFor();
    await button(grant).click();
    await button(revoke).waitFor();
    await checkPrefs("v1", false);

    // Two seconds of silent PCM, mono, 8 kHz.
    const wav = Buffer.alloc(32044);
    wav.write("RIFF");
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24);
    wav.writeUInt32LE(16000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(wav.length - 44, 40);
    await page.goto(origin + "/");
    const picker = page.waitForEvent("filechooser");
    await button("Importar audio").click();
    await (
      await picker
    ).setFiles({
      name: "local.wav",
      mimeType: "audio/wav",
      buffer: wav,
    });
    const localId = await page.waitForFunction(
      (id) =>
        JSON.parse(
          localStorage.getItem("raices-library-" + id + "-v1")!,
        ).conversations.find((c) => c.status === "local")?.id,
      a.id,
    );
    const memory = origin + "/memory/" + (await localId.jsonValue());
    assert.deepEqual(uploads, []);
    if (pendingTest) {
      const originals = new Map<string, Buffer>([
        [await localId.jsonValue(), wav],
      ]);
      for (let count = 2; count <= 3; count++) {
        // Distinguish the fixtures even when names and durations coincide.
        const sample = Buffer.from(wav);
        sample.writeInt16LE(count, 44);
        await page.goto(origin + "/");
        const picker = page.waitForEvent("filechooser");
        await button("Importar audio").click();
        await (
          await picker
        ).setFiles({
          name: "local.wav",
          mimeType: "audio/wav",
          buffer: sample,
        });
        await page.waitForFunction(
          ([id, n]) =>
            JSON.parse(localStorage.getItem("raices-library-" + id + "-v1")!)
              .conversations.length === n,
          [a.id, count],
        );
        const added = await page.evaluate(
          ({ id, known }) =>
            JSON.parse(
              localStorage.getItem("raices-library-" + id + "-v1")!,
            ).conversations.find((c: { id: string }) => !known.includes(c.id))
              ?.id,
          { id: a.id, known: [...originals.keys()] },
        );
        assert(added);
        originals.set(added, sample);
      }
      const summary = "3 audios sin enviar · 00:06 (min:s)";
      await page.goto(origin + "/settings");
      await page.getByText(summary).waitFor();
      await button("Sincronización").click();
      await button("Seleccionar todos").waitFor();
      await page.goto(origin + "/activity");
      await button("Ordenar y filtrar").click();
      await button("Copias pendientes · 3").click();
      await button("Actualizar actividad").click();
      await button("Gestionar copias pendientes").click();
      await page.getByText(summary).first().waitFor();
      await button("Seleccionar todos").click();
      await button("Enviar selección con IA (3)").waitFor();
      await button("Quitar selección").click();
      await button("Crear copia cifrada").click();
      const zip = button("Preparar ZIP cifrado");
      await zip.waitFor();
      assert(await zip.isDisabled());
      const key = randomUUID();
      await page.getByLabel("Contraseña para la copia").fill(key);
      await page.getByLabel("Repetir contraseña").fill("otra frase distinta");
      assert(await zip.isDisabled());
      await page.getByLabel("Repetir contraseña").fill(key);
      const downloads = [];
      page.on("download", (d) => downloads.push(d));
      const { promise, resolve: release } = Promise.withResolvers<void>();
      holdExport = promise;
      const request = page.waitForRequest("**/api/export/complete");
      await zip.click();
      await request;
      await button("Cancelar copia").click();
      release();
      holdExport = undefined;
      await page.getByText("Copia cancelada.", { exact: true }).waitFor();
      assert.equal(downloads.length, 0);
      const next = page.waitForEvent("download");
      await zip.click();
      const download = await next.catch(async (e) => {
        console.error(
          (await page.locator("body").innerText()).slice(-900),
          errors,
        );
        throw e;
      });
      await page.getByText(/Origins no puede confirmar el guardado/).waitFor();
      const { loadZip } =
        await import("../apps/mobile/src/lib/encrypted-export.ts");
      const { ZipReader, Uint8ArrayReader, Uint8ArrayWriter } = await loadZip();
      const { readFileSync } = await import("node:fs");
      const { unzipSync } = await import("fflate");
      const reader = new ZipReader(
        new Uint8ArrayReader(readFileSync(await download.path())),
        { useWebWorkers: false },
      );
      const entries = await reader.getEntries();
      assert.equal(entries.length, 1);
      const [entry] = entries;
      assert(
        entry &&
          !entry.directory &&
          entry.encrypted &&
          entry.filename === "Origins.zip",
      );
      await assert.rejects(
        entry.getData(new Uint8ArrayWriter(), { password: "incorrecta" }),
      );
      const files = unzipSync(
        await entry.getData(new Uint8ArrayWriter(), {
          password: key,
          checkSignature: true,
        }),
      );
      await reader.close();
      const manifest = JSON.parse(
        new TextDecoder().decode(files["inventario.json"]),
      );
      const restored = JSON.parse(
        new TextDecoder().decode(files["recuerdos.json"]),
      );
      const account = JSON.parse(
        new TextDecoder().decode(files["cuenta.json"]),
      );
      assert.equal(account.username, a.username);
      const originalIds = [...originals.keys()].sort();
      assert.equal(manifest.format, "origins-1");
      assert.equal(manifest.files.length, 3);
      assert.equal(new Set(manifest.files.map((f) => f.path)).size, 3);
      assert.deepEqual(
        restored.conversations.map((c) => c.id).sort(),
        originalIds,
      );
      assert.deepEqual(manifest.files.map((f) => f.id).sort(), originalIds);
      for (const file of manifest.files) {
        assert(file.path.startsWith("pendientes/"));
        assert.equal(file.bytes, wav.length);
        assert.deepEqual(Buffer.from(files[file.path]), originals.get(file.id));
      }
      assert.equal(downloads.length, 1);
      assert.deepEqual(uploads, []);
      console.log(
        "OK · cancelación sin descarga y restauración del ZIP cifrado con tres WAV verificados",
      );
      await page.goto(origin + "/preferences/sync");
      const boxes = page.getByRole("checkbox");
      await boxes.nth(0).click();
      await boxes.nth(2).click();
      const failSecond = process.argv.includes("--interrupt");
      if (failSecond) {
        let attempts = 0;
        await page.route("**/api/conversations", async (route) => {
          if (++attempts === 2)
            return route.fulfill({
              status: 503,
              json: { error: "Interrupción simulada" },
            });
          await route.fallback();
        });
      }
      await button("Enviar selección con IA (2)").click();
      if (failSecond) {
        await page
          .getByText(/Envío detenido. Envíos confirmados en este lote: 1 de 2/)
          .waitFor();
        await page.getByText("2 audios sin enviar · 00:04 (min:s)").waitFor();
        assert.equal((await db.all("SELECT id FROM conversations")).length, 1);
        await button("Enviar selección con IA (1)").click();
      }
      await page
        .getByText(
          failSecond
            ? /Envíos confirmados en este lote: 1 de 1/
            : /Envíos confirmados en este lote: 2 de 2/,
        )
        .waitFor()
        .catch(async (e) => {
          console.error((await page.locator("body").innerText()).slice(-750));
          throw e;
        });
      await page.getByText("1 audio sin enviar · 00:02 (min:s)").waitFor();
      assert.equal(uploads.length, failSecond ? 3 : 2);
      const uploaded = await db.all("SELECT id FROM conversations");
      assert.deepEqual(
        uploaded.map((row) => row.id).sort(),
        [manifest.files[0].id, manifest.files[2].id].sort(),
      );
      console.log("OK · solo dos audios seleccionados enviados, uno pendiente");
    } else {
      await page.goto(origin + "/preferences/intelligence");
      await button(revoke).waitFor();
      await page.getByRole("radio", { name: "Enviar automáticamente" }).click();
      await page
        .getByRole("radio", { name: "Enviar automáticamente", checked: true })
        .waitFor();
      await checkPrefs("v1", true);
      await button(revoke).click();
      await button(grant).waitFor();
      await checkPrefs("off", false);
      await page.goto(memory);
      await button("Enviar para procesar con IA").click();
      await page
        .getByText("El envío se ha detenido", { exact: true })
        .waitFor();
      assert.deepEqual(uploads, []);
      console.log("OK · avisos, importación local y retirada sin subir audio");
    }
  } else {
    await checkSharedBrowser();
  }
  assert.deepEqual(errors, []);

  async function checkSharedBrowser() {
    await seed(a.id);
    await page.reload();
    await button("Cerrar sesión").waitFor();
    assert.equal((await storage(a.id)).account, a.id);
    const other = await context.newPage();
    await other.goto(origin + "/settings");
    await button("Cerrar sesión", other).waitFor();
    await button("Cerrar sesión").click();
    await button("Iniciar sesión").waitFor();
    await button("Iniciar sesión", other).waitFor();
    await other.close();
    const saved = await storage(a.id);
    assert.equal(saved.account, null);
    assert.deepEqual(saved.library, ["Privado " + a.id]);
    assert(saved.sounds.includes(a.id));
    console.log("OK · recarga y cierre normal en dos pestañas");
    await login(b);
    assert.equal((await storage(b.id)).account, b.id);
    assert.deepEqual((await storage(b.id)).library, []);
    assert.equal(await page.getByText("Privado " + a.id).count(), 0);
    await seed(b.id);
    await checkMemories(b.id, a.id);
    await button("Cerrar sesión").click();
    await button("Iniciar sesión").waitFor();
    await login(a);
    await checkMemories(a.id, b.id);
    await button("Borrar copia y cerrar sesión").click();
    await page
      .getByText("Hay una grabación sin enviar.", { exact: true })
      .waitFor();
    await button("Cancelar").click();
    assert.deepEqual((await storage(a.id)).library, saved.library);
    await button("Borrar copia y cerrar sesión").click();
    const revoked = page.waitForResponse(
      (response) =>
        response.url() === origin + "/api/auth/revoke" && response.ok(),
    );
    await button("Confirmar borrado y salir").click();
    await revoked;
    assert.equal(
      (await db.all("SELECT 1 FROM app_sessions WHERE user_id=?", [a.id]))
        .length,
      0,
    );
    await button("Iniciar sesión").waitFor();
    const after = await storage(a.id);
    assert.equal(after.account, null);
    assert.deepEqual(after.keys, []);
    assert.deepEqual(
      after.sounds.sort(),
      [b.id, "draft-" + b.id, "shared"].sort(),
    );
    assert.deepEqual((await storage(b.id)).library, ["Privado " + b.id]);
    console.log(
      "OK · cancelación y borrado de A sin borrar B ni el audio compartido",
    );
    await login(a);
    await page.waitForFunction(
      (id) =>
        JSON.parse(localStorage.getItem("raices-library-" + id + "-v1")!)
          .conversations.length === 0,
      a.id,
    );
    await button("Cerrar sesión").click();
    await button("Iniciar sesión").waitFor();
    await login(b);
    assert.deepEqual((await storage(b.id)).library, ["Privado " + b.id]);
    console.log("OK · ambas cuentas siguen disponibles en el servidor");
  }
  await context.unrouteAll({ behavior: "wait" });
} finally {
  await browser.close();
  server.close();
  await db.close();
}

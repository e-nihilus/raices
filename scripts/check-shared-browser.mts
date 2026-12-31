// Use an isolated Expo export with EXPO_PUBLIC_API_URL=https://origins.test/api.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createRequire } from "node:module";
import { mkdtempSync } from "node:fs";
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
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "origins-browser-"));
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
  if (process.argv.includes("--sync")) {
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
    const update = button("Actualizar recuerdos");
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
    await button("O subir un archivo de audio").click();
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
      for (let count = 2; count <= 3; count++) {
        await page.goto(origin + "/");
        const picker = page.waitForEvent("filechooser");
        await button("O subir un archivo de audio").click();
        await (
          await picker
        ).setFiles({ name: "local.wav", mimeType: "audio/wav", buffer: wav });
        await page.waitForFunction(
          ([id, n]) =>
            JSON.parse(localStorage.getItem("raices-library-" + id + "-v1")!)
              .conversations.length === n,
          [a.id, count],
        );
      }
      const summary = "3 audios sin enviar · 00:06 (min:s)";
      await page.goto(origin + "/settings");
      await page.getByText(summary).waitFor();
      await button("Sincronización").click();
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
      const [entry] = await reader.getEntries();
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
      assert.equal(manifest.files.length, 3);
      for (const file of manifest.files) {
        assert(file.path.startsWith("pendientes/"));
        assert.deepEqual(Buffer.from(files[file.path]), wav);
      }
      assert.equal(downloads.length, 1);
      assert.deepEqual(uploads, []);
      console.log(
        "OK · cancelación sin descarga y ZIP cifrado con tres WAV idénticos",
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
} finally {
  await browser.close();
  server.close();
  await db.close();
}

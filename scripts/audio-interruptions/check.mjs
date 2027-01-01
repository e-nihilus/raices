import { restart } from "./restart.mjs";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const { chromium } = createRequire(
  resolve(process.env.M0_TOOLS || ".", "package.json"),
)("playwright-core");
const dir = "scripts/audio-interruptions/";
const result = await build({
  entryPoints: [dir + "app.jsx"],
  write: false,
  bundle: true,
  jsx: "automatic",
  define: {
    __DEV__: "true",
    "process.env": JSON.stringify({ NODE_ENV: "production" }),
  },
  plugins: [
    {
      name: "device",
      setup(b) {
        b.onResolve(
          {
            filter:
              /^(react-native$|expo-|@react-native-async-storage)|\/(api|audio-files|backup|private-store|usePreferences|cleanup-device|demo|VoiceBridge|ui|SavedUpdate|DeviceLock|interrupt)$/,
          },
          () => ({ path: resolve(dir + "ports.jsx") }),
        );
      },
    },
  ],
});
const browser = await chromium.launch();
async function run(os, flow, fault) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(3000);
  await page.route("**/*", (route) =>
    route.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  await page.goto("http://localhost/?" + [os, flow, fault].join("/"));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const wait = (fn) => page.waitForFunction(fn);
  try {
    await page.addScriptTag({ content: result.outputFiles[0].text });
    await wait(() => window.lib?.loaded);
    await page.evaluate(() => lib.setParticipantIds(["person"]));
    await wait(() => lib.participantIds.length === 1);
    if (flow === "turns" || flow === "live")
      await page.evaluate(() => lib.start("interview"));
    if (flow === "turns") {
      await click("Entrevista por turnos");
      await click("Interrumpir y responder");
      await click("Terminar y guardar entrevista");
      await wait(() => log.upload || log.hits.length);
    } else if (flow === "import" || flow === "record") {
      if (flow === "record") {
        await page.evaluate(() => lib.start());
        await wait(() => lib.recording);
      }
      await page.evaluate(async () => {
        const action = log.flow === "record" ? lib.finish : lib.importAudio;
        await Promise.all([action(), action()]);
      });
    } else {
      if (flow === "voice")
        await page.evaluate(() => lib.start("listen", { handsFree: true }));
      else await click("Empezar en directo");
      await wait(() => !!window.voiceEvent);
      await page.evaluate(() =>
        voiceEvent({ type: "ready", mime: "audio/webm" }),
      );
      if (flow === "voice") {
        await wait(() => lib.voice.state === "recording");
        await page.evaluate(() => lib.finish());
      } else await click("Terminar y guardar");
      await page.evaluate(() => Promise.all([window.end(), window.end()]));
      await wait(() => log.saved || log.hits.length);
    }
    const noBridgeAudio = ["live", "voice"].includes(flow) && fault === "uri";
    const retry =
      ["stop", "uri", "persist", "index", "stage"].includes(fault) &&
      !noBridgeAudio;
    if (flow === "turns") {
      if (["stop", "uri", "persist"].includes(fault)) {
        await click("Reintentar y guardar entrevista");
        await wait(() => log.hits.length === 2);
        await click("Reintentar y guardar entrevista");
      }
      if (fault === "direct")
        await click(
          "Enviar entrevista sin proteger la última respuesta en el dispositivo",
        );
      if (fault === "read")
        await wait(() =>
          document.body.innerText.includes("Respuesta pendiente"),
        );
      else await wait(() => log.upload);
      if (fault === "ok") {
        await click("Reintentar guardado");
        await click("Reintentar guardado");
        await wait(() => log.uploads.length === 3);
      }
    } else if (fault === "navigation") {
      await click("Abrir recuerdo");
      await wait(() => log.saved);
    } else if (fault === "read" || fault === "discard") {
      await click("Descartar grabación");
      await click("Cancelar");
      await click("Descartar grabación");
      await click("Eliminar definitivamente");
      await wait(() => lib.audioSave.phase === "idle");
    } else if (retry) {
      await click("Reintentar guardado");
      await wait(
        () => lib.audioSave.phase === "pending" && log.hits.length === 2,
      );
      await page.evaluate(() =>
        Promise.all([lib.audioSave.retry(), lib.audioSave.retry()]),
      );
      await wait(() => log.saved);
    }
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
    const state = await page.evaluate(() => ({
      ...log,
      recording: lib.recording,
      voice: lib.voice.state,
    }));
    assert.equal(state.hits.length > 0, fault !== "ok");
    assert.deepEqual(errors, []);
    if (os === "web") {
      await page.reload();
      assert.deepEqual(
        await page.evaluate(() =>
          JSON.parse(localStorage.getItem("index") || "[]"),
        ),
        state.refs,
      );
      const count = await page.evaluate(async (original) => {
        const alive = await fetch(original).then(
          () => true,
          () => false,
        );
        if (alive) throw Error("Blob survived reload");
        if (!(await indexedDB.databases()).length) return 0;
        const blobs = await new Promise((resolve, reject) => {
          const open = indexedDB.open("raices-audio");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const req = open.result
              .transaction("audio")
              .objectStore("audio")
              .getAll();
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          };
        });
        for (const blob of blobs)
          if (blob.size !== 32044 || (await blob.slice(0, 4).text()) !== "RIFF")
            throw Error("Unexpected content");
        return blobs.length;
      }, state.original);
      assert.equal(
        count,
        state.copies.filter((ref) => !state.deleted.includes(ref)).length,
      );
    }
    const refs = state.refs.map((ref) =>
      ref === state.original ? "original" : "copy",
    );
    for (const ref of state.refs)
      assert(ref === state.original || state.copies.includes(ref));
    assert(new Set(state.ids).size <= 1, "take ID changed");
    if (flow === "import") assert.equal(state.picks, 1);
    if (["record", "turns"].includes(flow))
      assert.equal(state.stops, fault === "stop" ? 3 : 1);
    if (flow === "turns" && fault !== "read") {
      assert.equal(state.uploads.length, fault === "ok" ? 3 : 1);
      for (const [id, n] of state.uploads) {
        assert(id && id === state.uploads[0][0]);
        assert.equal(n, 1);
      }
    }
    if (fault === "discard") {
      assert.equal(state.copies.length, 1);
      assert(state.deleted.includes(state.copies[0]));
      assert.deepEqual(refs, []);
      assert(!state.saved);
    } else if (noBridgeAudio || fault === "read" || fault === "direct") {
      assert.equal(state.copies.length, 0);
      if (flow !== "turns" || os === "web") assert.deepEqual(refs, []);
    } else {
      assert.equal(state.copies.length, 1);
      if (flow === "turns" && ["index", "all-writes"].includes(fault)) {
        assert(!state.removed);
      } else assert.deepEqual(refs, ["copy"]);
      assert(state.saved || state.upload);
      if (flow !== "turns") {
        assert.equal(state.writes, 1);
        assert.equal(state.recording, false);
        assert.deepEqual(state.item.participantIds, ["person"]);
        assert.equal(state.item.duration, 2);
        if (retry) assert.equal(state.hits.length, 2);
      }
    }
    console.log(
      os,
      flow,
      fault,
      refs.join(",") || "-",
      state.copies.length,
      state.removed ? "removed" : "-",
      state.voice,
      state.recording,
    );
  } catch (e) {
    console.error(
      os,
      flow,
      fault,
      errors,
      await page.evaluate(() => [
        window.log,
        document.body.innerText,
        window.lib?.voice.state,
      ]),
    );
    throw e;
  } finally {
    await page.close();
  }
}
console.log("platform flow fault indexed-refs copies deletion voice recording");
try {
  for (const os of ["web", "ios"])
    for (const scenario of [
      "copy",
      "source",
      "indexed",
      "duration",
      "mark",
      "participants",
      "discard",
      "interview",
      ...(os === "web" ? ["webm", "corrupt"] : []),
    ]) {
      await restart(browser, result.outputFiles[0].text, os, scenario);
      console.log(os, "restart", scenario, "ok");
    }
  if (!process.argv.includes("--restart-only"))
    for (const os of ["web", "ios"])
      for (const flow of ["record", "import", "voice", "live", "turns"]) {
        const recorder = ["record", "turns"].includes(flow);
        for (const fault of [
          "ok",
          ...(recorder ? ["stop", "mode"] : []),
          ...(flow !== "import" ? ["uri"] : []),
          ...(recorder && os !== "web" ? ["stage"] : []),
          ...(flow === "record"
            ? ["discard"]
            : flow === "turns"
              ? ["direct"]
              : []),
          "read",
          "persist",
          "index",
          ...(flow === "turns"
            ? os === "web"
              ? []
              : ["all-writes"]
            : ["navigation"]),
        ])
          await run(os, flow, fault);
      }
} finally {
  await browser.close();
}

import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { aiSettings } from "../src/ai-model.ts";

const require = createRequire(import.meta.url);
const { expo } = require("../../mobile/app.json");

test("las tareas de Responses desactivan el almacenamiento del resultado", () => {
  for (const task of [
    "extraction",
    "document",
    "verification",
    "summary",
    "live",
    "review",
    "interview",
    "search",
  ] as const)
    assert.equal(aiSettings(task).store, false);
});

test("el plugin activo excluye datos de copia y transferencia, y oculta la vista de recientes", async (t) => {
  assert.ok(expo.plugins.includes("./plugins/with-private-data"));
  assert.equal(expo.android.allowBackup, false);
  const { mods } = require("../../mobile/plugins/with-private-data.js")({});
  const dir = await mkdtemp(join(tmpdir(), "origins-backup-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const modRequest = { platformProjectRoot: dir };
  const application = [{ $: { "android:name": ".MainApplication" } }];
  const manifest = await mods.android.manifest({
    modRequest,
    modResults: { manifest: { application } },
  });
  const flags = manifest.modResults.manifest.application[0].$;
  assert.equal(flags["android:allowBackup"], "false");
  assert.equal(flags["android:fullBackupContent"], "@xml/origins_backup");
  assert.equal(flags["android:dataExtractionRules"], "@xml/origins_extraction");
  await mods.android.dangerous({ modRequest, modResults: {} });
  for (const tag of [
    "full-backup-content",
    "cloud-backup",
    "device-transfer",
  ]) {
    const xml = await readFile(
      join(
        dir,
        "app/src/main/res/xml",
        tag === "full-backup-content"
          ? "origins_backup.xml"
          : "origins_extraction.xml",
      ),
      "utf8",
    );
    const rule = xml.split("<" + tag + ">")[1]?.split("</" + tag + ">")[0];
    for (const domain of [
      "root",
      "file",
      "database",
      "sharedpref",
      "external",
      "device_root",
      "device_file",
      "device_database",
      "device_sharedpref",
    ])
      assert.ok(
        rule?.includes(`<exclude domain="${domain}" path="." />`),
        tag + " " + domain,
      );
  }
  const activity = await mods.android.mainActivity({
    modRequest,
    modResults: { contents: "super.onCreate(null)" },
  });
  assert.match(
    activity.modResults.contents,
    /setRecentsScreenshotEnabled\(false\)/,
  );
  assert.match(activity.modResults.contents, /FLAG_SECURE/);
  const delegate = await mods.ios.appDelegate({
    modRequest,
    modResults: {
      contents:
        "var reactNativeDelegate: ExpoReactNativeFactoryDelegate?\nlet delegate = ReactNativeDelegate()",
    },
  });
  const swift = delegate.modResults.contents;
  assert.match(swift, /OriginsPrivate.*ExpoAudio/);
  assert.match(swift, /isExcludedFromBackup = true/);
  assert.match(swift, /willResignActiveNotification/);
  assert.match(swift, /didBecomeActiveNotification/);
});

test("el registro exige evidencia por plataforma, sin excepciones para incidentes o hallazgos altos", () => {
  const {
    template,
    evaluate,
  } = require("../../../scripts/security-release.cjs");
  const report = template();
  const pending = () => evaluate(report, "prueba", "2026-01-01");
  assert.ok(pending().length);
  report.revision = "prueba";
  const ok = { resultado: "ok", evidencia: "prueba sintética" };
  for (const key in report.incidentes) report.incidentes[key] = false;
  for (const key in report.controles) report.controles[key] = ok;
  for (const platform of [report.ios, report.android]) {
    Object.assign(platform, {
      compilacion: "1",
      sistema: "1",
      dispositivo: "modelo",
    });
    for (const h in platform.pruebas) platform.pruebas[h] = { ...ok };
  }
  assert.deepEqual(pending(), []);
  assert.ok(evaluate(report, "otra").length);
  const risk = {
    responsable: "equipo",
    motivo: "prueba",
    revision: "2026-03-01",
  };
  report.ios.pruebas.H4.resultado = "riesgo";
  assert.ok(pending().length);
  report.riesgos["ios-H4"] = risk;
  assert.deepEqual(pending(), []);
  assert.ok(evaluate(report, "prueba", "2026-03-01").length);
  report.android.pruebas.H1.resultado = "riesgo";
  report.riesgos["android-H1"] = risk;
  assert.deepEqual(pending(), ["android · H1"]);
  report.android.pruebas.H1.resultado = "ok";
  report.incidentes.accesoCruzado = true;
  assert.ok(pending().length);
});

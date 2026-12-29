const fs = require("node:fs");
const { expo } = require("../apps/mobile/app.json");
const findings = ["H1", "H2", "H3", "H4", "H5", "H6", "H7", "H8"];
const checks = [
  "suiteConCampPlus",
  "supabase",
  "enlaces",
  "registros",
  "retencion",
  "postgres",
  "lectorV1",
  "pilotoInterno",
];
const empty = () => ({ resultado: "pendiente", evidencia: "" });
function template() {
  const platform = () => ({
    compilacion: "",
    dispositivo: "",
    sistema: "",
    pruebas: Object.fromEntries(findings.map((h) => [h, empty()])),
  });
  return {
    version: expo.version,
    revision: "",
    ios: platform(),
    android: platform(),
    controles: Object.fromEntries(checks.map((k) => [k, empty()])),
    incidentes: {
      perdidaDeOriginales: null,
      accesoCruzado: null,
      falloMigracion: null,
    },
    riesgos: {},
  };
}
const filled = (v) => typeof v === "string" && v.trim().length > 0;
function evaluate(
  report,
  revision,
  today = new Date().toISOString().slice(0, 10),
) {
  const pending = [];
  if (
    !filled(revision) ||
    report?.revision !== revision ||
    report?.version !== expo.version
  )
    pending.push("versión o revisión");
  for (const key of Object.keys(template().incidentes))
    if (report?.incidentes?.[key] !== false)
      pending.push("incidente sin descartar · " + key);
  for (const key of checks) {
    const c = report?.controles?.[key];
    if (c?.resultado !== "ok" || !filled(c.evidencia)) pending.push(key);
  }
  for (const os of ["ios", "android"]) {
    const p = report?.[os];
    if (![p?.compilacion, p?.dispositivo, p?.sistema].every(filled))
      pending.push(os + " · datos del dispositivo");
    for (const h of findings) {
      const test = p?.pruebas?.[h];
      if (test?.resultado === "ok" && filled(test.evidencia)) continue;
      if (
        !["H1", "H2", "H3"].includes(h) &&
        test?.resultado === "riesgo" &&
        filled(test.evidencia)
      ) {
        const risk = report?.riesgos?.[os + "-" + h];
        const date = risk?.revision;
        if (
          filled(risk?.motivo) &&
          filled(risk?.responsable) &&
          typeof date === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(date) &&
          Number.isFinite(Date.parse(date)) &&
          new Date(date).toISOString().slice(0, 10) === date &&
          date > today
        )
          continue;
      }
      pending.push(os + " · " + h);
    }
  }
  return pending;
}
module.exports = { template, evaluate };
if (require.main === module) {
  const [file, revision] = process.argv.slice(2);
  if (file === "--plantilla") console.log(JSON.stringify(template(), null, 2));
  else
    try {
      const pending = evaluate(
        JSON.parse(fs.readFileSync(file, "utf8")),
        revision,
      );
      if (pending.length) {
        console.error(
          "Publicación bloqueada. Pendiente de validar\n- " +
            pending.join("\n- "),
        );
        process.exitCode = 1;
      } else
        console.log(
          "Registro completo. Revisar las evidencias antes de autorizar la distribución.",
        );
    } catch {
      console.error(
        "Publicación bloqueada. Indica un registro JSON válido y la revisión candidata.",
      );
      process.exitCode = 1;
    }
}

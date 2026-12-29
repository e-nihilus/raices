// Explicit one-time bootstrap. No dotenv, linked CLI projects or fallback credentials.
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { checkStagingDatabase } from "../../apps/server/src/staging.ts";
import { postgresOptions } from "../../apps/server/src/transport.ts";
import { initializeEmptyProject } from "./schema.mjs";

async function main() {
  const {
    SECURITY_STAGE_ENV: mode,
    SECURITY_STAGE_PROJECT_REF: ref,
    SECURITY_STAGE_DATABASE_URL: url,
    SECURITY_STAGE_CA_PATH: ca,
  } = process.env;
  if (
    mode !== "synthetic-only" ||
    !ref ||
    !url ||
    !ca ||
    process.argv.length !== 3 ||
    process.argv[2] !== ref
  )
    throw Error();
  checkStagingDatabase(ref, url);
  const options = postgresOptions(url, true, true, () =>
    readFileSync(ca, "utf8"),
  );
  const client = new Client({ ...options, connectionTimeoutMillis: 10000 });
  await client.connect();
  try {
    const query = (sql) => client.query(sql);
    const files = await initializeEmptyProject(query, query);
    console.log(
      "Esquema inicial de preproducción creado.",
      files.length,
      "archivos. Último:",
      files.at(-1),
    );
  } finally {
    await client.end();
  }
}

main().catch(() => {
  console.error(
    "Inicialización sin confirmar. Comprueba la referencia, la conexión TLS y que el proyecto esté vacío. Revisa el esquema antes de reintentar.",
  );
  process.exitCode = 1;
});

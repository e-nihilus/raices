import { checkStagingDatabase } from "./staging.ts";
import { checkPermissions } from "./staging-permissions.ts";
// Explicit, read-only preproduction check. Never load the API's .env or log fixture data.
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { postgresOptions } from "./transport.ts";

function input(name: string) {
  const value = process.env["SECURITY_STAGE_" + name];
  if (!value) throw Error();
  return value;
}

async function check() {
  if (input("ENV") !== "synthetic-only") throw Error();
  checkStagingDatabase(input("PROJECT_REF"), input("DATABASE_URL"));
  const options = postgresOptions(input("DATABASE_URL"), true, true, () =>
    readFileSync(input("CA_PATH"), "utf8"),
  );
  const users = [input("USER_A"), input("USER_B")];
  const families = [input("FAMILY_A"), input("FAMILY_B")];
  if (users[0] === users[1] || families[0] === families[1]) throw Error();
  const client = new Client({ ...options, connectionTimeoutMillis: 10000 });
  await client.connect();
  try {
    await checkPermissions(client, users, families);
  } finally {
    await client.end();
  }
}
check()
  .then(() =>
    console.log(
      "Supabase · permisos de lectura comprobados con dos familias sintéticas.",
    ),
  )
  .catch(() => {
    console.error(
      "Supabase · validación pendiente. Revisa el entorno de pruebas, los permisos y las dos familias sintéticas.",
    );
    process.exitCode = 1;
  });

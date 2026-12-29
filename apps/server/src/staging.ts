import { createHash } from "node:crypto";

// Fingerprints of the two existing projects, kept out of the staging workflow.
const protectedProjects = new Set([
  "9999ef272ddc2468e9b546a6e84548af2272284150d9d5e562b7055067926efb",
  "63a632d50261d43604dd9da40762371b0fadf394addc75ae9dbc59c56550ca63",
]);

function fail(): never {
  throw Error(
    "Comprueba el destino aislado de preproducción y su configuración TLS.",
  );
}

export function checkStagingDatabase(ref: string, connectionString: string) {
  if (
    !/^[a-z0-9]{20}$/.test(ref) ||
    protectedProjects.has(createHash("sha256").update(ref).digest("hex"))
  )
    fail();
  const db = URL.parse(connectionString);
  if (
    !db ||
    !["postgres:", "postgresql:"].includes(db.protocol) ||
    db.pathname !== "/postgres" ||
    (db.port && db.port !== "5432") ||
    db.hash ||
    (db.hostname !== "db." + ref + ".supabase.co" &&
      !(
        db.hostname.endsWith(".pooler.supabase.com") &&
        db.username === "postgres." + ref
      ))
  )
    fail();
}

export function checkStagingTarget(env: NodeJS.ProcessEnv) {
  if (
    env.ORIGINS_ENV !== "staging" &&
    env.RAILWAY_ENVIRONMENT_NAME !== "staging"
  )
    return;
  const ref = env.STAGING_SUPABASE_REF;
  if (
    !ref ||
    env.SUPABASE_URL !== "https://" + ref + ".supabase.co" ||
    env.NODE_ENV !== "production" ||
    env.DATABASE_SSL !== "true" ||
    !env.SUPABASE_SERVICE_ROLE_KEY ||
    !env.DATABASE_URL
  )
    fail();
  checkStagingDatabase(ref, env.DATABASE_URL);
}

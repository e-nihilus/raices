import { readFileSync, readdirSync } from "node:fs";
const dir = new URL("../../supabase/migrations/", import.meta.url);

// First installation only. Incremental upgrades use the normal migration history.
export async function initializeEmptyProject(query, execute) {
  const files = readdirSync(dir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort();
  if (!files.length) throw Error("Faltan migraciones");
  await query("BEGIN");
  try {
    await query("SET LOCAL lock_timeout='5s'");
    await query("SET LOCAL statement_timeout='60s'");
    await query("SELECT pg_advisory_xact_lock(70610309)");
    const {
      rows: [state],
    } = await query(`SELECT
      EXISTS(SELECT 1 FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p','v','m','f','S')) OR
      EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM storage.buckets) OR
      EXISTS(SELECT 1 FROM storage.objects) AS occupied`);
    if (state.occupied !== false) throw Error("El proyecto debe estar vacío");
    for (const name of files) {
      const sql = readFileSync(new URL(name, dir), "utf8");
      if (/^\s*(BEGIN\s*;|COMMIT\b|ROLLBACK\b)/im.test(sql))
        throw Error("Transacción independiente en " + name);
      await execute(sql);
    }
    const {
      rows: [result],
    } = await query(`SELECT
      (SELECT count(*) FROM pg_tables WHERE schemaname='public' AND NOT rowsecurity) AS unprotected,
      (SELECT count(*) FROM storage.buckets WHERE id IN ('family-audio','family-documents') AND public=false) AS buckets,
      (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='account_preferences' AND column_name IN ('ai_consent','ai_consent_at')) AS consent`);
    if (
      Number(result.unprotected) !== 0 ||
      Number(result.buckets) !== 2 ||
      Number(result.consent) !== 2
    )
      throw Error("Esquema incompleto");
    await query("COMMIT");
    return files;
  } catch (error) {
    await query("ROLLBACK");
    throw error;
  }
}

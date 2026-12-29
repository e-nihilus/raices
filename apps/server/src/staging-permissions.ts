import type { Client } from "pg";

// Use a dedicated connection. Never leave a role or test identity active.
export async function checkPermissions(
  client: Pick<Client, "query">,
  users: string[],
  families: string[],
) {
  if (
    users.length !== 2 ||
    families.length !== 2 ||
    users[0] === users[1] ||
    families[0] === families[1]
  )
    throw Error("Se necesitan dos familias distintas");
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    await client.query("SET LOCAL statement_timeout = '10s'");
    const { rows } = await client.query(`
      SELECT bucket.id FROM storage.buckets bucket
      WHERE bucket.id IN ('family-audio','family-documents') AND bucket.public=false`);
    if (rows.length !== 2) throw Error();
    const tables = [
      "app_users",
      "account_preferences",
      "app_sessions",
      "app_family_members",
      "documents",
      "session_revocations",
      "ai_reservations",
      "processing_jobs",
      "deletion_receipts",
    ];
    const consent = await client.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='account_preferences' AND column_name IN ('ai_consent','ai_consent_at')",
    );
    if (consent.rowCount !== 2) throw Error();
    const permissions = await client.query(
      `
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=ANY($1::text[]) AND c.relrowsecurity
      AND NOT EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated']) AS r(name)
        WHERE has_table_privilege(r.name::name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(r.name::name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))`,
      [tables],
    );
    if (permissions.rows.length !== tables.length) throw Error();
    for (const [i, family] of families.entries()) {
      // Both positive controls must exist before testing restricted roles.
      const fixtures = await client.query(
        `
        SELECT 1 FROM public.family_members m
        JOIN public.conversations c ON c.family_id=m.family_id
        JOIN storage.objects a ON a.name=c.audio_path AND a.bucket_id='family-audio'
        JOIN public.documents d ON d.family_id=m.family_id
        JOIN storage.objects f ON f.name=d.storage_path AND f.bucket_id='family-documents'
        WHERE m.family_id=$1 AND m.user_id=$2::uuid AND split_part(a.name,'/',1)=$1
          AND split_part(f.name,'/',1)=$1 LIMIT 1`,
        [family, users[i]],
      );
      if (!fixtures.rowCount) throw Error();
    }
    await client.query("SET LOCAL ROLE anon");
    const anonymous = await client.query(`SELECT
      has_table_privilege('public.families','SELECT') OR has_table_privilege('public.conversations','SELECT') AS exposed,
      has_table_privilege('storage.objects','SELECT') AS can_list`);
    if (anonymous.rows[0].exposed) throw Error();
    const objects = `SELECT DISTINCT bucket_id, split_part(name,'/',1) AS family
      FROM storage.objects WHERE bucket_id IN ('family-documents','family-audio')
      AND split_part(name,'/',1)=ANY($1::text[])`;
    if (
      anonymous.rows[0].can_list &&
      (await client.query(objects, [families])).rowCount
    )
      throw Error();
    await client.query("RESET ROLE");
    await client.query("SET LOCAL ROLE authenticated");
    for (const [i, user] of users.entries()) {
      await client.query(
        "SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
        [user, JSON.stringify({ sub: user, role: "authenticated" })],
      );
      const visible = await client.query(
        `SELECT DISTINCT family_id FROM public.conversations WHERE family_id=ANY($1::text[])`,
        [families],
      );
      if (visible.rowCount !== 1 || visible.rows[0].family_id !== families[i])
        throw Error();
      const files = await client.query(objects, [families]);
      if (
        files.rowCount !== 1 ||
        files.rows[0].family !== families[i] ||
        files.rows[0].bucket_id !== "family-audio"
      )
        throw Error();
    }
  } finally {
    await client.query("ROLLBACK");
  }
}

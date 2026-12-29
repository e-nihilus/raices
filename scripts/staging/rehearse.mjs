// Disposable PostgreSQL. No network, credentials, .env, or existing database.
import { PGlite } from "@electric-sql/pglite";
import { initializeEmptyProject } from "./schema.mjs";
import assert from "node:assert/strict";
import { checkPermissions } from "../../apps/server/src/staging-permissions.ts";
const db = new PGlite();

const users = [
  "00000000-0000-4000-8000-000000000001",
  "00000000-0000-4000-8000-000000000002",
];
const families = ["demo-a", "demo-b"];
const client = {
  async query(sql, args) {
    const result = await db.query(sql, args);
    return { ...result, rowCount: result.rows.length };
  },
};
try {
  // Emulate only the Supabase objects referenced by the migrations.
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid primary key);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text primary key,name text, public boolean,file_size_limit bigint);
    CREATE TABLE storage.objects(bucket_id text,name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;
    GRANT USAGE ON SCHEMA public,storage,auth TO anon,authenticated;
    GRANT SELECT ON storage.objects TO anon,authenticated;
  `);
  const query = (sql) => db.query(sql);
  const execute = (sql) => db.exec(sql);
  let count = 0;
  await assert.rejects(
    initializeEmptyProject(query, (sql) => {
      if (++count === 3) throw Error("Interrupción simulada");
      return execute(sql);
    }),
    /Interrupción simulada/,
  );
  const files = await initializeEmptyProject(query, execute);
  await assert.rejects(initializeEmptyProject(query, execute), /vacío/);
  const tables = (
    await db.query(
      "SELECT tablename,rowsecurity FROM pg_tables WHERE schemaname='public'",
    )
  ).rows;
  assert.deepEqual(
    tables.filter((table) => !table.rowsecurity),
    [],
  );
  for (const [i, family] of families.entries()) {
    await db.query("INSERT INTO auth.users VALUES($1)", [users[i]]);
    await db.query("INSERT INTO families VALUES($1,$1,'2026')", [family]);
    await db.query("INSERT INTO family_members VALUES($1,$2)", [
      family,
      users[i],
    ]);
    await db.query(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES($1,$1,'Ejemplo','2026','ready',$2,'audio/wav')",
      [family, family + "/test.wav"],
    );
    await db.query(
      "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES($1,$1,'Ejemplo','text','test.txt','text/plain',$2,'2026','ready')",
      [family, family + "/test.txt"],
    );
    await db.query(
      "INSERT INTO storage.objects VALUES('family-audio',$1),('family-documents',$2)",
      [family + "/test.wav", family + "/test.txt"],
    );
  }
  await checkPermissions(client, users, families);
  console.log(
    "Simulación local correcta ·",
    files.length,
    "migraciones ·",
    tables.length,
    "tablas con RLS · dos familias aisladas",
  );
} finally {
  await db.close();
}

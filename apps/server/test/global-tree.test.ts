import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createDatabase } from "../src/db.ts";
import { library, saveExtraction } from "../src/store.ts";
import {
  processRebuild,
  reviewTree,
  forgetTreeSource,
} from "../src/tree-rebuild.ts";
import {
  connect,
  windows,
  type Suggestion,
  type Testimony,
} from "../src/global-tree.ts";

const quoteA = "Mi abuelo materno se llamaba Francisco López.";
const quoteB = "Mi madre, Carmen Ruiz, nació en Granada en 1945.";
const link: Suggestion = {
  from: "Francisco López",
  to: "Carmen Ruiz",
  type: "padre",
  reason: "Eugenio identifica a su abuelo materno y a su madre en dos relatos.",
  citations: [
    { segmentId: "a", quote: quoteA },
    { segmentId: "b", quote: quoteB },
  ],
};
const verify = async () => new Set([0]);

async function fixture(t: TestContext) {
  if (process.env.DATABASE_URL || process.env.SUPABASE_URL)
    throw Error("SQLite only");
  const db = createDatabase(":memory:");
  t.after(() => db.close());
  for (const id of ["f", "other"])
    await db.all(
      "INSERT INTO families(id,name,created_at) VALUES(?,?,'2026')",
      [id, id],
    );
  for (const name of ["Eugenio", "Carmen Ruiz"])
    await db.all("INSERT INTO people(id,name,family_id) VALUES(?,?,'f')", [
      name,
      name,
    ]);
  async function add(id: string, text: string, family = "f") {
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type,keep_audio) VALUES(?,?,?,'2026','extracting','none','audio/mp4',0)",
      [id, family, id],
    );
    await saveExtraction(
      db,
      id,
      [{ id, start: 0, end: 10, text, speaker: "Hablante 1" }],
      {
        summary: "Resumen sin nombres",
        people: [],
        claims: [],
        relationships: [],
        events: [],
      },
    );
    if (family === "f")
      await db.all(
        "INSERT INTO conversation_speakers(conversation_id,speaker,person_id,revision,changed_by) VALUES(?,'Hablante 1','Eugenio',1,'user')",
        [id],
      );
  }
  await add("a", quoteA);
  await add("b", "Texto inicial");
  await db.all("UPDATE segments SET text=? WHERE id='b'", [quoteB]);
  const apply = (id: string, accept = true) =>
    db.transaction((tx) => reviewTree(tx, "f", { id, accept }));
  const run = async () => {
    await processRebuild(db, undefined, async () => [link], verify);
    return reviewTree(db, "f");
  };
  return { db, add, apply, run };
}

test("cada alta cruza la familia completa, usa textos y voces corregidas, y conserva todas las citas tras revisar", async (t) => {
  const { db, add, apply, run } = await fixture(t);
  await add("z", "Privado", "other");
  assert.equal((await reviewTree(db, "f")).pending, 2);
  const seen: Testimony[] = [];
  await processRebuild(
    db,
    undefined,
    async (rows) => {
      seen.push(...rows);
      return [link];
    },
    verify,
  );
  assert.deepEqual(
    seen.map((s) => s.text),
    [quoteA, quoteB],
  );
  assert.ok(seen.every((s) => s.assigned === "Eugenio"));
  assert.equal((await reviewTree(db, "other")).pending, 1);
  const [p] = (await reviewTree(db, "f")).proposals;
  assert.deepEqual(
    p.citations?.map((c) => c.title),
    ["a", "b"],
  );
  assert.equal(p.reason, link.reason);
  assert.equal((await db.all("SELECT * FROM relationships")).length, 0);
  await apply(p.id);
  await assert.rejects(apply(p.id));
  const data = await library(db, "f");
  assert.equal(data.relationships?.length, 1);
  assert.equal(data.people.length, 3);
  assert.deepEqual(
    data.conversations.map((c) => c.claims[0].certainty),
    ["inferred", "inferred"],
  );
  assert.equal(
    (await db.all("SELECT * FROM audio_relationship_citations")).length,
    1,
  );
  await add("c", "Un nuevo testimonio");
  assert.equal((await reviewTree(db, "f")).pending, 3);
  assert.deepEqual((await run()).proposals, []);
});

test("correcciones, parentescos manuales y descartes invalidan incluso la segunda fuente", async (t) => {
  const { db, apply, run, add } = await fixture(t);
  const [p] = (await run()).proposals;
  await db.all("UPDATE segments SET text='Nuevo texto' WHERE id='b'");
  await assert.rejects(apply(p.id));
  await db.all("UPDATE segments SET text=? WHERE id='b'", [quoteB]);
  await db.all(
    "UPDATE conversation_speakers SET person_id=NULL WHERE conversation_id='b'",
  );
  await assert.rejects(apply(p.id));
  await db.all(
    "UPDATE conversation_speakers SET person_id='Eugenio' WHERE conversation_id='b'",
  );
  await db.all(
    "INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES('manual','f','Eugenio','Carmen Ruiz','padre')",
  );
  await assert.rejects(apply(p.id));
  assert.equal(
    (await db.all("SELECT * FROM manual_relationships"))[0].person_a,
    "Eugenio",
  );
  await db.all("DELETE FROM manual_relationships");
  await apply(p.id, false);
  await add("c", "Más datos");
  assert.deepEqual((await run()).proposals, []);
  assert.equal((await db.all("SELECT * FROM claims")).length, 0);
});

test("un trabajo sustituido no publica resultados y borrar la fuente secundaria elimina las citas pendientes", async (t) => {
  const { db, add, run } = await fixture(t);
  await processRebuild(
    db,
    undefined,
    async () => {
      await add("c", "Una tercera entrevista");
      return [link];
    },
    verify,
  );
  assert.equal((await reviewTree(db, "f")).pending, 3);
  assert.equal((await run()).proposals.length, 1);
  await db.transaction(async (tx) => {
    await forgetTreeSource(tx, "f", "b");
    await tx.all("DELETE FROM conversations WHERE id='b'");
  });
  assert.deepEqual((await reviewTree(db, "f")).proposals, []);
  assert.equal(
    (await db.all("SELECT * FROM tree_rebuilds WHERE proposals<>'[]'")).length,
    0,
  );
});

test("el cruce rechaza citas inventadas, una sola conversación y propuestas sin verificación", async () => {
  const rows: Testimony[] = link.citations.map((c) => ({
    id: c.segmentId,
    conversationId: c.segmentId,
    text: c.quote,
    start: 0,
    end: 5,
    speaker: null,
    assigned: "Eugenio",
  }));
  const forged = {
    ...link,
    citations: [
      link.citations[0],
      { segmentId: "b", quote: "Texto inventado" },
    ],
  };
  const single = { ...link, citations: [link.citations[0], link.citations[0]] };
  const valid = await connect(
    rows,
    [],
    [],
    async () => [forged, single, link],
    async (items) => {
      assert.deepEqual(items, [link]);
      return new Set<number>();
    },
  );
  assert.deepEqual(valid, []);
  const blocks = [
    ...windows([...rows, { ...rows[0], id: "c", conversationId: "c" }], 1),
  ];
  assert.deepEqual(
    blocks.map((b) => b.map((s) => s.id).join("")),
    ["ab", "ac", "bc"],
  );
});

test("el cliente de IA cruza las conversaciones y verifica sin dar por buena la primera respuesta", async (t) => {
  const { db } = await fixture(t);
  await db.all(
    "INSERT INTO app_users VALUES('f','fixture','fixture','test','2026')",
  );
  await db.all(
    "INSERT INTO account_preferences(user_id,ai_consent) VALUES('f','v1')",
  );
  const original = globalThis.fetch,
    key = process.env.OPENAI_API_KEY;
  t.after(() => {
    globalThis.fetch = original;
    if (key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = key;
  });
  process.env.OPENAI_API_KEY = "test";
  const requests: string[] = [];
  globalThis.fetch = async (_, init) => {
    const body = JSON.parse(String(init?.body));
    const task = body.text.format.name;
    requests.push(task);
    const input = JSON.parse(body.input);
    assert.equal(body.store, false);
    assert.deepEqual(
      input.segments.map((s: Testimony) => s.text),
      [quoteA, quoteB],
    );
    if (task === "verified_connections")
      assert.equal(input.items[0].reason, undefined);
    const result =
      task === "family_connections"
        ? { suggestions: [link] }
        : { supported: [0] };
    return Response.json({
      id: "resp",
      object: "response",
      status: "completed",
      output: [
        {
          id: "msg",
          type: "message",
          role: "assistant",
          status: "completed",
          content: [
            {
              type: "output_text",
              text: JSON.stringify(result),
              annotations: [],
            },
          ],
        },
      ],
    });
  };
  await processRebuild(db);
  assert.deepEqual(requests, ["family_connections", "verified_connections"]);
  assert.equal((await reviewTree(db, "f")).proposals.length, 1);
});

test("una reconstrucción con plazo vencido se recupera sin publicar dos veces", async (t) => {
  const { db, run } = await fixture(t);
  await db.all(
    "UPDATE tree_rebuilds SET status='running',lease_until='2999-01-01T00:00:00.000Z'",
  );
  assert.equal(
    await processRebuild(db, undefined, async () => [link], verify),
    false,
  );
  await db.all(
    "UPDATE tree_rebuilds SET lease_until='2000-01-01T00:00:00.000Z'",
  );
  const result = await run();
  assert.equal(result.pending, 0);
  assert.equal(result.failed, 0);
  assert.equal(result.proposals.length, 1);
  assert.equal(
    await processRebuild(db, undefined, async () => [link], verify),
    false,
  );
  assert.deepEqual((await reviewTree(db, "f")).proposals, result.proposals);
  assert.deepEqual(await db.all("SELECT id FROM claims"), []);
});

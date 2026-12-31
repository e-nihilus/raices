import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { indexIdentityChoices, type Person } from "@raices/shared";
import { seedLibrary } from "../../../scripts/benchmark/library.ts";
import { createDatabase, type Sql } from "../src/db.ts";
import { library } from "../src/store.ts";

test("los candidatos conservan el orden, los apodos y las coincidencias explícitas sin duplicados", () => {
  const people: Person[] = [
    "Fran",
    "Paco",
    "Francisco",
    "Álex Pérez",
    "Alejandra",
    "Alejandro",
  ].map((name, i) => ({
    id: String(i),
    name,
    aliases: [],
    candidateIds: [],
  }));
  const choices = indexIdentityChoices(people);
  assert.deepEqual(choices(people[2]), [people[0], people[1]]);
  assert.deepEqual(choices(people[1]), [people[2]]);
  assert.deepEqual(choices(people[4]), [people[3]]);
  assert.deepEqual(
    choices({ ...people[3], candidateIds: ["5", "oculto", "0"] }),
    [people[0], people[4], people[5]],
  );
});

test("la biblioteca agrupa por familia, tipo y origen con consultas independientes del volumen", async () => {
  assert(!process.env.DATABASE_URL);
  const counts: number[] = [];
  for (const size of ["small", "medium"] as const) {
    const dir = mkdtempSync(join(tmpdir(), "origins-groups-"));
    const db = createDatabase(":memory:");
    try {
      const { user, volume } = await seedLibrary(db, dir, size);
      const [{ id: family }] = await db.all("SELECT id FROM families");
      await db.all(
        "INSERT INTO families(id,name,created_at) VALUES('other','Otra','2026')",
      );
      await db.all(
        "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES('foreign','other','Privado','2026','ready','a','audio/wav')",
      );
      await db.all(
        "INSERT INTO segments(id,conversation_id,start_time,end_time,text) VALUES('secret','foreign',0,1,'Texto privado')",
      );
      // Reuse audio event IDs in the independent document tables.
      await db.all(`INSERT INTO document_events(id,document_id,description,type,year,certainty)
        SELECT e.id,d.id,'Documento','other',1900,'confirmed' FROM documents d
        JOIN conversations c ON c.created_at=d.created_at JOIN events e ON e.conversation_id=c.id`);
      await db.all(`INSERT INTO document_event_claims(event_id,claim_id)
        SELECT e.id,c.id FROM document_events e JOIN document_claims c ON c.document_id=e.document_id`);
      await db.all(`INSERT INTO document_event_people(event_id,person_id)
        SELECT e.id,p.person_id FROM document_events e JOIN document_people p ON p.document_id=e.document_id`);
      await db.all(`INSERT INTO conversation_speakers(conversation_id,speaker,person_id,revision,changed_by)
        SELECT conversation_id,'Voz 1',person_id,1,'test' FROM conversation_participants`);
      let queries = 0;
      const counted = (sql: Sql): Sql => ({
        all: (query, params) => {
          queries++;
          return sql.all(query, params);
        },
        transaction: (work) => sql.transaction((tx) => work(counted(tx))),
        close: () => sql.close(),
      });
      const result = await library(counted(db), family, user);
      counts.push(queries);
      assert.equal(result.conversations.length, volume.memories);
      assert.equal(result.documents?.length, volume.documents);
      assert.equal(JSON.stringify(result).includes("Texto privado"), false);
      for (const doc of result.documents!) {
        const event = doc.events[0];
        assert.deepEqual(event.claimIds, [doc.claims[0].id]);
        assert.deepEqual(event.personIds, doc.personIds);
        assert(doc.originalText && doc.originalText !== doc.text);
        const audio = result.conversations.find(
          (c) => c.events[0].id === event.id,
        )!;
        assert.deepEqual(audio.events[0].claimIds, [audio.claims[0].id]);
        assert.equal(audio.speakers?.[0].personId, audio.participantIds?.[0]);
        assert.equal(audio.media?.canEdit, true);
        assert.deepEqual(
          audio.segments.map((s) => s.start),
          audio.segments.map((s) => s.start).sort((a, b) => a - b),
        );
      }
      const other = await library(db, "other");
      assert.equal(other.conversations[0].segments[0].text, "Texto privado");
      assert.deepEqual(other.documents, []);
    } finally {
      await db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }
  assert.equal(counts[0], counts[1]);
  assert(counts[1] <= 98);
});

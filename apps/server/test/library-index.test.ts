import test from "node:test";
import assert from "node:assert/strict";
import type { Library } from "@raices/shared";
import { createDatabase } from "../src/db.ts";
import { library, mergePeople } from "../src/store.ts";
import { createLibrarySync } from "../src/library-sync.ts";
import {
  createLibraryReader,
  libraryIndex,
} from "../../mobile/src/lib/library-index.ts";
import {
  applySync,
  offlineRequest,
  type CachedLibrary,
} from "../../mobile/src/lib/library-sync.ts";
import { familyRoute } from "../../mobile/src/lib/family-route.ts";

const empty: Library = {
  people: [],
  conversations: [],
  documents: [],
  relationships: [],
};

test("los índices pertenecen a la cuenta y a la versión de la biblioteca", () => {
  const read = createLibraryReader();
  const data = {
    ...empty,
    people: ["a", "b"].map((id) => ({
      id,
      name: "Ana",
      aliases: [],
      candidateIds: [],
    })),
  };
  const first = read("A", data);
  assert.strictEqual(first, read("A", data));
  assert.strictEqual(first.people, read("A", data).people);
  assert(first.duplicateNames.has("Ana"));
  const changed = read("A", {
    ...data,
    people: [{ ...data.people[0], name: "Bea" }],
  });
  assert(!changed.duplicateNames.has("Ana"));
  assert.equal(changed.people.get("a")?.name, "Bea");
  assert(!changed.people.has("b"));
  assert.equal(first.people.get("a")?.name, "Ana");
  assert.notStrictEqual(read("B", data).people, first.people);
  assert.equal(read(null, empty).people.size, 0);
  assert.notStrictEqual(read("A", data), first);
  assert.deepEqual(Object.keys(data), Object.keys(empty));
});

test("la fusión incremental mantiene personas, relaciones y fuentes iguales a una lectura completa", async (t) => {
  assert(!process.env.DATABASE_URL);
  const db = createDatabase(":memory:");
  t.after(() => db.close());
  await db.all("INSERT INTO families VALUES('f','Familia','2026')");
  for (const id of ["a", "b", "c"])
    await db.all("INSERT INTO people(id,family_id,name) VALUES(?,'f',?)", [
      id,
      id,
    ]);
  await db.all(
    "INSERT INTO manual_relationships VALUES('r','f','a','c','progenitor')",
  );
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES('same','f','Audio','2026','ready','file','audio/wav')",
  );
  await db.all(
    "INSERT INTO segments(id,conversation_id,start_time,end_time,text) VALUES('s','same',0,1,'Texto oral')",
  );
  await db.all(
    "INSERT INTO claims VALUES('x','same','a','s','Texto oral','Historia','confirmed')",
  );
  await db.all(
    "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES('same','f','Carta','other','a.txt','text/plain','file','2026','ready')",
  );
  await db.all(
    "INSERT INTO document_claims VALUES('x','same','a','Texto escrito','Historia','confirmed')",
  );
  const sync = createLibrarySync();
  const read = createLibraryReader();
  let copy: CachedLibrary = empty;
  async function update() {
    const remote = await library(db, "f");
    const result = sync("f", "u", remote, offlineRequest(copy));
    assert(result.type === "full" || result.type === "delta");
    copy = applySync(copy, result, "now", read("u", copy));
    const { syncedAt, syncRevision, ...content } = copy;
    assert.deepEqual(
      JSON.parse(JSON.stringify(content)),
      JSON.parse(JSON.stringify(remote)),
    );
    const index = read("u", copy);
    for (const person of copy.people) {
      assert.deepEqual(
        index.linksFor(person.id),
        copy.relationships!.filter(
          (r) => r.fromId === person.id || r.toId === person.id,
        ),
      );
    }
    return index;
  }
  const first = await update();
  const audio = first.conversations.get("same")!;
  const doc = first.documents.get("same")!;
  assert.equal(first.claims(audio).get("x")?.quote, "Texto oral");
  assert.equal(first.claims(doc).get("x")?.quote, "Texto escrito");
  assert.strictEqual(first.segments(audio), first.segments(audio));
  assert.equal(familyRoute(copy, "a", "c", first).length, 1);
  await mergePeople(db, "f", "a", "b");
  const merged = await update();
  assert(!merged.people.has("a"));
  assert.equal(merged.linksFor("a").length, 0);
  assert.equal(merged.linksFor("b")[0].toId, "c");
  assert.equal(familyRoute(copy, "c", "b", merged).length, 1);
  for (const source of [
    merged.conversations.get("same")!,
    merged.documents.get("same")!,
  ]) {
    assert.equal(merged.claims(source).get("x")?.personId, "b");
  }
  const previous = copy.conversations;
  await db.all("UPDATE people SET name='Beatriz' WHERE id='b'");
  const renamed = await update();
  assert.equal(renamed.people.get("b")?.name, "Beatriz");
  assert.strictEqual(copy.conversations, previous);
  await db.all("DELETE FROM conversations WHERE id='same'");
  await db.all("DELETE FROM people WHERE id='c'");
  const removed = await update();
  assert.equal(removed.conversations.size, 0);
  assert.equal(removed.documents.size, 1);
  assert.equal(removed.relationships.size, 0);
  assert.equal(removed.linksFor("b").length, 0);
  assert.deepEqual(familyRoute(copy, "b", "c", removed), []);
  assert.equal(first.claims(audio).get("x")?.personId, "a");
});

test("las citas respetan el orden de la fuente y los vínculos conservan su orden original", () => {
  const memory = { id: "m", claims: [{ id: "b" }, { id: "a" }], segments: [] };
  const data = {
    ...empty,
    conversations: [memory],
    relationships: ["a", "b", "a"].map((claimId, i) => ({
      id: String(i),
      claimId,
      fromId: "a",
      toId: i === 1 ? "a" : "b",
      type: "progenitor",
    })),
  } as unknown as Library;
  const index = libraryIndex(data);
  const item = data.conversations[0];
  assert.equal(index.firstClaim(item, ["a", "b"])?.id, "b");
  assert.equal(index.firstClaim(item, ["absent"]), undefined);
  assert.deepEqual(index.linksForClaims(item), data.relationships);
  assert.deepEqual(index.linksFor("a"), data.relationships);
});

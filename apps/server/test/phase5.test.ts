import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID as uuid } from "node:crypto";
import {
  familyGraph,
  explicitVariant,
  checkVoiceBatch,
  familyLinkError,
  identityIndex,
  type Library,
  type Person,
  type Relationship,
  type FamilyEvent,
} from "@raices/shared";
import {
  realMapLayout,
  realFamilySegments,
} from "../../mobile/src/components/family-layout.ts";
import { treePaths } from "../../mobile/src/components/tree-paths.ts";
import { kinshipLabels } from "../../mobile/src/components/family-kinship.ts";
import { personArchive } from "../../mobile/src/lib/person-archive.ts";
import { candidatesFor } from "../../mobile/src/lib/archive-search.ts";
import { createDatabase } from "../src/db.ts";
import {
  ensureFamily,
  library,
  mergePeople,
  saveExtraction,
} from "../src/store.ts";

const person = (id: string, name = id, aliases: string[] = []): Person => ({
  id,
  name,
  aliases,
  candidateIds: [],
});
const link = (fromId: string, toId: string, type: string): Relationship => ({
  id: uuid(),
  fromId,
  toId,
  type,
  claimId: "",
});
test("los hijos de distintas relaciones conservan su filiación, sin corazones para exparejas", () => {
  const people = [
    "Francisco",
    "Julia",
    "Estrella",
    "Luna",
    "Leo",
    "Eva",
    "Paz",
    "Sol",
  ].map((id) => person(id));
  const links = [
    link("Francisco", "Julia", "pareja"),
    link("Francisco", "Luna", "padre"),
    link("Estrella", "Luna", "madre"),
    link("Francisco", "Paz", "expareja"),
    link("Paz", "Leo", "madre"),
    link("Francisco", "Leo", "padre"),
    link("Leo", "Luna", "medio hermano"),
    link("Julia", "Eva", "madre adoptiva"),
    link("Sol", "Eva", "media hermana"),
  ];
  const graph = familyGraph(people, links);
  assert.deepEqual(
    graph.parentsByChild.get("Luna"),
    new Set(["Francisco", "Estrella"]),
  );
  assert.deepEqual(
    graph.parentsByChild.get("Leo"),
    new Set(["Francisco", "Paz"]),
  );
  assert.deepEqual(graph.parentsByChild.get("Eva"), new Set(["Julia"]));
  assert.equal(graph.parentsByChild.has("Sol"), false);
  assert.deepEqual(graph.partners, [["Francisco", "Julia"]]);
  assert.deepEqual(graph.formerPartners, [["Francisco", "Paz"]]);
  assert.ok(familyLinkError(links, link("Eva", "Julia", "padre adoptivo")));
  const half = [
    link("a", "b", "media hermana"),
    link("p", "a", "padre"),
    link("p", "b", "padre"),
    link("m", "a", "madre"),
  ];
  assert.ok(familyLinkError(half, link("m", "b", "madre")));
  assert.equal(kinshipLabels("Francisco", links, graph).get("Paz"), "expareja");
  assert.equal(kinshipLabels("Luna", links, graph).get("Leo"), "medio hermano");
  for (const compact of [false, true]) {
    const { positions } = realMapLayout(people, graph, compact);
    const paths = treePaths(realFamilySegments(graph, positions));
    assert.ok(paths.former);
    assert.equal(paths.markers.filter(m=>m.icon==="broken").length, 1);
    assert.equal(paths.markers.filter(m=>m.icon==="heart").length, 1);
    assert.equal(
      paths.markers.find(m=>m.icon==="heart")?.x,
      (positions.Francisco.x + positions.Julia.x) / 2,
    );
    assert.ok(positions.Luna.y > positions.Francisco.y);
  }
});

test("homónimos ordenados por apodo, contexto, años de nacimiento, pareja y descendencia", () => {
  const p = person("p", "Alba Ruiz", ["Ali"]);
  const people = ["a", "b", "c", "d"].map((id) =>
    person(id, "Alba Ruiz", id === "b" ? ["Ali"] : []),
  );
  const links = [link("b", "j", "pareja"), link("b", "s", "madre")];
  const events: FamilyEvent[] = ["p", "b", "a"].map((id) => ({
    id,
    conversationId: "c",
    personIds: [id],
    type: "nacimiento",
    description: "Nacimiento",
    place: "Jaén",
    year: id === "a" ? 1930 : 1970,
    certainty: "pending",
    claimIds: [],
  }));
  const data: Library = {
    relationships: links,
    people: [
      ...people,
      person("s", "Eva"),
      person("j", "Juan"),
      person("f", "Francisco"),
    ],
    conversations: [
      {
        id: "c",
        title: "Historia",
        duration: 20,
        status: "ready",
        createdAt: "",
        segments: [],
        events,
        claims: [],
        bookmarks: [],
        summary: "",
        error: null,
      },
    ],
  };
  const rank = identityIndex(data);
  p.matches = rank(p, [link("p", "j", "pareja"), link("p", "s", "madre")]);
  assert.equal(p.matches[0].id, "b");
  for (const clue of [
    "Apodo",
    "Apellidos",
    "Edad",
    "Lugar",
    "pareja de Juan",
    "madre de Eva",
  ])
    assert.ok(p.matches[0].reason.includes(clue));
  assert.ok(
    p.matches
      .find((m) => m.id === "a")
      ?.conflicts?.some((c) => c.includes("nacimiento")),
  );
  assert.equal(candidatesFor(p, data.people, "").length, 3);
  assert.equal(candidatesFor(p, data.people, "", true).length, 4);
  assert.equal(candidatesFor(p, data.people, "Francisco")[0].id, "f");
  assert.equal(
    rank(person("other", "Vera"), [link("other", "j", "pareja")]).length,
    0,
  );
});

test("la fusión conserva las fuentes y permite navegar desde ambos extremos sin incluir datos ajenos", async () => {
  const db = createDatabase(":memory:");
  try {
    const f = await ensureFamily(db, "archive");
    const [source, target, child, extra, c, s, cl, event, d, dc, de] =
      Array.from({ length: 11 }, () => uuid());
    for (const [id, name] of [
      [source, "Fran"],
      [target, "Francisco"],
      [child, "Luna"],
      [extra, "Julia"],
    ])
      await db.all("INSERT INTO people(id,name,family_id) VALUES(?,?,?)", [
        id,
        name,
        f,
      ]);
    const q = "Fran es padre de Luna.";
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Recuerdo','2020','ready','local','audio/mpeg')",
      [c, f],
    );
    await db.all("INSERT INTO segments VALUES (?,?,0,5,?,'A')", [s, c, q]);
    await db.all("INSERT INTO claims VALUES(?,?,?,?,?,?,'confirmed')", [
      cl,
      c,
      source,
      s,
      q,
      q,
    ]);
    await db.all("INSERT INTO relationships VALUES(?,?,?,?,?,?)", [
      uuid(),
      f,
      source,
      child,
      "padre",
      cl,
    ]);
    await db.all(
      "INSERT INTO conversation_speakers VALUES(?,'A',?,1,'archive')",
      [c, source],
    );
    await db.all(
      "INSERT INTO events VALUES(?,?,'Reunión','otro',2001,NULL,'pending')",
      [event, c],
    );
    await db.all("INSERT INTO event_people VALUES(?,?)", [event, source]);
    await db.all("INSERT INTO event_claims VALUES(?,?)", [event, cl]);
    await db.all(
      "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status,extracted_text) VALUES (?,?,'Acta','other','a','text/plain','a','2020','ready',?)",
      [d, f, q],
    );
    await db.all("INSERT INTO document_people VALUES(?,?),(?,?)", [
      d,
      source,
      d,
      target,
    ]);
    await db.all("INSERT INTO document_claims VALUES(?,?,NULL,?,?,'pending')", [
      dc,
      d,
      q,
      q,
    ]);
    await db.all("INSERT INTO document_relationships VALUES(?,?,?,?,?,?,?)", [
      uuid(),
      d,
      f,
      source,
      child,
      "padre",
      dc,
    ]);
    await db.all(
      "INSERT INTO document_events VALUES(?,?,'Historia','otro',1990,NULL,'pending')",
      [de, d],
    );
    await db.all("INSERT INTO document_event_people VALUES(?,?)", [de, child]);
    await db.all("INSERT INTO document_event_claims VALUES(?,?)", [de, dc]);
    const originals = () =>
      Promise.all(
        [
          "source_claims",
          "source_segments",
          "source_documents",
          "source_document_claims",
        ].map((table) => db.all("SELECT * FROM " + table)),
      );
    const before = await originals();
    await assert.rejects(mergePeople(db, f, source, child), /documento/);
    await mergePeople(db, f, source, target);
    assert.deepEqual(await originals(), before);
    const data = await library(db, f);
    assert.equal(
      data.people.some((p) => p.id === source),
      false,
    );
    for (const id of [target, child]) {
      const sources = personArchive(data, person(id));
      assert.equal(sources.length, 2);
      assert.deepEqual(
        sources.flatMap((s) => s.claims.map((x) => x.claim.id)),
        [cl, dc],
      );
      assert.deepEqual(
        sources.flatMap((s) => s.events.map((x) => x.event.id)),
        [event, de],
      );
    }
    assert.deepEqual(
      new Set(personArchive(data, person(target))[0].roles),
      new Set(["narrator", "mentioned", "subject"]),
    );
    assert.deepEqual(personArchive(data, person(child))[0].roles, ["related"]);
    assert.equal(personArchive(data, person(extra)).length, 0);
    assert.equal(data.documents![0].claims[0].certainty, "pending");
  } finally {
    await db.close();
  }
});

test("el mismo nombre con años de nacimiento distintos requiere revisión", async () => {
  const db = createDatabase(":memory:");
  try {
    const f = await ensureFamily(db, "namesakes");
    for (const year of [1920, 1980]) {
      const c = uuid(),
        s = uuid(),
        quote = "Alba Ruiz nació en " + year;
      await db.all(
        "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Recuerdo','2020','extracting','local','audio/mpeg')",
        [c, f],
      );
      await saveExtraction(
        db,
        c,
        [{ id: s, text: quote, start: 0, end: 4, speaker: null }],
        {
          summary: quote,
          people: [{ key: "a", name: "Alba Ruiz", aliases: [] }],
          claims: [
            {
              key: "q",
              quote,
              statement: quote,
              segmentId: s,
              personKey: "a",
              certainty: "pending",
            },
          ],
          events: [
            {
              key: "birth",
              description: quote,
              type: "nacimiento",
              year,
              place: null,
              personKeys: ["a"],
              claimKeys: ["q"],
              certainty: "pending",
            },
          ],
          relationships: [],
        },
      );
    }
    const data = await library(db, f);
    assert.equal(data.people.length, 1);
    const pending = data.conversations.flatMap((c) => c.pendingPeople ?? []);
    assert.equal(pending.length, 1);
    assert.ok(pending[0].matches![0].conflicts?.length);
    assert.equal(data.conversations.flatMap((c) => c.claims).length, 2);
  } finally {
    await db.close();
  }
});

test("el dictado conserva los matices y no convierte una expareja en pareja actual", () => {
  assert.ok(explicitVariant("expareja", "Fue mi expareja."));
  assert.ok(!explicitVariant("pareja", "Fue mi pareja anterior."));
  assert.ok(!explicitVariant("hermano", "Es mi medio hermano."));
  assert.ok(!explicitVariant("madre adoptiva", "Es mi madre."));
  const first = uuid(),
    second = uuid();
  const result = checkVoiceBatch([person(first), person(second)], [], {
    id: uuid(),
    people: [],
    links: [{ fromId: first, toId: second, type: "expareja" }],
  });
  assert.ok(!result);
});

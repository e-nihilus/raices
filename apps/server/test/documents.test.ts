import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDatabase } from "../src/db.ts";
import { ensureFamily, library, mergePeople } from "../src/store.ts";
import { extractDocumentFacts } from "../src/document-ai.ts";
import {
  confirmDocumentClaim,
  linkDocumentPerson,
  processNextDocument,
  validDocumentFile,
} from "../src/documents.ts";
import type { Extraction } from "@raices/shared";

const documentText =
  "Pepe García López, nacido en Jaén en 1930, hijo de Juan García Ruiz.";
const extraction: Extraction = {
  summary: "Pepe García López es hijo de Juan García Ruiz.",
  people: [
    { key: "pepe", name: "Pepe García López", aliases: [] },
    { key: "juan", name: "Juan García Ruiz", aliases: [] },
  ],
  claims: [
    {
      key: "parentesco",
      personKey: "pepe",
      segmentId: "document-text",
      quote: documentText,
      statement: "Pepe García López es hijo de Juan García Ruiz.",
      certainty: "pending",
    },
  ],
  relationships: [
    { fromKey: "pepe", toKey: "juan", type: "hijo", claimKey: "parentesco" },
  ],
  events: [
    {
      key: "e1",
      description: "Nacimiento de Pepe García López",
      type: "nacimiento",
      year: 1930,
      place: "Jaén",
      certainty: "pending",
      personKeys: ["pepe"],
      claimKeys: ["parentesco"],
    },
  ],
};
async function enqueue(db: ReturnType<typeof createDatabase>, family: string) {
  const id = randomUUID();
  await db.all(
    "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at) VALUES(?,?,?,?,?,?,?,?)",
    [
      id,
      family,
      "Partida",
      "Documento oficial",
      "partida.pdf",
      "application/pdf",
      `${family}/${id}`,
      new Date().toISOString(),
    ],
  );
  await db.all(
    "INSERT INTO document_processing_jobs(id,document_id,available_at) VALUES(?,?,?)",
    [randomUUID(), id, new Date().toISOString()],
  );
  return id;
}
const providers = {
  readDocumentFile: async () => Buffer.from("%PDF-fixture"),
  readDocumentText: async () => documentText,
  extractDocumentFacts: async () => extraction,
};

test("analiza un documento, conserva la cita y enlaza apellidos completos sin duplicar personas", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "user");
    await enqueue(db, family);
    assert.equal(await processNextDocument(db, providers), true);
    const first = await library(db, family);
    assert.equal(first.documents?.[0].status, "ready");
    assert.equal(first.documents?.[0].claims[0].quote, documentText);
    assert.equal(
      first.documents?.[0].relationships[0].sourceDocumentId,
      first.documents?.[0].id,
    );
    assert.equal(first.documents?.[0].events[0].year, 1930);
    assert.equal(first.documents?.[0].events[0].personIds.length, 1);
    assert.equal(first.relationships?.length, 0);
    assert.equal(first.people.length, 0);
    assert.equal(first.documents?.[0].people?.length, 2);
    await db.all(
      "UPDATE document_claims SET certainty='confirmed' WHERE id=?",
      [first.documents![0].claims[0].id],
    );
    assert.equal((await library(db, family)).people.length, 2);
    assert.equal((await library(db, family)).relationships?.length, 1);
    await enqueue(db, family);
    await processNextDocument(db, providers);
    assert.equal((await library(db, family)).people.length, 2);
    assert.equal(
      (await db.all("SELECT * FROM document_relationships")).length,
      2,
    );
  } finally {
    await db.close();
  }
});
test("fusionar personas conserva las citas y vínculos documentales", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "user");
    await enqueue(db, family);
    await processNextDocument(db, providers);
    const original = (await library(db, family)).documents![0].people!;
    const source = randomUUID();
    await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?)", [
      source,
      family,
      "Pepe",
    ]);
    const target = original.find((p) => p.name === "Pepe García López")!.id;
    await db.all(
      "INSERT INTO document_people(document_id,person_id) VALUES(?,?)",
      [(await library(db, family)).documents![0].id, source],
    );
    await mergePeople(db, family, source, target);
    const doc = (await library(db, family)).documents![0];
    assert.equal(doc.personIds.filter((id) => id === target).length, 1);
    assert.equal(doc.claims.length, 1);
  } finally {
    await db.close();
  }
});
test("recupera una extracción archivada como propuesta sin añadirla al árbol", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "archive-user");
    const id = await enqueue(db, family);
    await processNextDocument(db, providers);
    const payload: Record<string, unknown> = {};
    for (const [table, query] of Object.entries({
      people:
        "SELECT p.* FROM people p JOIN document_people dp ON dp.person_id=p.id WHERE dp.document_id=?",
      document_people: "SELECT * FROM document_people WHERE document_id=?",
      document_claims: "SELECT * FROM document_claims WHERE document_id=?",
      document_relationships:
        "SELECT * FROM document_relationships WHERE document_id=?",
      document_events: "SELECT * FROM document_events WHERE document_id=?",
      document_event_people:
        "SELECT ep.* FROM document_event_people ep JOIN document_events e ON e.id=ep.event_id WHERE e.document_id=?",
      document_event_claims:
        "SELECT ec.* FROM document_event_claims ec JOIN document_events e ON e.id=ec.event_id WHERE e.document_id=?",
    }))
      payload[table] = await db.all(query, [id]);
    await db.all(
      "INSERT INTO document_review_archives(document_id,payload) VALUES(?,?)",
      [id, JSON.stringify(payload)],
    );
    await db.all("DELETE FROM document_events WHERE document_id=?", [id]);
    await db.all("DELETE FROM document_claims WHERE document_id=?", [id]);
    await db.all("DELETE FROM people WHERE family_id=?", [family]);
    const restored = await library(db, family);
    assert.equal(restored.people.length, 0);
    assert.equal(restored.relationships!.length, 0);
    assert.equal(restored.documents![0].people!.length, 2);
    assert.equal(restored.documents![0].claims[0].quote, documentText);
    assert.equal(
      (await db.all("SELECT * FROM document_review_archives")).length,
      0,
    );
  } finally {
    await db.close();
  }
});
test("mismos apellidos con distinto nombre sugieren revisión sin unir identidades", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "user");
    const existing = randomUUID();
    await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?)", [
      existing,
      family,
      "José García López",
    ]);
    await enqueue(db, family);
    await processNextDocument(db, providers);
    const pepe = (await library(db, family)).documents![0].people!.find(
      (p) => p.name === "Pepe García López",
    )!;
    assert.notEqual(pepe.id, existing);
    assert.ok(pepe.candidateIds.includes(existing));
  } finally {
    await db.close();
  }
});
test("rechaza archivos cuyo contenido no coincide con el tipo declarado", () => {
  assert.equal(
    validDocumentFile(Buffer.from("<script>"), "application/pdf"),
    false,
  );
  assert.equal(
    validDocumentFile(Buffer.from("%PDF-1.7"), "application/pdf"),
    true,
  );
});

test("una ficha añadida durante el análisis se reutiliza y las propuestas de otros archivos quedan fuera", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "document-refresh");
    await enqueue(db, family);
    await processNextDocument(db, providers);
    const parent = randomUUID(),
      known = randomUUID();
    await db.all(
      "INSERT INTO people(id,family_id,name) VALUES(?,?,?),(?,?,?)",
      [parent, family, "Juan García Ruiz", known, family, "Rosa Díaz"],
    );
    await db.all("INSERT INTO manual_relationships VALUES(?,?,?,?,?)", [
      randomUUID(),
      family,
      parent,
      known,
      "pareja",
    ]);
    const second = await enqueue(db, family);
    const child = randomUUID();
    await processNextDocument(db, {
      ...providers,
      extractDocumentFacts: async (_text, people, links) => {
        assert.deepEqual(
          new Set(people.map((p) => p.id)),
          new Set([parent, known]),
        );
        assert.deepEqual(
          links.map((r) => r.type),
          ["pareja"],
        );
        await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?)", [
          child,
          family,
          "Pepe García López",
        ]);
        await db.all("INSERT INTO manual_relationships VALUES(?,?,?,?,?)", [
          randomUUID(),
          family,
          parent,
          child,
          "padre",
        ]);
        return extraction;
      },
    });
    const data = await library(db, family);
    const doc = data.documents!.find((d) => d.id === second)!;
    assert.equal(doc.status, "ready");
    assert.deepEqual(new Set(doc.personIds), new Set([parent, child]));
    assert.equal(doc.claims[0].certainty, "pending");
    await confirmDocumentClaim(db, family, doc.id, doc.claims[0].id, []);
    const updated = await library(db, family);
    assert.equal(updated.people.length, 3);
    assert.equal(updated.relationships!.length, 2);
    assert.equal(
      updated.documents!.find((d) => d.id !== second)!.claims[0].certainty,
      "pending",
    );
  } finally {
    await db.close();
  }
});

test("distingue homónimos por la rama y exige revisar la identidad antes de confirmar", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "document-namesakes");
    const father = randomUUID(),
      uncle = randomUUID(),
      son = randomUUID();
    for (const [id, name] of [
      [father, "Juan García Ruiz"],
      [uncle, "Juan García Ruiz"],
      [son, "Pepe García López"],
    ])
      await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?)", [
        id,
        family,
        name,
      ]);
    await db.all("INSERT INTO manual_relationships VALUES(?,?,?,?,?)", [
      randomUUID(),
      family,
      father,
      son,
      "padre",
    ]);
    const docId = await enqueue(db, family);
    await processNextDocument(db, {
      ...providers,
      extractDocumentFacts: async () => ({
        ...extraction,
        events: [{ ...extraction.events[0], personKeys: ["pepe", "juan"] }],
      }),
    });
    const doc = (await library(db, family)).documents![0];
    const proposal = doc.people!.find((p) => p.id !== son)!;
    assert.equal(proposal.matches![0].id, father);
    assert.match(proposal.matches![0].reason, /padre de Pepe/);
    assert.ok(proposal.candidateIds.includes(uncle));
    const claim = doc.claims[0];
    await assert.rejects(
      confirmDocumentClaim(db, family, docId, claim.id, []),
      /coincidencias/,
    );
    assert.equal((await library(db, family)).people.length, 3);
    const otherFamily = await ensureFamily(db, "other-doc");
    const outsider = randomUUID();
    await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?)", [
      outsider,
      otherFamily,
      "Juan García Ruiz",
    ]);
    assert.equal(
      await linkDocumentPerson(db, family, docId, proposal.id, outsider),
      false,
    );
    await assert.rejects(
      linkDocumentPerson(db, family, docId, proposal.id, son),
      /entre sí/,
    );
    assert.equal(
      await linkDocumentPerson(db, family, docId, proposal.id, father),
      true,
    );
    await assert.rejects(
      confirmDocumentClaim(db, family, docId, claim.id, [], doc.personIds),
      /han cambiado/,
    );
    const reviewed = (await library(db, family)).documents![0];
    assert.deepEqual(
      new Set(reviewed.events[0].personIds),
      new Set([son, father]),
    );
    assert.equal(reviewed.claims[0].quote, documentText);
    assert.equal(reviewed.claims[0].certainty, "pending");
    assert.equal(
      await confirmDocumentClaim(
        db,
        family,
        docId,
        claim.id,
        [],
        [son, father],
      ),
      true,
    );
    assert.equal((await library(db, family)).relationships!.length, 1);
  } finally {
    await db.close();
  }
});

test("impide importar ramas sueltas y resuelve una propuesta solo en su documento", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "document-unconnected");
    const existing = randomUUID();
    await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?)", [
      existing,
      family,
      "José Luis",
    ]);
    const id = await enqueue(db, family);
    await processNextDocument(db, providers);
    const doc = (await library(db, family)).documents![0];
    assert.match(doc.claims[0].reviewReason!, /Vincula primero/);
    await assert.rejects(
      confirmDocumentClaim(db, family, id, doc.claims[0].id, doc.personIds),
      /Vincula primero/,
    );
    const old = await enqueue(db, family);
    const pending = doc.claims[0].personId!;
    await db.all("INSERT INTO document_people VALUES(?,?)", [old, pending]);
    await linkDocumentPerson(db, family, id, pending, existing);
    const state = await library(db, family);
    assert.equal(state.people.length, 1);
    assert.deepEqual(state.documents!.find((d) => d.id === old)!.personIds, [
      pending,
    ]);
    assert.equal(
      state.documents!.find((d) => d.id === id)!.claims[0].personId,
      existing,
    );
    await confirmDocumentClaim(db, family, id, doc.claims[0].id, []);
    const updated = await library(db, family);
    assert.equal(updated.people.length, 2);
    assert.equal(updated.relationships![0].fromId, existing);
    assert.equal(
      updated.people.some((p) => p.id === pending),
      false,
    );
  } finally {
    await db.close();
  }
});

test("omite personas sin cita y relaciones sin evidencia aunque la extracción las dé por confirmadas", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "document-evidence");
    await enqueue(db, family);
    const raw = structuredClone(extraction);
    raw.people.push({ key: "x", name: "Nombre inventado", aliases: [] });
    raw.relationships = [
      { ...raw.relationships[0], type: "pareja" },
      { ...raw.relationships[0], toKey: "x" },
    ];
    raw.claims[0].certainty = "confirmed";
    await processNextDocument(db, {
      ...providers,
      extractDocumentFacts: async () => raw,
    });
    const result = await library(db, family);
    assert.equal(result.people.length, 0);
    assert.equal(result.documents![0].relationships.length, 0);
    assert.equal(result.documents![0].people!.length, 1);
    assert.equal(result.documents![0].claims[0].certainty, "contradictory");
    assert.match(result.documents![0].claims[0].reviewReason!, /insuficientes/);
    const exclusions = result.documents![0].exclusions!;
    assert.equal(exclusions.filter((e) => e.kind === "person").length, 2);
    assert.equal(exclusions.filter((e) => e.kind === "relation").length, 2);
    assert.doesNotMatch(JSON.stringify(result), /Nombre inventado/);
  } finally {
    await db.close();
  }
});

test("una segunda lectura comprueba la dirección del parentesco usando solo la cita", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test";
  const inputs: unknown[] = [];
  globalThis.fetch = async (_, init) => {
    const body = JSON.parse(String(init?.body));
    inputs.push(JSON.parse(body.input));
    const reversed = {
      ...extraction,
      relationships: [
        { ...extraction.relationships[0], fromKey: "juan", toKey: "pepe" },
      ],
    };
    const result = inputs.length === 1 ? reversed : { supported: [] };
    return new Response(
      JSON.stringify({
        id: "resp_test",
        object: "response",
        status: "completed",
        output: [
          {
            type: "message",
            role: "assistant",
            id: "msg_test",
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
      }),
      { headers: { "content-type": "application/json" } },
    );
  };
  try {
    const result = await extractDocumentFacts(
      documentText,
      [{ id: "p", name: "Persona externa", aliases: [], candidateIds: [] }],
      [],
    );
    assert.equal(inputs.length, 2);
    assert.ok(!JSON.stringify(inputs[1]).includes("Persona externa"));
    assert.ok(JSON.stringify(inputs[1]).includes(documentText));
    assert.deepEqual(result.relationships, []);
    assert.deepEqual(result.claims, []);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalKey;
  }
});

test("una rama de tres generaciones solo se incorpora desde la ficha conocida y bajo confirmación", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "document-branch");
    const me = randomUUID();
    await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?)", [
      me,
      family,
      "Germán Pardo Rayo",
    ]);
    const id = await enqueue(db, family);
    const mother = "María del Mar Rayo Matas es madre de Germán Pardo Rayo.";
    const grandmother =
      "Iluminada Matas Cano es madre de María del Mar Rayo Matas.";
    const text = grandmother + " " + mother;
    const branch: Extraction = {
      summary: text,
      events: [],
      people: [
        { key: "abuela", name: "Iluminada Matas Cano", aliases: [] },
        { key: "madre", name: "María del Mar Rayo Matas", aliases: [] },
        { key: "yo", name: "Germán Pardo Rayo", aliases: [] },
      ],
      claims: [
        {
          ...extraction.claims[0],
          key: "a",
          personKey: "abuela",
          quote: grandmother,
          statement: grandmother,
        },
        {
          ...extraction.claims[0],
          key: "m",
          personKey: "madre",
          quote: mother,
          statement: mother,
        },
      ],
      relationships: [
        { fromKey: "abuela", toKey: "madre", type: "madre", claimKey: "a" },
        { fromKey: "madre", toKey: "yo", type: "madre", claimKey: "m" },
      ],
    };
    await processNextDocument(db, {
      ...providers,
      readDocumentText: async () => text,
      extractDocumentFacts: async () => branch,
    });
    const result = await library(db, family);
    assert.deepEqual(
      result.people.map((p) => p.id),
      [me],
    );
    const doc = result.documents![0];
    const first = doc.claims.find((c) => c.quote === mother)!;
    const second = doc.claims.find((c) => c.quote === grandmother)!;
    await assert.rejects(
      confirmDocumentClaim(db, family, id, second.id, []),
      /Vincula primero/,
    );
    await confirmDocumentClaim(db, family, id, first.id, []);
    const intermediate = await library(db, family);
    assert.equal(intermediate.people.length, 2);
    assert.equal(
      intermediate.documents![0].claims.find((c) => c.id === second.id)!
        .reviewReason,
      undefined,
    );
    await confirmDocumentClaim(db, family, id, second.id, []);
    await confirmDocumentClaim(db, family, id, second.id, []);
    const complete = await library(db, family);
    assert.equal(complete.people.length, 3);
    assert.equal(complete.relationships!.length, 2);
    assert.ok(
      complete.relationships!.some(
        (r) => r.fromId === second.personId && r.toId === first.personId,
      ),
    );
  } finally {
    await db.close();
  }
});

test("un fallo al guardar hechos revierte la extracción y reutiliza el texto al reintentar", async (t) => {
  assert(!process.env.DATABASE_URL);
  const db = createDatabase(":memory:");
  t.after(() => db.close());
  const family = await ensureFamily(db, "retry-user");
  const id = await enqueue(db, family);
  let reads = 0,
    analyses = 0;
  const simulated = {
    ...providers,
    readDocumentFile: async () => {
      reads++;
      return providers.readDocumentFile();
    },
    extractDocumentFacts: async () => {
      analyses++;
      return extraction;
    },
  };
  await db.all(
    "CREATE TRIGGER reject_document BEFORE INSERT ON document_events BEGIN SELECT RAISE(ABORT,'fallo al guardar'); END",
  );
  const document = async () =>
    (
      await db.all(
        "SELECT status,extracted_text,storage_path FROM documents WHERE id=?",
        [id],
      )
    )[0];
  const original = await document();
  assert.equal(await processNextDocument(db, simulated), true);
  assert.deepEqual(await db.all("SELECT id FROM people"), []);
  assert.deepEqual(await db.all("SELECT id FROM document_claims"), []);
  const failed = await document();
  assert.equal(failed.status, "queued");
  assert.equal(failed.extracted_text, documentText);
  assert.equal(failed.storage_path, original.storage_path);
  await db.all("DROP TRIGGER reject_document");
  await db.all(
    "UPDATE document_processing_jobs SET available_at='2000-01-01T00:00:00.000Z' WHERE document_id=?",
    [id],
  );
  assert.equal(await processNextDocument(db, simulated), true);
  assert.equal(await processNextDocument(db, simulated), false);
  assert.equal(reads, 1);
  assert.equal(analyses, 2);
  const ready = await document();
  assert.equal(ready.status, "ready");
  assert.equal(ready.storage_path, original.storage_path);
  const result = await library(db, family);
  assert.equal(result.people.length, 0);
  assert.equal(result.documents?.[0].claims.length, 1);
  assert.equal(result.documents?.[0].claims[0].quote, documentText);
});

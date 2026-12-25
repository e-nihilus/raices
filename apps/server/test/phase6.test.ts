import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID as uuid } from "node:crypto";
import {
  documentAudit,
  type Library,
  type InternalEvidence,
  type SourceSearch,
} from "@raices/shared";
import { dailyQuestion } from "../../mobile/src/lib/daily-question.ts";
import { createDatabase } from "../src/db.ts";
import { createApp } from "./legacy-fixture.ts";
import { library, ensureFamily } from "../src/store.ts";
import {
  confirmDocumentClaim,
  linkDocumentPerson,
  saveDocumentExtraction,
} from "../src/documents.ts";

test("la pregunta rota entre identidades, fechas, lugares y parentescos sin dar por cierta una propuesta", () => {
  const family: Library = {
    people: [{ id: "a", name: "Rosa", aliases: [], candidateIds: [] }],
    conversations: [
      {
        id: "c",
        title: "Recuerdo",
        status: "ready",
        summary: "",
        segments: [],
        claims: [],
        bookmarks: [],
        duration: 1,
        createdAt: "",
        error: null,
        pendingPeople: [
          { id: "p", name: "Lucía", aliases: [], candidateIds: [] },
        ],
        pendingLinks: [
          { id: "r", claimId: "q", fromId: "a", toId: "p", type: "madre" },
        ],
        events: [
          {
            id: "e",
            conversationId: "c",
            year: null,
            place: null,
            description: "Mudanza",
            certainty: "pending",
            type: "mudanza",
            personIds: [],
            claimIds: [],
          },
        ],
      },
    ],
  };
  const questions = [0, 1, 2, 3].map((d) => dailyQuestion(family, d));
  assert.match(questions[0], /Lucía/);
  assert.match(questions[1], /año/);
  assert.match(questions[2], /Dónde/);
  assert.match(questions[3], /Rosa y Lucía/);
  assert.ok(!questions[3].includes("madre"));
  family.conversations[0].events[0].certainty = "contradictory";
  assert.ok(!dailyQuestion(family, 1).includes("Mudanza"));
  assert.match(dailyQuestion({ people: [], conversations: [] }, 0), /infancia/);
});

test("revisar, vincular y confirmar dos veces conserva los nombres, las fuentes y los totales", async () => {
  const db = createDatabase(":memory:");
  try {
    const f = await ensureFamily(db, "doc-review"),
      target = uuid(),
      d = uuid(),
      q = "Lola Pérez es madre de Eva Ríos.";
    await db.all(
      "INSERT INTO people(id,name,family_id) VALUES(?,'Dolores Pérez',?)",
      [target, f],
    );
    await db.all(
      "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status,extracted_text) VALUES (?,?,'Control','other','a','text/plain','a','2020','extracting',?)",
      [d, f, q],
    );
    const extract = () =>
      saveDocumentExtraction(db, d, {
        summary: q,
        people: [
          { key: "l", name: "Lola Pérez", aliases: [] },
          { key: "e", name: "Eva Ríos", aliases: [] },
        ],
        claims: [
          {
            key: "q",
            personKey: "l",
            segmentId: "s",
            quote: q,
            statement: q,
            certainty: "pending",
          },
        ],
        relationships: [
          { fromKey: "l", toKey: "e", type: "madre", claimKey: "q" },
        ],
        events: [],
      });
    await extract();
    await extract();
    const audit = async () => {
      const data = await library(db, f);
      return documentAudit(
        data.documents![0],
        data.people,
        data.relationships ?? [],
      );
    };
    const first = await audit();
    assert.equal(first.persons.length, 2);
    assert.equal(first.relations[0].status, "pending");
    const id = first.persons.find((p) => p.label === "Lola Pérez")!.targetId!;
    assert.equal(await linkDocumentPerson(db, f, d, id, target), true);
    assert.equal(await linkDocumentPerson(db, f, d, id, target), false);
    const claim = first.claims[0].id;
    await db.all(
      "INSERT INTO evidence_reviews(id,family_id,document_claim,annotation) VALUES(?,?,?,?)",
      [
        "document:" + claim,
        f,
        claim,
        JSON.stringify({ review: "contradictory" }),
      ],
    );
    await assert.rejects(
      confirmDocumentClaim(db, f, d, claim, []),
      /contradicción/,
    );
    await db.all("DELETE FROM evidence_reviews WHERE document_claim=?", [
      claim,
    ]);
    for (let i = 0; i < 2; i++)
      assert.equal(await confirmDocumentClaim(db, f, d, claim, []), true);
    const final = await audit();
    assert.deepEqual(final, await audit());
    assert.equal(final.persons.length, 2);
    assert.equal(
      final.persons.find((p) => p.label === "Lola Pérez")!.targetId,
      target,
    );
    assert.equal(final.relations[0].status, "incorporated");
    assert.equal((await library(db, f)).people.length, 2);
    assert.equal(
      (
        await db.all("SELECT quote FROM source_document_claims WHERE id=?", [
          claim,
        ])
      )[0].quote,
      q,
    );
  } finally {
    await db.close();
  }
});

test("una cita histórica incompleta no permite incorporar un vínculo aunque la rama ya esté conectada", async () => {
  const db = createDatabase(":memory:");
  try {
    const f = await ensureFamily(db, "legacy"),
      a = uuid(),
      b = uuid(),
      d = uuid(),
      c = uuid(),
      q = "Lola es madre de Eva.";
    await db.all(
      "INSERT INTO people(id,name,family_id) VALUES(?,'Lola',?),(?,'Eva Ríos',?)",
      [a, f, b, f],
    );
    await db.all(
      "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status,extracted_text) VALUES (?,?,'Control','other','a','text/plain','a','2020','ready',?)",
      [d, f, q],
    );
    await db.all("INSERT INTO document_people VALUES(?,?),(?,?)", [d, a, d, b]);
    await db.all("INSERT INTO document_claims VALUES(?,?,NULL,?,?,'pending')", [
      c,
      d,
      q,
      q,
    ]);
    await db.all("INSERT INTO document_relationships VALUES(?,?,?,?,?,?,?)", [
      uuid(),
      d,
      f,
      a,
      b,
      "madre",
      c,
    ]);
    await assert.rejects(
      confirmDocumentClaim(db, f, d, c, []),
      /nombres completos/,
    );
    const data = await library(db, f);
    const audit = documentAudit(data.documents![0], data.people, []);
    assert.ok(audit.relations[0].unverified);
    assert.equal(data.relationships!.length, 0);
  } finally {
    await db.close();
  }
});

test("cada referencia externa exige una cita propia y decisión vigente sin modificar el árbol", async () => {
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const fetchLocal = globalThis.fetch,
    key = process.env.OPENAI_API_KEY;
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error();
    const call = (path: string, token: string, body?: object) =>
      fetchLocal("http://127.0.0.1:" + addr.port + path, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(body),
      });
    const register = async (username: string) =>
      (
        await call("/fixtures/legacy", "", { username, password: "password-123" })
      ).json();
    const a = await register("primera"),
      b = await register("segunda");
    const f = await ensureFamily(db, a.user.id, "app");
    const p = uuid(),
      s = uuid(),
      c = uuid(),
      claim = uuid(),
      q = "Eva nació en Jaén.";
    await db.all("INSERT INTO people(id,name,family_id) VALUES(?,'Eva',?)", [
      p,
      f,
    ]);
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Historia','2020','ready','local','audio/mpeg')",
      [c, f],
    );
    await db.all("INSERT INTO segments VALUES (?,?,0,5,?,NULL)", [s, c, q]);
    await db.all("INSERT INTO claims VALUES (?,?,?,?,?,?,'confirmed')", [
      claim,
      c,
      p,
      s,
      q,
      q,
    ]);
    const before = await library(db, f);
    process.env.OPENAI_API_KEY = "test-key";
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          id: "resp_test",
          object: "response",
          status: "completed",
          output: [
            {
              type: "message",
              id: "msg_test",
              role: "assistant",
              status: "completed",
              content: [
                {
                  type: "output_text",
                  text: "Una fuente y otra.",
                  annotations: [
                    {
                      type: "url_citation",
                      url: "https://example.org/a",
                      title: "A",
                      start_index: 4,
                      end_index: 10,
                    },
                    {
                      type: "url_citation",
                      url: "https://example.org/b",
                      title: "B",
                      start_index: 13,
                      end_index: 17,
                    },
                  ],
                },
              ],
            },
          ],
        }),
        { headers: { "content-type": "application/json" } },
      );
    const path = "/people/" + p + "/sources";
    const search = await call(path, a.token, { query: "Origen de Eva" });
    assert.equal(search.status, 201);
    const result: SourceSearch = await search.json();
    assert.equal(result.citations.length, 2);
    assert.deepEqual(await library(db, f), before);
    const options: InternalEvidence[] = await (
      await call("/people/" + p + "/source-evidence", a.token)
    ).json();
    assert.equal(options.length, 1);
    const approve = {
      index: 0,
      revision: 0,
      decision: "accepted",
      note: "Revisada la cita",
      stamp: options[0].stamp,
    };
    const review = path + "/" + result.id + "/review";
    assert.equal((await call(review, b.token, approve)).status, 404);
    assert.equal(
      (await call(review, a.token, { ...approve, index: 2 })).status,
      409,
    );
    assert.equal(
      (await call(review, a.token, { ...approve, stamp: undefined })).status,
      409,
    );
    assert.equal((await call(review, a.token, approve)).status, 200);
    assert.equal((await call(review, a.token, approve)).status, 409);
    const read = async (): Promise<SourceSearch> =>
      (await (await call(path, a.token)).json())[0];
    const saved = await read();
    assert.equal(saved.citations[0].review?.fact?.quote, q);
    assert.equal(saved.citations[1].review, undefined);
    assert.deepEqual(await library(db, f), before);
    await db.all("UPDATE claims SET statement='Corrección' WHERE id=?", [
      claim,
    ]);
    assert.equal((await read()).citations[0].review?.stale, true);
    assert.equal(
      (
        await call(review, a.token, {
          ...approve,
          revision: 1,
          decision: "rejected",
        })
      ).status,
      200,
    );
    assert.equal((await read()).citations[0].review?.decision, "rejected");
  } finally {
    globalThis.fetch = fetchLocal;
    if (key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = key;
    server.close();
    await db.close();
  }
});

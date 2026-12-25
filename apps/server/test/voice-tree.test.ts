import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDatabase } from "../src/db.ts";
import { ensureFamily, library, FamilyConflict } from "../src/store.ts";
import {
  applyVoiceTree,
  undoVoiceTree,
  proposeVoiceTree,
} from "../src/voice-tree.ts";
import { type VoiceBatch } from "@raices/shared";

async function setup() {
  const db = createDatabase(":memory:");
  const user = randomUUID(),
    family = await ensureFamily(db, user),
    me = randomUUID();
  await db.all("INSERT INTO people(id,name,family_id) VALUES(?,?,?)", [
    me,
    "Lucía",
    family,
  ]);
  const batch: VoiceBatch = {
    id: randomUUID(),
    people: [
      { id: "new-1", name: "Luis", allowDuplicate: false },
      { id: "new-2", name: "Carmen", allowDuplicate: false },
    ],
    links: [
      { fromId: "new-1", type: "padre", toId: me },
      { fromId: "new-2", type: "madre", toId: "new-1" },
    ],
  };
  return {
    db,
    user,
    family,
    me,
    batch,
    apply: () => applyVoiceTree(db, family, user, batch),
    undo: () => undoVoiceTree(db, family, user, batch.id),
  };
}

test("un dictado crea una sola rama aunque se reintente y se puede deshacer sin generar recuerdos", async () => {
  const { db, family, batch, apply, undo } = await setup();
  try {
    await Promise.all([apply(), apply()]);
    const before = await library(db, family);
    assert.equal(before.people.length, 3);
    assert.equal(before.relationships?.length, 2);
    assert.equal(before.conversations.length, 0);
    await assert.rejects(
      undoVoiceTree(db, family, "ajeno", batch.id),
      FamilyConflict,
    );
    await undo();
    const after = await library(db, family);
    assert.equal(after.people.length, 1);
    assert.equal(after.relationships?.length, 0);
    await assert.rejects(apply(), FamilyConflict);
  } finally {
    await db.close();
  }
});
test("un conflicto, duplicado, ciclo o ficha ajena impide toda la sesión", async () => {
  const { db, me, family, batch, apply } = await setup();
  try {
    for (const link of [
      { fromId: "new-2", toId: me, type: "padre" },
      { fromId: me, toId: "new-2", type: "padre" },
      { fromId: randomUUID(), toId: me, type: "pareja" },
      { fromId: me, toId: "new-1", type: "hija" },
    ] as VoiceBatch["links"]) {
      batch.links.push(link);
      await assert.rejects(apply(), FamilyConflict);
      batch.links.pop();
    }
    batch.people[0].name = "Lucia";
    await assert.rejects(apply(), FamilyConflict);
    assert.equal((await library(db, family)).people.length, 1);
    assert.equal((await db.all("SELECT * FROM voice_tree_sessions")).length, 0);
  } finally {
    await db.close();
  }
});
test("deshacer revierte también las eliminaciones parciales si se editó otra ficha", async () => {
  const { db, family, apply, undo } = await setup();
  try {
    await apply();
    await db.all("UPDATE people SET name='Carmela' WHERE name='Carmen'");
    await assert.rejects(undo(), FamilyConflict);
    const data = await library(db, family);
    assert.equal(data.people.length, 3);
    assert.equal(data.relationships?.length, 2);
  } finally {
    await db.close();
  }
});
test("la propuesta no admite citas inventadas ni identificadores externos", async () => {
  const old = globalThis.fetch,
    key = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test";
  const text = "Mi madre es Ana.";
  const link = { from: "n1", to: "yo", type: "madre", quote: text };
  const result = {
    additions: [{ key: "n1", name: "Ana" }],
    links: [link, { ...link, quote: "inventada" }, { ...link, to: "p99" }],
    question: null,
    warnings: [],
  };
  globalThis.fetch = async () =>
    Response.json({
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
  try {
    const proposal = await proposeVoiceTree(
      text,
      [{ id: "me", name: "Lucía", aliases: [], candidateIds: [] }],
      [],
      "me",
    );
    assert.deepEqual(proposal.links, [link]);
    assert.equal(proposal.people[0].existingId, "me");
    assert.equal(proposal.warnings.length, 1);
  } finally {
    globalThis.fetch = old;
    if (key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = key;
  }
});

test("una aclaración aporta evidencia, la pregunta no, y los turnos repetidos se detienen", async () => {
  const original = globalThis.fetch;
  const key = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test";
  const question = "¿Cómo se llama tu hermana, Ana o María?";
  const answer = "Se llama Belén.";
  const history = [{ question, answer }];
  const link = { from: "n1", to: "yo", type: "hermana", quote: answer };
  const output = {
    question: "Como se llama tu hermana, Ana o Maria?",
    warnings: [],
    additions: [
      { key: "n1", name: "Belén" },
      { key: "n2", name: "Ana" },
    ],
    links: [
      link,
      { ...link, quote: question },
      { ...link, from: "n2", quote: "Mi hermana" },
    ],
  };
  try {
    globalThis.fetch = async (_, init) => {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.store, false);
      assert.deepEqual(JSON.parse(body.input).aclaraciones, history);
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
                text: JSON.stringify(output),
                annotations: [],
              },
            ],
          },
        ],
      });
    };
    const draft = await proposeVoiceTree(
      "Mi hermana vive en Jaén.",
      [{ id: "me", name: "Luis", aliases: [], candidateIds: [] }],
      [],
      "me",
      history,
    );
    assert.equal(draft.question, null);
    assert.deepEqual(draft.links, [link]);
    assert.deepEqual(
      draft.people.map((p) => p.name),
      ["Luis", "Belén"],
    );
    assert.match(draft.warnings.join(" "), /dudas sin resolver/);
  } finally {
    globalThis.fetch = original;
    if (key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = key;
  }
});

test("el diálogo autenticado permite escuchar la duda y contestar sin modificar el árbol", async () => {
  const { createApp } = await import("./legacy-fixture.ts");
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No address");
  const base = "http://127.0.0.1:" + address.port;
  const original = globalThis.fetch;
  const keys = ["OPENAI_API_KEY", "ELEVENLABS_API_KEY"].map(
    (k) => [k, process.env[k]] as const,
  );
  for (const [k] of keys) process.env[k] = "test";
  let token = "";
  const post = (path: string, data: unknown) =>
    original(base + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
      body: JSON.stringify(data),
    });
  try {
    token = (
      await (
        await post("/fixtures/legacy", {
          username: "VozPrueba",
          password: "prueba-familia-123",
        })
      ).json()
    ).token;
    const speaker = (await (await post("/people", { name: "Lola" })).json()).id;
    const question = "¿Cómo se llama tu padre?";
    const text = "Quiero añadir a mi padre.";
    const answer = "Se llama Bruno.";
    let reads = 0;
    globalThis.fetch = async (url, init) => {
      if (String(url).includes("api.elevenlabs.io")) {
        reads++;
        assert.equal(JSON.parse(String(init?.body)).text, question);
        return new Response(new Uint8Array([1, 2, 3]));
      }
      const history = JSON.parse(
        JSON.parse(String(init?.body)).input,
      ).aclaraciones;
      const result = history.length
        ? {
            question: null,
            additions: [{ key: "n1", name: "Bruno" }],
            links: [{ from: "n1", to: "yo", type: "padre", quote: answer }],
            warnings: [],
          }
        : { question, additions: [], links: [], warnings: [] };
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
    const path = "/family/voice/preview";
    const first = await (await post(path, { speaker, text })).json();
    assert.equal(first.question, question);
    assert.equal(
      (
        await post("/family/voice/speech", {
          ...first.speech,
          question: "Otra pregunta",
        })
      ).status,
      403,
    );
    assert.equal(reads, 0);
    const spoken = await (
      await post("/family/voice/speech", { ...first.speech, question })
    ).json();
    assert.equal((await original(base + spoken.speechUrl)).status, 200);
    assert.equal(reads, 1);
    const next = await (
      await post(path, { speaker, text, history: [{ question, answer }] })
    ).json();
    assert.equal(next.question, null);
    assert.equal(next.links[0].type, "padre");
    assert.equal(
      (
        await post(path, {
          speaker,
          text,
          history: Array(9).fill({ question, answer }),
        })
      ).status,
      400,
    );
    assert.equal((await db.all("SELECT * FROM people")).length, 1);
    assert.equal((await db.all("SELECT * FROM voice_tree_sessions")).length, 0);
  } finally {
    globalThis.fetch = original;
    for (const [k, v] of keys)
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    server.close();
    await db.close();
  }
});

test("el estado por voz se actualiza en ambos sentidos, conserva otros vínculos y se deshace", async () => {
  const { db, family, user, me, batch, apply, undo } = await setup();
  try {
    batch.links = [
      { fromId: "new-1", toId: me, type: "pareja" },
      { fromId: me, toId: "new-2", type: "separación" },
    ];
    await apply();
    const data = await library(db, family);
    const partner = data.people.find((p) => p.name === "Luis")!.id;
    const change = {
      id: randomUUID(),
      people: [],
      links: [
        { fromId: me, toId: partner, type: "cónyuge", previousType: "pareja" },
      ],
    };
    await applyVoiceTree(db, family, user, change);
    await applyVoiceTree(db, family, user, change);
    const types = async () =>
      (await library(db, family)).relationships!.map((r) => r.type).sort();
    assert.deepEqual(await types(), ["cónyuge", "separación"]);
    await assert.rejects(
      applyVoiceTree(db, family, user, { ...change, id: randomUUID() }),
      FamilyConflict,
    );
    await assert.rejects(undo(), FamilyConflict);
    await undoVoiceTree(db, family, user, change.id);
    assert.deepEqual(await types(), ["pareja", "separación"]);
    await undo();
    assert.equal((await library(db, family)).people.length, 1);
  } finally {
    await db.close();
  }
});

test("el dictado exige evidencia del estado y rechaza negaciones, parejas inferidas y estados contradictorios", async () => {
  const original = globalThis.fetch,
    key = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test";
  try {
    const people = [
      "Lucía",
      "Ana",
      "Eva",
      "Luis",
      "Mario",
      "Inés",
      "Joan",
      "Elena",
    ].map((name, i) => ({
      name,
      id: String(i),
      aliases: [],
      candidateIds: [],
    }));
    const links = [
      ["p1", "divorcio", "Me divorcié de Ana"],
      ["p2", "cónyuge", "Estoy casada con Eva"],
      ["p3", "pareja", "Luis y yo tenemos hijos"],
      ["p4", "cónyuge", "estamos casados"],
      ["p5", "separación", "Me separé de Inés"],
      ["p6", "pareja", "Joan es mi novio"],
      ["p7", "pareja", "Elena es mi pareja"],
      ["p7", "expareja", "Elena es mi ex"],
    ].map(([to, type, quote]) => ({ from: "yo", to, type, quote }));
    const text = links
      .map((l) => (l.to === "p4" ? "Mario y yo no estamos casados" : l.quote))
      .join(". ");
    globalThis.fetch = async () =>
      Response.json({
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
                text: JSON.stringify({
                  additions: [],
                  links,
                  warnings: [],
                  question: null,
                }),
                annotations: [],
              },
            ],
          },
        ],
      });
    for (const live of [true, false]) {
      const draft = await proposeVoiceTree(text, people, [], "0", [], live);
      assert.deepEqual(
        draft.links.map((l) => l.type),
        ["divorcio", "cónyuge", "separación", "pareja"],
      );
      if (live) assert.equal(draft.question, null);
      else assert.match(draft.question ?? "", /Elena/);
    }
  } finally {
    globalThis.fetch = original;
    if (key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = key;
  }
});

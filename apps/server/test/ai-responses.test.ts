import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewClaim } from "../src/ai.ts";
import { extractDocumentFacts, readDocumentText } from "../src/document-ai.ts";

async function withResponse(
  text: string,
  status: string,
  work: () => Promise<void>,
) {
  const oldKey = process.env.OPENAI_API_KEY;
  const oldFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = "test-key";
  globalThis.fetch = async () =>
    Response.json({
      id: "resp_test",
      object: "response",
      status,
      output: [
        {
          type: "message",
          role: "assistant",
          id: "msg_test",
          status,
          content: [{ type: "output_text", text, annotations: [] }],
        },
      ],
    });
  try {
    await work();
  } finally {
    globalThis.fetch = oldFetch;
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = oldKey;
  }
}

test("distingue una lectura incompleta de un documento ilegible", async () => {
  const read = () =>
    readDocumentText(Buffer.from("fixture"), "application/pdf");
  await withResponse("Primera página", "incomplete", async () => {
    await assert.rejects(read, /Lectura incompleta/);
  });
  await withResponse(" ", "completed", async () => {
    await assert.rejects(read, /Lectura incompleta/);
  });
  await withResponse("Sin texto legible.", "completed", async () => {
    assert.equal(await read(), "");
  });
});

test("una cita inventada no invalida todo el documento", async () => {
  const text = "Ana nació en Vigo.";
  const claim = {
    key: "a",
    segmentId: "document-text",
    personKey: null,
    quote: text,
    statement: text,
    certainty: "confirmed",
  };
  const result = JSON.stringify({
    summary: "Vigo y Madrid",
    people: [],
    claims: [claim, { ...claim, key: "b", quote: "Madrid" }],
    relationships: [],
    events: [],
  });
  await withResponse(result, "completed", async () => {
    const facts = await extractDocumentFacts(text, [], []);
    assert.deepEqual(facts.claims, [{ ...claim, certainty: "pending" }]);
    assert.doesNotMatch(facts.summary, /Madrid/);
  });
  await withResponse(result, "incomplete", async () => {
    await assert.rejects(
      extractDocumentFacts(text, [], []),
      /extracción válida/,
    );
  });
});

test("las dudas y las correcciones incompletas requieren aclaración", async () => {
  const input = {
    statement: "Nació en Vigo",
    quote: "Nací en Vigo",
    relationshipType: null,
    history: [],
    answer: "¿Sí?",
  };
  assert.equal((await reviewClaim(input)).action, "clarify");
  for (const statement of [" ", "Nació en Lugo"]) {
    await withResponse(
      JSON.stringify({
        message: "Hecho",
        action: "correct",
        statement,
        relationshipType: statement.trim() ? "padre" : null,
      }),
      "completed",
      async () => {
        const result = await reviewClaim({ ...input, answer: "En Lugo" });
        assert.equal(result.action, "clarify");
        assert.equal(result.relationshipType, null);
      },
    );
  }
});

test("el verificador de audio aísla el árbol y descarta hechos, eventos y personas rechazados antes del resumen", async () => {
  const { extract } = await import("../src/ai.ts");
  const original = globalThis.fetch;
  const key = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-key";
  const requests: {
    model: string;
    reasoning: { effort: string };
    input: string;
    store: boolean;
  }[] = [];
  const text = "Ana es madre de Luis. Ana vive en Cádiz.";
  const claim = {
    key: "a",
    personKey: "a",
    statement: "Luis es padre de Ana",
    segmentId: "s",
    quote: "Ana es madre de Luis.",
    certainty: "pending",
  };
  const responses = [
    {
      highlights:[{segmentId:"s",title:"Ana vive en Cádiz"}],
      people: [
        { key: "a", name: "Ana", aliases: [] },
        { key: "l", name: "Luis", aliases: [] },
      ],
      claims: [
        claim,
        {
          ...claim,
          key: "b",
          statement: "Ana vive en Cádiz",
          quote: "Ana vive en Cádiz.",
        },
      ],
      relationships: [
        { fromKey: "l", toKey: "a", type: "padre", claimKey: "a" },
      ],
      events: [
        {
          key: "e",
          type: "nacimiento",
          description: "Nacimiento",
          place: null,
          year: null,
          certainty: "pending",
          claimKeys: ["a"],
          personKeys: ["l"],
        },
      ],
    },
    { supported: ["desconocido"] },
    { summary: "Ana vive en Cádiz.", title: "Cádiz" },
  ];
  globalThis.fetch = async (_, init) => {
    requests.push(JSON.parse(String(init?.body)));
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
              text: JSON.stringify(responses.shift()),
              annotations: [],
            },
          ],
        },
      ],
    });
  };
  try {
    const result = await extract(
      [{ id: "s", text, speaker: null, start: 0, end: 5 }],
      [{ id: "p", name: "Externa", aliases: [], candidateIds: [] }],
      [], "standard", undefined, false, [6],
    );
    assert.deepEqual(JSON.parse(requests[0].input).prioritySegmentIds,["s"]);
    assert.equal(JSON.parse(requests[2].input)[0].priority,true);
    assert.deepEqual(result.highlights,[{segmentId:"s",title:"Ana vive en Cádiz"}]);
    assert.deepEqual(
      requests.map((r) => r.reasoning.effort),
      ["medium", "high", "low"],
    );
    assert.ok(
      requests.every((r) => r.model === "gpt-6-luna" && r.store === false),
    );
    assert.doesNotMatch(requests[1].input, /Externa/);
    assert.doesNotMatch(requests[2].input, /Luis/);
    assert.deepEqual(
      result.people.map((p) => p.name),
      ["Ana"],
    );
    assert.deepEqual(result.relationships, []);
    assert.deepEqual(result.events, []);
    assert.equal(result.title, "Cádiz");
    assert.match(result.summary, /no se pudieron verificar/);
  } finally {
    globalThis.fetch = original;
    if (key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = key;
  }
});

test("si falla el resumen conserva los hechos y no solicita verificar vínculos inexistentes", async () => {
  const { extract } = await import("../src/ai.ts");
  const text = "Nací en Jaén.";
  const claim = {
    key: "a",
    personKey: null,
    statement: "Nació en Jaén.",
    segmentId: "s",
    quote: text,
    certainty: "pending",
  };
  const result = JSON.stringify({
    people: [],
    claims: [claim],
    highlights: [],
    events: [],
    relationships: [],
  });
  // The same reply is deliberately invalid for the summary schema.
  await withResponse(result, "completed", async () => {
    const facts = await extract(
      [{ id: "s", text, speaker: null, start: 0, end: 1 }],
      [],
      [],
    );
    assert.deepEqual(facts.claims, [claim]);
    assert.equal(facts.summary, claim.statement);
    assert.equal(facts.title, undefined);
  });
});

test("migra el alias antiguo de Railway y respeta modelos personalizados", async () => {
  const { aiSettings } = await import("../src/ai-model.ts");
  const old = process.env.EXTRACTION_MODEL;
  try {
    process.env.EXTRACTION_MODEL = "gpt-4.1-mini";
    assert.equal(aiSettings("extraction").model, "gpt-6-luna");
    process.env.EXTRACTION_MODEL = "modelo-personalizado";
    assert.deepEqual(aiSettings("extraction"), {
      model: "modelo-personalizado",
      store: false,
    });
  } finally {
    if (old === undefined) delete process.env.EXTRACTION_MODEL;
    else process.env.EXTRACTION_MODEL = old;
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  directionIssue,
  conflictingDates,
  type Library,
  type Conversation,
  type Segment,
} from "@raices/shared";
import { turnCache, compareTurns } from "../src/interview-originals.ts";
import {
  meteredFetch,
  inAttempt,
  speechUsage,
  estimate,
} from "../src/usage.ts";
import { segmentsFromScribe } from "../src/ai.ts";

const segment: Segment = {
  id: "s",
  start: 0,
  end: 5,
  text: "Nora nació en 1930.",
  speaker: "A",
};
test("M1 · el ruido no crea hablantes y las etiquetas por turno no son identidades", () => {
  const segments = segmentsFromScribe({
    words: [
      { type: "audio_event", text: "ruido", start: 0, end: 0.5 },
      { type: "word", text: "Nora", start: 1, end: 2, speaker_id: "0" },
      { type: "word", text: "Hola", start: 2, end: 3, speaker_id: "1" },
    ],
  });
  assert.equal(segments.length, 2);
  const report = compareTurns(
    [[segments[0]], [{ ...segments[1], speaker: segments[0].speaker }]],
    segments,
  );
  assert.deepEqual(report.turnVoices, [1, 1]);
  assert.equal(report.mixVoices, 2);
  assert.equal(report.sameWords, true);
  assert.equal(compareTurns([[segment], null], segments).sameWords, null);
  assert.equal(compareTurns([[segment], [segment]], segments).sameWords, false);
  const cache = turnCache(),
    bytes = Buffer.from("uno");
  cache.put("a", bytes, segments);
  assert.equal(cache.get("b", bytes), undefined);
  assert.equal(cache.get("a", Buffer.from("dos")), undefined);
  assert.equal(cache.get("a", bytes), segments);
  cache.forget("a", bytes);
  assert.equal(cache.get("a", bytes), undefined);
});
test("M1 · dos versiones con sujeto común conservan sus fuentes sin mezclar homónimos ni acompañantes", () => {
  function recording(id: string, year: number, personId: string): Conversation {
    const quote = "Nora nació en " + year + ".";
    return {
      id,
      title: "Origen",
      duration: 5,
      createdAt: "",
      status: "ready",
      summary: "",
      error: null,
      bookmarks: [],
      segments: [{ ...segment, text: quote }],
      claims: [
        {
          id,
          conversationId: id,
          segmentId: "s",
          personId,
          statement: quote,
          quote,
          certainty: "pending",
        },
      ],
      events: [
        {
          id,
          conversationId: id,
          type: "nacimiento",
          description: quote,
          year,
          place: null,
          personIds: [personId],
          claimIds: [id],
          certainty: "pending",
        },
      ],
    };
  }
  const d: Library = {
    people: ["a", "b"].map((id) => ({
      id,
      name: "Nora",
      aliases: [],
      candidateIds: [],
    })),
    conversations: [recording("1", 1930, "a"), recording("2", 1931, "b")],
  };
  assert.equal(conflictingDates(d, "1").length, 0);
  d.conversations.push(recording("3", 1932, "a"));
  assert.deepEqual(
    conflictingDates(d, "1")[0].versions.map((v) => v.year),
    [1930, 1932],
  );
  d.conversations[2].events[0].personIds.push("b");
  assert.equal(conflictingDates(d, "1").length, 0);
});
test("M1 · distingue inversiones, negaciones y la misma filiación expresada al revés", () => {
  const q = "Ana es la madre de Eva.";
  assert.equal(directionIssue(q, "Eva", "Ana", "hija"), undefined);
  assert.match(directionIssue(q, "Eva", "Ana", "madre")!, /invertida/);
  assert.match(
    directionIssue("Ana no es madre de Eva.", "Ana", "Eva", "madre")!,
    /negación/,
  );
  assert.match(directionIssue(q, "Ana", "Eva", "padre")!, /papel/);
});
test("M1 · costes por tarea, reintento y mes sin contenidos ni errores privados", async (t) => {
  const lines: string[] = [];
  t.mock.method(console, "info", (line: string) => {
    lines.push(line);
  });
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      status: "completed",
      model: "gpt-6-luna",
      usage: { input_tokens: 10000, output_tokens: 2000 },
      output: [
        { type: "web_search_call" },
        { type: "message", text: "Privado" },
      ],
    }),
  );
  await inAttempt(2, () =>
    meteredFetch("search")("https://example.invalid", {
      body: JSON.stringify({ input: "Privado" }),
      headers: { "x-stainless-retry-count": "1" },
    }),
  );
  await speechUsage(
    "turn",
    async () => 60,
    (n) => n,
  );
  await assert.rejects(
    speechUsage(
      "turn",
      async () => {
        throw Error("Privado");
      },
      () => 0,
    ),
  );
  assert.doesNotMatch(lines.join(""), /Privado|example/);
  const record = JSON.parse(lines[0]);
  assert.equal(record.usd, 0.012);
  assert.equal(record.retry, 1);
  assert.equal(record.attempt, 2);
  assert.equal(estimate("unknown", 10, 2, 1), null);
  assert.equal(JSON.parse(lines[2]).usd, null);
  const cli = spawnSync(
    process.execPath,
    [
      fileURLToPath(
        new URL("../../../scripts/origins-usage.mjs", import.meta.url),
      ),
      record.at.slice(0, 7),
    ],
    { input: lines.join("\n"), encoding: "utf8" },
  );
  assert.equal(cli.status, 0);
  const report = JSON.parse(cli.stdout);
  assert.equal(report.unpriced, 1);
  assert.equal(report.tasks[0].onRetry, 1);
  assert.ok(Math.abs(report.knownUSD - (0.012 + 0.2 / 60)) < 1e-8);
});

test("M1 · propuestas sin respaldo conservan el ordinal y motivo sin propagar nombres", async () => {
  const { excludedAudioLinks } = await import("../src/ai-evidence.ts");
  const raw = [
    { claimKey: "c", fromKey: "Persona inventada", toKey: "b", type: "madre" },
  ];
  const empty = {
    people: [],
    claims: [],
    summary: "",
    relationships: [],
    events: [],
  };
  const notes = excludedAudioLinks(
    raw,
    { ...empty, relationships: raw },
    empty,
    empty,
  );
  assert.equal(notes.length, 1);
  assert.match(notes[0], /Vínculo 1 descartado.*dirección/);
  assert.doesNotMatch(notes[0], /inventada/);
});

test("M1 · una única respuesta ya transcrita no genera otra petición de voz al terminar", async () => {
  const { createDatabase } = await import("../src/db.ts");
  const { keepOriginals } = await import("../src/interview-originals.ts");
  const { processNext } = await import("../src/worker.ts");
  const { ensureFamily, library } = await import("../src/store.ts");
  const db = createDatabase(":memory:");
  try {
    const f = await ensureFamily(db, "demo");
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES('c',?,'entrevista','2026','queued','mix','audio/mpeg')",
      [f],
    );
    await db.all(
      "INSERT INTO processing_jobs(id,conversation_id,available_at) VALUES('job','c','2000')",
    );
    await keepOriginals(db, "c", [
      { path: "answer", mime: "audio/webm", segments: [segment] },
    ]);
    const fail = async () => {
      throw Error("no debe llamarse");
    };
    await processNext(db, {
      transcribe: fail,
      readAudio: fail,
      extract: async (parts) => {
        assert.equal(parts[0].text, segment.text);
        return {
          people: [],
          claims: [],
          events: [],
          relationships: [],
          summary: "Listo",
        };
      },
    });
    const result = (await library(db, f)).conversations[0];
    assert.equal(result.interviewComparison?.reused, true);
    assert.equal(result.originalCount, 1);
  } finally {
    await db.close();
  }
});

test("M1 · una cita con dos columnas no vincula nombres de familias distintas", async () => {
  const { documentEvidence } = await import("../src/document-review.ts");
  const text = "Ana Ruiz es madre de Ada Ruiz | Lea Ríos es madre de Luz Ríos";
  const base = {
    summary: "",
    events: [],
    people: ["Ana Ruiz", "Ada Ruiz", "Luz Ríos"].map((name, i) => ({
      name,
      key: String(i),
      aliases: [],
    })),
    claims: [
      {
        key: "q",
        segmentId: "doc",
        quote: text,
        statement: text,
        personKey: null,
        certainty: "pending" as const,
      },
    ],
  };
  const read = (toKey: string) =>
    documentEvidence(
      {
        ...base,
        relationships: [{ fromKey: "0", toKey, type: "madre", claimKey: "q" }],
      },
      text,
    );
  assert.equal(read("1").relationships.length, 1);
  assert.equal(read("2").relationships.length, 0);
  assert.equal(read("2").claims[0].certainty, "contradictory");
});

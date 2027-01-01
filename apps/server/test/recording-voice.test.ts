import { selectHighlights } from "../src/highlights.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeMarks, readMarks, type AssistantRange } from "@raices/shared";
import { createDatabase } from "../src/db.ts";
import { processNext } from "../src/worker.ts";
import { ensureFamily, library } from "../src/store.ts";
import { segmentsFromScribe } from "../src/ai.ts";

const assistantRanges: AssistantRange[] = [
  { kind: "question", start: 2, end: 4 },
  { kind: "answer", start: 6, end: 7 },
];
const marks = { bookmarks: [1, 9], assistantRanges };
test("Las marcas antiguas siguen siendo listas y las exclusiones se validan", () => {
  assert.equal(writeMarks({ bookmarks: [1, 9] }), "[1,9]");
  assert.deepEqual(readMarks("[1,9]").bookmarks, [1, 9]);
  assert.deepEqual(readMarks(writeMarks(marks)), marks);
  assert.throws(() =>
    readMarks(
      writeMarks({
        ...marks,
        assistantRanges: [{ kind: "answer", start: 8, end: 3 }],
      }),
    ),
  );
});
test("La misma voz se conserva a ambos lados de la consulta sin unir las frases", () => {
  const words = ["Antes", "Pregunta", "Entre", "Respuesta", "Después"].map(
    (text, index) => ({
      type: "word",
      text,
      start: index * 2,
      end: index * 2 + 0.5,
      speaker_id: "uno",
    }),
  );
  assert.deepEqual(
    segmentsFromScribe({ words }, assistantRanges).map((s) => s.text),
    ["Antes", "Después"],
  );
  const safe = segmentsFromScribe(
    {
      words: [
        words[0],
        words[1],
        { ...words[2], start: 5, end: 5.2 },
        words[3],
        words[4],
      ],
    },
    assistantRanges,
  );
  assert.deepEqual(
    safe.map((s) => s.text),
    ["Antes", "Entre", "Después"],
  );
});
test("Ni preguntas, respuestas, notas escritas ni solapamientos llegan a la extracción", async () => {
  const recordingNotes = [{ at: 2, text: "Fecha por confirmar, 1940" }];
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "demo");
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type,bookmarks) VALUES('voice',?,'Prueba','2026','queued','original','audio/webm',?)",
      [family, writeMarks({ ...marks, recordingNotes })],
    );
    await db.all(
      "INSERT INTO processing_jobs(id,conversation_id,available_at) VALUES('job','voice','2000')",
    );
    const seen: string[] = [];
    await processNext(db, {
      readAudio: async () => Buffer.from("original"),
      transcribe: async () =>
        ["Familia", "Pregunta", "Solapamiento", "Asistente", "Cierre"].map(
          (text, i) => ({
            id: String(i),
            text,
            start: i * 2,
            end: i * 2 + 0.8,
            speaker: "A",
          }),
        ),
      extract: async (
        segments,
        _people,
        _links,
        _style,
        _speaker,
        _tree,
        bookmarks,
      ) => {
        assert.deepEqual(bookmarks, marks.bookmarks);
        seen.push(...segments.map((s) => s.text));
        return {
          highlights: [{ segmentId: "1", title: "Pregunta" }],
          summary: "Recuerdo",
          people: [],
          claims: [],
          relationships: [],
          events: [],
        };
      },
    });
    const saved = (await library(db, family)).conversations[0];
    assert.equal(saved.status, "ready");
    assert.deepEqual(seen, ["Familia", "Cierre"]);
    assert.deepEqual(
      saved.segments.map((s) => s.text),
      seen,
    );
    assert.deepEqual(
      saved.highlights?.map((h) => h.title),
      ["Familia", "Cierre"],
    );
    assert.deepEqual(saved.assistantRanges, assistantRanges);
    assert.deepEqual(saved.bookmarks, marks.bookmarks);
    assert.deepEqual(saved.recordingNotes, recordingNotes);
  } finally {
    await db.close();
  }
});

test("Destaca historias sin marcas y protege las elegidas por voz aunque queden fuera de las seis primeras", () => {
  const segments = Array.from({ length: 8 }, (_, i) => ({
    id: String(i),
    start: i * 20,
    end: i * 20 + 5,
    speaker: null,
    text: "La historia del viaje " + i,
  }));
  const picks = segments.map((s) => ({ segmentId: s.id, title: s.text }));
  assert.deepEqual(
    selectHighlights(segments, [], picks).map((h) => h.start),
    [0, 20, 40, 60, 80, 100],
  );
  const result = selectHighlights(segments, [147], picks);
  assert.deepEqual(
    result.map((h) => h.start),
    [0, 20, 40, 60, 80, 140],
  );
  assert.deepEqual(result.at(-1), {
    start: 140,
    markedAt: 147,
    title: segments[7].text,
    marked: true,
  });
  assert.deepEqual(
    selectHighlights(
      segments,
      [],
      [
        { segmentId: "0", title: "Historia inventada" },
        { segmentId: "x", title: "Sin fuente" },
      ],
    ),
    [],
  );
  assert.deepEqual(selectHighlights(segments, [200]), [
    { start: 200, title: "Momento marcado", marked: true },
  ]);
});

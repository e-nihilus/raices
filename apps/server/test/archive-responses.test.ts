import {
  answerCopy,
  readArchiveHistory,
  remember,
  unanswered,
} from "../../mobile/src/lib/archive-history.ts";
import test from "node:test";
import assert from "node:assert/strict";
import type { Library } from "@raices/shared";
import {
  archiveResponses,
  responseOrigin,
  sourceNote,
} from "../../mobile/src/lib/archive-responses.ts";
import { libraryIndex } from "../../mobile/src/lib/library-index.ts";
import { recordingAnswers } from "../../mobile/src/lib/recording-archive.ts";

function fixture(): Library {
  const quote = "Eva Pérez nació en Jaén.";
  return {
    people: ["Eva Pérez", "Rosa", "Luis"].map((name, i) => ({
      name,
      id: String(i),
      aliases: i === 0 ? ["Evita"] : [],
      candidateIds: [],
    })),
    relationships: ["0", "2"].map((toId) => ({
      id: "r" + toId,
      fromId: "1",
      toId,
      type: "madre",
      claimId: "",
    })),
    conversations: [
      {
        id: "audio",
        title: "Entrevista",
        status: "ready",
        createdAt: "",
        error: null,
        summary: "",
        duration: 20,
        events: [],
        bookmarks: [],
        segments: [{ id: "s", speaker: null, start: 12, end: 18, text: quote }],
        claims: [
          {
            id: "claim",
            personId: "0",
            quote,
            statement: quote,
            conversationId: "audio",
            segmentId: "s",
            certainty: "pending",
          },
        ],
      },
    ],
    documents: [
      {
        id: "doc",
        title: "Acta",
        kind: "Documento",
        fileName: "a.pdf",
        mimeType: "application/pdf",
        createdAt: "",
        status: "ready",
        error: null,
        summary: "",
        text: quote,
        personIds: ["0"],
        relationships: [],
        events: [],
        claims: [
          {
            id: "c",
            personId: "0",
            statement: quote,
            quote,
            certainty: "inferred",
          },
        ],
      },
    ],
  };
}
test("la consulta explícita separa los vínculos del árbol de las deducciones sin inventar citas", () => {
  const data = fixture();
  const input = "¿Qué familiares tiene Evita en el árbol?";
  const [answer] = archiveResponses(data, libraryIndex(data), input);
  assert.equal(responseOrigin(answer), "Árbol familiar");
  assert.equal(answer.tree?.personId, "0");
  assert.deepEqual(
    answer.tree?.relatives.map((r) => [r.id, r.inferred]),
    [
      ["1", false],
      ["2", true],
    ],
  );
  assert.match(answer.tree!.relatives[1].description, /Rosa/);
  assert.deepEqual(answer.sources, []);
  assert.equal("tree" in recordingAnswers(data, input)[0], false);
  assert.equal(
    archiveResponses(
      data,
      libraryIndex(data),
      "Según el recuerdo Entrevista, " + input,
    )[0].tree,
    undefined,
  );
});
test("los homónimos requieren elegir una ficha y no se reutiliza una selección ajena", () => {
  const data = fixture(),
    input = "¿Qué familiares tiene Eva Perez en el árbol?";
  data.people.push({ ...data.people[0], id: "3" });
  const index = libraryIndex(data);
  assert.equal(
    archiveResponses(data, index, input, { 0: "1" })[0].choices?.length,
    2,
  );
  assert.deepEqual(archiveResponses(data, index, input, { 0: "3" })[0].tree, {
    personId: "3",
    relatives: [],
  });
});
test("las citas mixtas conservan el fragmento y la referencia documental con sus propias advertencias", () => {
  const data = fixture();
  const [answer] = archiveResponses(
    data,
    libraryIndex(data),
    "¿Qué sabemos de nuestra familia?",
  );
  assert.equal(responseOrigin(answer), "Conversación · Documento");
  const [audio, doc] = answer.sources;
  assert.equal(audio.segment, "s");
  assert.equal(audio.start, 12);
  assert.ok(audio.pending);
  assert.match(sourceNote(audio), /revisar/);
  assert.equal(doc.citation, "c");
  assert.ok(doc.inferred);
  assert.match(sourceNote(doc), /deducción/);
  assert.ok(!doc.pending);
  assert.match(sourceNote({ ...audio, disputed: true }), /contradictoria/);
  assert.match(sourceNote({ ...doc, hypothesis: true }), /hipótesis/);
});
test("sin una cita la pregunta normal no afirma el parentesco aunque esté en el árbol", () => {
  const data = fixture();
  const [answer] = archiveResponses(
    data,
    libraryIndex(data),
    "¿Quién es la madre de Eva Pérez?",
  );
  assert.equal(responseOrigin(answer), "Sin evidencia suficiente");
  assert.ok(!answer.supported);
  assert.ok(!answer.tree);
});

test("el historial empieza desactivado, conserva las guardadas y limita las automáticas sin guardar respuestas", () => {
  const empty = readArchiveHistory(null);
  assert.equal(remember(empty, "No registrar"), empty);
  const saved = remember(empty, "  ¿Dónde nació Eva?  ", true);
  let h = { ...saved, automatic: true };
  h = remember(h, "¿Dónde nació Eva?");
  assert.equal(h.entries.length, 1);
  for (let i = 0; i < 55; i++) h = remember(h, "Consulta " + i);
  assert.equal(h.entries.length, 51);
  assert.equal(h.entries.at(-1)?.saved, true);
  assert.equal(h.entries[0].text, "Consulta 54");
  assert.deepEqual(readArchiveHistory(JSON.stringify(h)), h);
  assert.deepEqual(Object.keys(h.entries[0]).sort(), ["at", "saved", "text"]);
  assert.throws(() =>
    readArchiveHistory('{"automatic":true,"entries":[null]}'),
  );
  assert.throws(() => readArchiveHistory('{"automatic":true,"entries":[{}]}'));
});
test("la copia necesita todas las fuentes autorizadas, conserva citas, minutos y avisos y se invalida al retirar permisos", () => {
  const data = fixture();
  const audio = data.conversations[0],
    doc = data.documents![0];
  doc.claims[0].certainty = "confirmed";
  const media = {
    revision: 1,
    canEdit: true,
    subjects: [],
    tags: [],
    policy: "include" as const,
  };
  audio.media = { ...media };
  doc.media = { ...media };
  const ask = () =>
    archiveResponses(data, libraryIndex(data), "¿Dónde nació Eva Pérez?")[0];
  const answer = ask();
  assert.equal(answer.supported, true);
  assert.equal(unanswered(answer), false);
  const copy = answerCopy(data, answer)!;
  assert.match(copy, /Acta · Documento/);
  assert.match(copy, /Entrevista · Testimonio · 00:12/);
  assert.match(copy, /revisar/);
  assert.ok(!copy.includes("a.pdf"));
  doc.media.policy = "archive";
  assert.equal(answerCopy(data, ask()), undefined);
  doc.media.policy = "exclude";
  assert.equal(answerCopy(data, answer), undefined);
  assert.ok(!answerCopy(data, ask())?.includes("Acta"));
  audio.media.policy = "exclude";
  assert.equal(ask().sources.length, 0);
  assert.equal(unanswered(ask()), true);
  assert.equal(answerCopy(data, ask()), undefined);
});
test("no se comparten deducciones del árbol, resultados ambiguos ni citas desaparecidas", () => {
  const data = fixture();
  const tree = archiveResponses(
    data,
    libraryIndex(data),
    "¿Qué familiares tiene Evita en el árbol?",
  )[0];
  assert.equal(answerCopy(data, tree), undefined);
  assert.equal(unanswered(tree), false);
  assert.equal(
    unanswered({ choices: data.people, text: "", sources: [] }),
    false,
  );
  const audio = data.conversations[0];
  audio.media = {
    revision: 1,
    canEdit: true,
    subjects: [],
    tags: [],
    policy: "include",
  };
  const answer = archiveResponses(
    data,
    libraryIndex(data),
    "¿Dónde nació Eva Pérez?",
  )[0];
  assert.ok(answerCopy(data, answer));
  audio.segments = [];
  assert.equal(answerCopy(data, answer), undefined);
});

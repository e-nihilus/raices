import test from "node:test";
import assert from "node:assert/strict";
import {
  conflictingDates,
  type Library,
  type Conversation,
  type FamilyDocument,
} from "@raices/shared";
import {
  readDecisions,
  decide,
  versionKey,
  currentDecision,
  historyFor,
} from "../../mobile/src/lib/date-decisions.ts";
import { reviewInbox } from "../../mobile/src/lib/review-inbox.ts";

const personId = "eva";
function audio(year: number): Conversation {
  const id = String(year);
  const quote = "Eva nació en " + year + ".";
  return {
    id,
    title: "Testimonio " + year,
    createdAt: "2026-01-01",
    status: "ready",
    summary: "",
    duration: 5,
    bookmarks: [],
    error: null,
    segments: [{ id: "s", start: 0, end: 5, text: quote, speaker: null }],
    claims: [
      {
        id: "dato",
        personId,
        conversationId: id,
        segmentId: "s",
        quote,
        statement: quote,
        certainty: "pending",
      },
    ],
    events: [
      {
        id: "evento",
        type: "nacimiento",
        description: quote,
        conversationId: id,
        year,
        personIds: [personId],
        claimIds: ["dato", "dato"],
        place: null,
        certainty: "pending",
      },
    ],
  };
}
function fixture(): Library {
  const original = audio(1933);
  const quote = original.claims[0].quote;
  const doc: FamilyDocument = {
    id: "1932",
    title: "Registro",
    kind: "other",
    fileName: "a",
    mimeType: "text/plain",
    createdAt: "2026-01-02",
    approximateDate: "Abril de 1933",
    status: "ready",
    error: null,
    summary: "",
    text: quote,
    personIds: [personId],
    claims: [
      { id: "dato", personId, quote, statement: quote, certainty: "confirmed" },
    ],
    relationships: [],
    events: original.events,
  };
  return {
    people: [{ id: personId, name: "Eva", aliases: [], candidateIds: [] }],
    conversations: [audio(1932), audio(1934)],
    documents: [doc],
  };
}
test("dos testimonios y un documento conservan las tres versiones y el historial de referencia y duda", () => {
  const data = fixture();
  const before = structuredClone(data);
  const [group] = conflictingDates(data);
  assert.deepEqual(
    group.versions.map((v) => v.year),
    [1932, 1934, 1933],
  );
  const ref = versionKey(group.versions[2]);
  const rows = decide([], group, ref, "Registro");
  assert.equal(decide(rows, group, ref, "Registro"), rows);
  const tasks = reviewInbox(data, new Set(), rows);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].state, "done");
  assert.equal(tasks[0].sources.length, 3);
  assert.deepEqual(tasks[0].sources[2].target, {
    kind: "document",
    id: "1932",
    citation: "dato",
  });
  const reopened = readDecisions(
    JSON.stringify(decide(rows, group, null, "Falta contexto")),
  );
  assert.deepEqual(
    historyFor(group, reopened).map((r) => [r.reference, r.note]),
    [
      [null, "Falta contexto"],
      [ref, "Registro"],
    ],
  );
  assert.equal(reviewInbox(data, new Set(), reopened)[0].state, "pending");
  assert.deepEqual(data, before);
});
test("la referencia se vincula a la fuente y se revisa si cambia el conjunto de versiones", () => {
  const data = fixture();
  const [group] = conflictingDates(data);
  const ref = versionKey(group.versions[0]);
  const rows = decide([], group, ref, "");
  data.conversations.reverse();
  assert.equal(
    currentDecision(conflictingDates(data)[0], rows)?.reference,
    ref,
  );
  data.conversations.push(audio(1935));
  const [changed] = conflictingDates(data);
  assert.equal(currentDecision(changed, rows), undefined);
  assert.equal(historyFor(changed, rows).length, 1);
  assert.equal(reviewInbox(data, new Set(), rows)[0].state, "pending");
  data.conversations = data.conversations.filter((c) => c.id !== "1932");
  assert.throws(
    () => decide(rows, conflictingDates(data)[0], ref, ""),
    /disponible/,
  );
  assert.equal(
    currentDecision({ ...group, personId: "otra" }, rows),
    undefined,
  );
  assert.equal(
    currentDecision({ ...group, fact: "Fallecimiento" }, rows),
    undefined,
  );
});
test("dos fuentes con el mismo año son distinguibles y una cita sin respaldo no participa", () => {
  const data = fixture();
  data.conversations.push({ ...audio(1932), id: "otro" });
  const [group] = conflictingDates(data);
  assert.equal(group.versions.length, 4);
  assert.equal(new Set(group.versions.map(versionKey)).size, 4);
  data.conversations[0].segments[0].text = "No hay fecha";
  assert.equal(conflictingDates(data)[0].versions.length, 3);
});
test("un historial ilegible no se interpreta como una lista vacía", () => {
  assert.deepEqual(readDecisions(null), []);
  for (const raw of ["", "{}", "[null]", '[{"reference":"ajena"}]'])
    assert.throws(() => readDecisions(raw));
});
test("una cita con dos fechas permite revisar nacimiento y fallecimiento por separado", () => {
  const data = fixture();
  for (const [i, item] of data.conversations.entries()) {
    const year = 2010 + i;
    const quote = item.claims[0].quote + " Murió en " + year + ".";
    item.claims[0].quote = item.segments[0].text = quote;
    item.events.push({
      ...item.events[0],
      id: "muerte",
      type: "fallecimiento",
      year,
    });
  }
  const [birth] = conflictingDates(data);
  const rows = decide([], birth, versionKey(birth.versions[0]), "");
  const tasks = reviewInbox(data, new Set(), rows);
  assert.equal(tasks.length, 2);
  assert.equal(tasks.find((t) => t.state === "done")?.sources.length, 3);
  assert.equal(tasks.find((t) => t.state === "pending")?.sources.length, 2);
});

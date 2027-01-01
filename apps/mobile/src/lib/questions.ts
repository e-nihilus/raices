import { normalizeName, type Conversation } from "@raices/shared";

export type TestimonyRef = { memory: string; segment: string };
export type Question = {
  id: string;
  personId: string;
  candidateId?: string;
  text: string;
  context: string;
  source?: TestimonyRef;
  status: "pending" | "later" | "answered";
  answer?: { text: string; source: TestimonyRef };
};

const validText = (value: unknown): value is string =>
  typeof value === "string" && !!value.trim();
const validRef = (ref?: TestimonyRef) =>
  validText(ref?.memory) && validText(ref?.segment);

export function readQuestions(raw: string | null): Question[] {
  const rows = JSON.parse(raw ?? "[]");
  const seen = new Set<string>();
  if (!Array.isArray(rows)) throw Error("Lista de preguntas no válida.");
  for (const q of rows as Question[]) {
    if (
      !validText(q?.id) ||
      seen.has(q.id) ||
      !validText(q.personId) ||
      (q.candidateId !== undefined &&
        (!validText(q.candidateId) || q.candidateId === q.personId)) ||
      !validText(q.text) ||
      typeof q.context !== "string" ||
      (q.source !== undefined && !validRef(q.source)) ||
      !["pending", "later", "answered"].includes(q.status) ||
      (q.status === "answered" && !q.answer) ||
      (q.answer !== undefined &&
        (!validText(q.answer?.text) || !validRef(q.answer?.source)))
    )
      throw Error("Pregunta no válida.");
    seen.add(q.id);
  }
  return rows;
}

export function saveQuestion(rows: Question[], next: Question) {
  const pair = (q: Question) =>
    JSON.stringify([q.personId, q.candidateId ?? ""].sort());
  if (
    rows.some(
      (q) =>
        q.id !== next.id &&
        pair(q) === pair(next) &&
        normalizeName(q.text) === normalizeName(next.text),
    )
  )
    throw Error("Esta pregunta ya está guardada. Puedes editarla en la lista.");
  const updated = [next, ...rows.filter((q) => q.id !== next.id)];
  return readQuestions(JSON.stringify(updated));
}

export function testimony(
  memories: ReadonlyMap<string, Conversation>,
  ref: TestimonyRef,
) {
  const memory = memories.get(ref.memory);
  const segment = memory?.segments.find((s) => s.id === ref.segment);
  if (memory && segment) return { memory, segment };
}

export function findTestimonies(
  memories: Conversation[],
  query: string,
  limit: number,
) {
  const term = normalizeName(query);
  const matches = [];
  for (const memory of memories) {
    if (memory.demo || memory.status !== "ready") continue;
    const byTitle = !term || normalizeName(memory.title).includes(term);
    for (const segment of memory.segments) {
      if (
        !segment.text.trim() ||
        (!byTitle && !normalizeName(segment.text).includes(term))
      )
        continue;
      matches.push({ memory, segment });
      if (matches.length >= limit) return matches;
    }
  }
  return matches;
}

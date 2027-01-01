import {
  normalizeName,
  photo,
  profilePieces,
  type Library,
  type Conversation,
} from "@raices/shared";
import type { Question } from "./questions.ts";

export type InterviewItem = {
  topic: string;
  text: string;
  questionId?: string;
  original?: string;
};
export type InterviewPlan = {
  personId: string;
  items: InterviewItem[];
  durations?: number[];
};
export const maxQuestions = 10;
export const validPrompt = (text: string) =>
  text.trim().length >= 8 && text.trim().length <= 240;
export function suggestions(data: Library, id: string, questions: Question[]) {
  const items: InterviewItem[] = [];
  const seen = new Set<string>();
  function add(topic: string, text: string, q?: Question) {
    const key = normalizeName(text);
    if (seen.has(key)) return;
    seen.add(key);
    items.push({
      topic,
      text,
      ...(q ? { questionId: q.id, original: q.text } : {}),
    });
  }
  const person = data.people.find((p) => p.id === id);
  if (!person) return items;
  for (const q of questions)
    if (q.status === "pending" && (q.personId === id || q.candidateId === id))
      add("Pregunta pendiente", q.text, q);
  for (const doc of profilePieces(data, id)) {
    if (photo(doc))
      add(
        "Fotografía",
        `¿Qué recuerdas del momento de la foto «${doc.title.slice(0, 140)}»?`,
      );
  }
  for (const item of [...data.conversations, ...(data.documents ?? [])]) {
    if (
      item.status !== "ready" ||
      item.media?.policy === "exclude" ||
      photo(item)
    )
      continue;
    for (const claim of item.claims) {
      if (claim.personId !== id) continue;
      const confirmed =
        claim.certainty === "confirmed" &&
        claim.evidence?.review !== "contradictory";
      add(
        confirmed ? "Historia" : "Dato por aclarar",
        confirmed
          ? `En «${item.title.slice(0, 60)}» se menciona «${claim.statement.slice(0, 115)}». ¿Cómo lo recuerdas?`
          : `¿Qué podrías aclarar sobre esta versión: «${claim.statement.slice(0, 160)}»?`,
      );
    }
    for (const e of item.events)
      if (e.personIds.includes(id) && e.description.trim())
        add("Historia", `¿Qué recuerdas de «${e.description.slice(0, 160)}»?`);
    if ("segments" in item && item.participantIds?.includes(id))
      add(
        "Recuerdo",
        `¿Qué te gustaría añadir a lo que contaste en «${item.title.slice(0, 140)}»?`,
      );
  }
  for (const other of person.matches?.map((m) => m.id) ?? person.candidateIds) {
    const candidate = data.people.find((p) => p.id === other);
    if (candidate)
      add(
        "Coincidencia",
        `¿Cómo distinguirías a ${person.name.slice(0, 80)} de ${candidate.name.slice(0, 80)} en la historia familiar?`,
      );
  }
  add("Infancia", "¿Cómo era el lugar donde creciste?");
  add("Familia", "¿Qué tradición familiar te gustaría conservar?");
  return items;
}

export function moveQuestion(
  items: InterviewItem[],
  index: number,
  delta: number,
) {
  const result = items.slice();
  const to = index + delta;
  if (!result[index] || !result[to]) return items;
  result.splice(to, 0, ...result.splice(index, 1));
  return result;
}

const common = new Set(
  "como donde cuando quien quienes sobre esta este esto aquella aquel recuerdas recuerdo historia gustaria para desde porque familia familiar version mencion aclarar podrias contaste".split(
    " ",
  ),
);
const terms = (s: string) =>
  normalizeName(s)
    .match(/[a-z0-9]{4,}/g)
    ?.filter((w) => !common.has(w)) ?? [];
export function proposeAnswers(memory: Conversation, plan: InterviewPlan) {
  if (memory.status !== "ready") return [];
  const segments = memory.segments
    .filter(
      (s) =>
        s.text.trim() &&
        !/[¿?]/.test(s.text) &&
        !/^\s*(no (lo )?(se|recuerdo|estoy segur[oa])|prefiero no|pasemos|siguiente pregunta)\b/.test(
          normalizeName(s.text),
        ),
    )
    .map((segment) => ({ segment, words: new Set(terms(segment.text)) }));
  let start = 0;
  return plan.items.map(({ text }, i) => {
    const words = new Set(terms(text));
    const duration = plan.durations?.[i];
    const end = start + (duration ?? 0);
    let best,
      score = 0;
    for (const { segment, words: spoken } of segments) {
      if (
        plan.durations &&
        (!duration || segment.start >= end || segment.end <= start)
      )
        continue;
      let points = plan.durations
        ? Math.min(segment.end, end) - Math.max(segment.start, start)
        : 0;
      for (const word of words) if (spoken.has(word)) points++;
      if (points > score) {
        best = segment;
        score = points;
      }
    }
    start = end;
    return best;
  });
}

export function questionForReview(
  plan: InterviewPlan,
  i: number,
  memoryId: string,
  rows: Question[],
): Question | undefined {
  const item = plan.items[i];
  const id = item.questionId ?? "interview/" + memoryId + "/" + i;
  const existing = rows.find((q) => q.id === id);
  if (item.questionId && (!existing || existing.text !== item.original)) return;
  if (existing) return existing;
  return {
    id,
    personId: plan.personId,
    text: item.text,
    context: item.topic,
    status: "pending",
  };
}

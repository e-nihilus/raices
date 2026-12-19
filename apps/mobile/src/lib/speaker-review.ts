import type { Person, Segment } from "@raices/shared";

// Assignments are scoped to one recording. A missing label cannot identify a voice.
export function speakerContext(
  segment: Segment,
  assignments: ReadonlyMap<string, string>,
  people: Person[],
) {
  const id = segment.speaker && assignments.get(segment.speaker);
  const person = id && people.find((p) => p.id === id);
  if (!person) return segment.speaker || "Hablante sin identificar";
  const terms = [
    ...segment.text.matchAll(/\bmi\s+(padre|madre|t[ií][oa]|herman[oa])\b/gi),
  ];
  const relative = [...new Set(terms.map((m) => m[1].toLowerCase()))];
  return [
    person.name,
    segment.speaker,
    ...relative.map((term) => `«mi ${term}» → ${term} de ${person.name}`),
  ].join(" · ");
}

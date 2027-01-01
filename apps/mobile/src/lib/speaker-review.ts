import type { Person, Segment, Conversation } from "@raices/shared";

export function effectiveVoice(
  segment: Segment,
  assignments: ReadonlyMap<string, string>,
) {
  const override = segment.voiceOverride;
  if (override && !override.inherit) return override.personId;
  return segment.speaker ? (assignments.get(segment.speaker) ?? null) : null;
}
export function voiceMap(c: Pick<Conversation, "speakers">) {
  return new Map(
    (c.speakers ?? []).flatMap((v) =>
      v.personId ? [[v.label, v.personId] as const] : [],
    ),
  );
}
export function perspective(text: string, name: string) {
  return [
    ...new Set(
      [
        ...text.matchAll(
          /\bmi\s+(padre|madre|t[ií][oa]|herman[oa]|prim[oa]|abuel[oa]|hij[oa]|pareja)\b/gi,
        ),
      ].map((m) => m[1].toLowerCase()),
    ),
  ].map((term) => `«mi ${term}» → ${term} de ${name}`);
}
export function speakerContext(
  segment: Segment,
  assignments: ReadonlyMap<string, string>,
  people: Person[] | ReadonlyMap<string, Person>,
) {
  const id = effectiveVoice(segment, assignments);
  const person = !id ? undefined : Array.isArray(people) ? people.find((p) => p.id === id) : people.get(id);
  if (!person)
    return segment.voiceOverride && !segment.voiceOverride.inherit
      ? "Hablante sin identificar"
      : segment.speaker || "Hablante sin identificar";
  return [
    person.name,
    segment.speaker,
    ...perspective(segment.text, person.name),
  ]
    .filter(Boolean)
    .join(" · ");
}

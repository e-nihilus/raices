import {
  directKind,
  normalizeName,
  type Library,
  type Person,
} from "@raices/shared";

const words = (value: string) =>
  normalizeName(value)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const contains = (text: string, name: string) =>
  !!name && (" " + text + " ").includes(" " + name + " ");
const names = (person: Person) =>
  [person.name, ...person.aliases].map(words).filter(Boolean);

export function candidatesFor(
  person: Person,
  people: Person[],
  search: string,
) {
  const term = words(search);
  const known = names(person);
  return people
    .filter(
      (p) =>
        p.id !== person.id &&
        (term
          ? names(p).some((n) => n.includes(term))
          : person.candidateIds.includes(p.id)),
    )
    .sort(
      (a, b) =>
        Number(names(b).some((n) => known.includes(n))) -
        Number(names(a).some((n) => known.includes(n))),
    )
    .slice(0, term ? 12 : 3);
}

export type Source = {
  continuation?: Source;
  citation?: string;
  revised?: boolean;
  disputed?: boolean;
  baseline?: boolean;
  narratorId?: string;
  confirmed?: boolean;
  id: string;
  title: string;
  quote: string;
  segment?: string;
  start?: number;
  speaker?: string | null;
  document?: boolean;
};
export function searchArchive(data: Library, question: string) {
  const q = words(question);
  const sources: Source[] = [];
  if (!q) return sources;
  const docs = data.documents || [];
  if (q === "que documentos tenemos")
    return docs.map(
      (d) =>
        ({
          id: d.id,
          title: d.title,
          quote: d.fileName,
          document: true,
        }) as Source,
    );
  const pending = q === "que historias siguen sin comprobar";
  const general = q === "que sabemos de nuestra familia";
  const branch = /\b(rama|patern[ao]|matern[ao])\b/.test(q);
  const role = branch ? undefined : q.match(/\b(madre|padre)\b/)?.[1];
  const terms = q
    .split(" ")
    .filter(
      (t) =>
        !/^(a|el|la|se|llama|pertenece|viene|los|las|un|una|es|de|del|en|por|que|quien|como|cuando|donde|era|fue|sabemos|sobre|mi|su|y|rama|familiar|patern[ao]|matern[ao]|madre|padre)$/.test(
          t,
        ),
    );
  const people = [
    ...data.people,
    ...data.conversations.flatMap((c) => c.pendingPeople || []),
    ...docs.flatMap((d) => d.people || []),
  ];
  const targets = people.filter((p) =>
    names(p).some(
      (n) =>
        terms.length &&
        (contains(terms.join(" "), n) || n.startsWith(terms.join(" ") + " ")),
    ),
  );
  const matches = (quote: string, linked: boolean) => {
    const text = words(quote);
    if (general || pending) return true;
    if (
      !terms.length ||
      !(
        linked ||
        terms.every((t) => contains(text, t)) ||
        targets.some((p) => names(p).some((n) => contains(text, n)))
      )
    )
      return false;
    if (branch)
      return /\b(por (?:la )?parte de (?:mi|su|la|el) (?:padre|madre)|(?:rama|lado|ti[oa]) (?:patern[oa]|matern[oa]))\b/.test(
        text,
      );
    if (role)
      return (
        contains(text, role) &&
        (linked ||
          [terms.join(" "), ...targets.flatMap(names)].some(
            (n) =>
              (contains(text, "se llama " + n) &&
                contains(text, "su " + role + " no es")) ||
              contains(text, role + " de " + n) ||
              contains(text, n + " tiene por " + role),
          ))
      );
    return true;
  };
  for (const item of [...data.conversations, ...docs]) {
    const audio = "segments" in item;
    const relations = audio
      ? (item.evidenceLinks ?? data.relationships ?? [])
      : item.relationships;
    const relevant = new Set(
      relations
        .filter((r) =>
          targets.some((p) =>
            role
              ? r.toId === p.id &&
                directKind(r.type) === (role === "madre" ? "mother" : "father")
              : r.fromId === p.id || r.toId === p.id,
          ),
        )
        .map((r) => r.claimId),
    );
    const base = { id: item.id, title: item.title };
    if ("segments" in item) {
      for (const [index, s] of item.segments.entries()) {
        const original = s.originalText ?? s.text;
        const voice = item.speakers?.find((v) => v.label === s.speaker);
        const narrator = data.people.find((p) => p.id === voice?.personId);
        const claims = item.claims.filter(
          (c) =>
            c.segmentId === s.id &&
            original.includes(c.originalQuote ?? c.quote),
        );
        if (
          pending &&
          !claims.some(
            (c) => c.certainty === "pending" || c.certainty === "contradictory",
          )
        )
          continue;
        const linked = claims.some(
          (c) =>
            relevant.has(c.id) ||
            (!role && !branch && targets.some((p) => p.id === c.personId)),
        );
        // Only bridge a split immediately after the branch cue, across the
        // same diarized voice. Keep each timestamp and literal independent.
        const next = item.segments[index + 1];
        const tail = next?.originalText ?? next?.text;
        if (
          branch &&
          s.speaker &&
          next?.speaker === s.speaker &&
          next.start >= s.end &&
          next.start - s.end <= 2 &&
          /por parte de mi (?:padre|madre)[, ]*$/i.test(original) &&
          /^(?:est[áa] |estaba |es )?mi (?:t[ií][oa]|prim[oa]|abuel[oa]) /i.test(
            tail,
          ) &&
          matches(original + " " + tail, false)
        ) {
          sources.push({
            ...base,
            quote: original,
            segment: s.id,
            start: s.start,
            speaker: narrator?.name ?? s.speaker,
            narratorId: narrator?.id,
            baseline: s.origin === "baseline",
            revised: s.originalText != null || next.originalText != null,
            disputed: item.claims.some(
              (c) =>
                [s.id, next.id].includes(c.segmentId) &&
                c.certainty === "contradictory",
            ),
            continuation: {
              ...base,
              quote: tail,
              segment: next.id,
              start: next.start,
              speaker: narrator?.name ?? s.speaker,
              baseline: next.origin === "baseline",
            },
          });
          continue;
        }
        if (
          matches(original, linked) ||
          (narrator &&
            targets.includes(narrator) &&
            role &&
            contains(words(original), "mi " + role))
        )
          sources.push({
            ...base,
            quote: original,
            ...(s.origin === "baseline" && { baseline: true }),
            ...(s.originalText != null && { revised: true }),
            ...(claims.some((c) => c.certainty === "contradictory") && {
              disputed: true,
            }),
            ...(narrator && { narratorId: narrator.id }),
            segment: s.id,
            start: s.start,
            speaker: narrator?.name ?? s.speaker,
          });
      }
    } else
      for (const c of item.claims) {
        if (
          pending &&
          c.certainty !== "pending" &&
          c.certainty !== "contradictory"
        )
          continue;
        if (
          (c.originalQuote ?? c.quote) &&
          (item.originalText ?? item.text).includes(
            c.originalQuote ?? c.quote,
          ) &&
          matches(c.originalQuote ?? c.quote, relevant.has(c.id))
        )
          sources.push({
            ...base,
            document: true,
            citation: c.id,
            quote: c.originalQuote ?? c.quote,
            revised: c.originalQuote != null,
            disputed: c.certainty === "contradictory",
            confirmed: c.certainty === "confirmed",
            baseline: item.origin === "baseline",
          });
      }
  }
  return sources;
}

import {
  directKind,
  familyVariant,
  type EvidenceInfo,
  type Library,
  type Person,
} from "@raices/shared";

import { words, parseQuestion } from "./archive-intent";
import { effectiveVoice, voiceMap } from "./speaker-review";
const disputed = (c: { certainty: string; evidence?: EvidenceInfo }) =>
  c.certainty === "contradictory" || c.evidence?.review === "contradictory";
const qualified = (c: { evidence?: EvidenceInfo }) =>
  !!c.evidence &&
  (c.evidence.reasoning !== "direct" ||
    c.evidence.stale ||
    (c.evidence.annotated && c.evidence.review === "pending"));
const contains = (text: string, name: string) =>
  !!name && (" " + text + " ").includes(" " + name + " ");
const names = (person: Person) =>
  [person.name, ...person.aliases].map(words).filter(Boolean);

export function candidatesFor(
  person: Person,
  people: Person[],
  search: string,
  more = false,
) {
  const term = words(search);
  const known = names(person);
  if (term)
    return people
      .filter(
        (p) => p.id !== person.id && names(p).some((n) => n.includes(term)),
      )
      .sort(
        (a, b) =>
          Number(names(b).some((n) => known.includes(n))) -
          Number(names(a).some((n) => known.includes(n))),
      );
  const ranked = person.matches?.map((m) => m.id) ?? person.candidateIds;
  const byId = new Map(people.map((p) => [p.id, p]));
  const candidates = ranked.flatMap((id) =>
    id !== person.id && byId.has(id) ? [byId.get(id)!] : [],
  );
  return more ? candidates : candidates.slice(0, 3);
}

type Reviewable = { certainty: string; evidence?: EvidenceInfo };
function reviewFlags(claims: Reviewable[]) {
  return {
    ...(claims.some(
      (c) =>
        c.certainty === "pending" ||
        (c.evidence?.annotated && c.evidence.review === "pending"),
    ) && { pending: true }),
    ...(claims.some(
      (c) => c.certainty === "inferred" || c.evidence?.reasoning === "inferred",
    ) && { inferred: true }),
    ...(claims.some((c) => c.evidence?.reasoning === "hypothesis") && {
      hypothesis: true,
    }),
    ...(claims.some((c) => c.certainty === "approximate") && {
      approximate: true,
    }),
  };
}

export type Source = {
  pending?: boolean;
  inferred?: boolean;
  hypothesis?: boolean;
  approximate?: boolean;
  continuation?: Source;
  citation?: string;
  revised?: boolean;
  correctedQuote?: string;
  disputed?: boolean;
  qualified?: boolean;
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
  const intent = parseQuestion(q);
  const branch =
    intent?.role === "rama" || /\b(rama|patern[ao]|matern[ao])\b/.test(q);
  const role =
    branch || intent?.role === "event"
      ? undefined
      : (intent?.role ?? q.match(/\b(madre|padre)\b/)?.[1]);
  const terms = intent
    ? intent.subject.split(" ")
    : q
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
    if (role && role !== "madre" && role !== "padre")
      return contains(text, role);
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
                (words(r.type) === role ||
                  (directKind(role) !== null &&
                    !familyVariant(r.type) &&
                    directKind(r.type) === directKind(role)))
              : r.fromId === p.id || r.toId === p.id,
          ),
        )
        .map((r) => r.claimId),
    );
    const base = { id: item.id, title: item.title };
    if ("segments" in item) {
      const voices = voiceMap(item);
      for (const [index, s] of item.segments.entries()) {
        const original = s.originalText ?? s.text;
        const voice = effectiveVoice(s, voices);
        const narrator = data.people.find((p) => p.id === voice);
        const claims = item.claims.filter(
          (c) =>
            c.segmentId === s.id &&
            original.includes(c.originalQuote ?? c.quote),
        );
        if (
          pending &&
          !claims.some(
            (c) => c.certainty === "pending" || disputed(c) || qualified(c),
          )
        )
          continue;
        const linked =
          (intent?.role === "event" &&
            item.events.some(
              (e) =>
                e.personIds.some((id) => targets.some((p) => p.id === id)) &&
                e.claimIds.some((id) => claims.some((c) => c.id === id)),
            )) ||
          claims.some(
            (c) =>
              relevant.has(c.id) ||
              (!role && !branch && targets.some((p) => p.id === c.personId)),
          );
        // Keep both literal fragments and reject cross-voice continuations.
        const next = item.segments[index + 1];
        const tail = next?.originalText ?? next?.text;
        if (
          s.speaker &&
          next?.speaker === s.speaker &&
          effectiveVoice(next, voices) === voice &&
          !(s.voiceOverride?.inherit === false && !voice) &&
          !(next.voiceOverride?.inherit === false && !voice) &&
          next.start >= s.end &&
          next.start - s.end <= 2 &&
          ((branch &&
            /por parte de mi (?:padre|madre)[, ]*$/i.test(original) &&
            /^(?:est[áa] |estaba |es )?mi (?:t[ií][oa]|prim[oa]|abuel[oa]) /i.test(
              tail,
            )) ||
            (intent?.role === "event" &&
              /(?:nació|nacio|murió|murio|falleció|fallecio|se casó|se caso)(?: en)?\s*$/iu.test(
                original,
              ) &&
              /^(?:en )?\d{4}(?:[.,!]|$| en )/u.test(tail)) ||
            (role &&
              / (?:es|era) (?:la |el )?(?:madre|padre|hij[oa]) de\s*$/iu.test(
                original,
              ) &&
              /^\p{Lu}\p{L}+(?: \p{Lu}\p{L}+){0,3}[.]?$/u.test(tail))) &&
          matches(original + " " + tail, false)
        ) {
          sources.push({
            ...base,
            ...reviewFlags(claims),
            quote: original,
            segment: s.id,
            start: s.start,
            speaker:
              narrator?.name ??
              (s.voiceOverride?.inherit === false ? null : s.speaker),
            narratorId: narrator?.id,
            baseline: s.origin === "baseline",
            revised: s.originalText != null || next.originalText != null,
            qualified: item.claims.some(
              (c) => [s.id, next.id].includes(c.segmentId) && qualified(c),
            ),
            disputed: item.claims.some(
              (c) => [s.id, next.id].includes(c.segmentId) && disputed(c),
            ),
            continuation: {
              ...base,
              ...reviewFlags(
                item.claims.filter((c) => c.segmentId === next.id),
              ),
              quote: tail,
              segment: next.id,
              start: next.start,
              speaker:
                narrator?.name ??
                (s.voiceOverride?.inherit === false ? null : s.speaker),
              baseline: next.origin === "baseline",
            },
          });
          continue;
        }
        if (
          matches(original, linked) ||
          (narrator &&
            targets.includes(narrator) &&
            ((role && contains(words(original), "mi " + role)) ||
              (intent?.role === "event" &&
                /^(?:yo )?(?:naci|me case|me mude|vivi|trabaje|estudie|emigre)\b/.test(
                  words(original),
                ))))
        )
          sources.push({
            ...base,
            ...reviewFlags(claims),
            quote: original,
            ...(s.origin === "baseline" && { baseline: true }),
            ...(s.originalText != null && {
              revised: true,
              correctedQuote: s.text,
            }),
            ...(claims.some(qualified) && { qualified: true }),
            ...(claims.some(disputed) && {
              disputed: true,
            }),
            ...(narrator && { narratorId: narrator.id }),
            segment: s.id,
            start: s.start,
            speaker:
              narrator?.name ??
              (s.voiceOverride?.inherit === false ? null : s.speaker),
          });
      }
    } else
      for (const c of item.claims) {
        if (
          pending &&
          c.certainty !== "pending" &&
          !disputed(c) &&
          !qualified(c)
        )
          continue;
        if (
          (c.originalQuote ?? c.quote) &&
          (item.originalText ?? item.text).includes(
            c.originalQuote ?? c.quote,
          ) &&
          matches(
            c.originalQuote ?? c.quote,
            relevant.has(c.id) ||
              (intent?.role === "event" &&
                item.events.some(
                  (e) =>
                    e.claimIds.includes(c.id) &&
                    e.personIds.some((id) => targets.some((p) => p.id === id)),
                )),
          )
        )
          sources.push({
            ...base,
            document: true,
            ...reviewFlags([c]),
            citation: c.id,
            quote: c.originalQuote ?? c.quote,
            revised:
              c.originalQuote != null ||
              c.originalStatement != null ||
              (item.originalText != null && !item.text.includes(c.quote)),
            ...(c.originalQuote != null &&
              item.text.includes(c.quote) && {
                correctedQuote: c.quote,
              }),
            disputed: disputed(c),
            qualified: qualified(c),
            confirmed: c.certainty === "confirmed",
            baseline: item.origin === "baseline",
          });
      }
  }
  return sources;
}

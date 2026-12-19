import { normalizeName, type Library, type Person } from "@raices/shared";
import { searchArchive, type Source } from "./archive-search";

const clean = (text: string) =>
  normalizeName(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const aliases = (person: Person) =>
  [person.name, ...person.aliases].map(clean).filter(Boolean);
const uncertain =
  /\b(no|nunca|tampoco|quizas?|creo|parece|posible|tal vez|si|seria|podria|duda|supongo|dicen|recuerdo mal|mentira|falso|pero|desconozco|corrijo|o)\b/;
const fallback =
  "No hay evidencia literal suficiente para responder con seguridad.";

type Answer = { text: string; sources: Source[] };

// Only render assertions whose complete subject, predicate and target can
// be recovered from the same source. Other hits remain reviewable excerpts.
export function answerArchive(data: Library, question: string): Answer {
  const hits = searchArchive(data, question);
  const expand = (s: Source) => (s.continuation ? [s, s.continuation] : [s]);
  const sources = hits.flatMap(expand);
  const q = clean(question);
  const intent =
    q.match(
      /^(?:quien (?:es|era) (?:la |el )?|como se llama (?:la |el )?)?(madre|padre) de (.+)$/,
    ) ??
    q.match(
      /^(?:de que |a que )(rama)(?: familiar)? (?:es|era|pertenece|viene) (.+)$/,
    );
  if (!intent)
    return {
      text: sources.length
        ? "Estas son las fuentes que coinciden con la consulta."
        : fallback,
      sources,
    };
  const [, role, subject] = intent;
  const people = [
    ...new Map(
      [
        ...data.people,
        ...data.conversations.flatMap((c) => c.pendingPeople ?? []),
        ...(data.documents ?? []).flatMap((d) => d.people ?? []),
      ].map((p) => [p.id, p]),
    ).values(),
  ];
  const find = (name: string) =>
    people.filter((p) =>
      aliases(p).some((n) => n === name || n.startsWith(name + " ")),
    );
  const targets = find(subject);
  if (targets.length > 1)
    return {
      text: "Hay varias personas con ese nombre. Añade apellidos o un apodo para distinguirlas.",
      sources,
    };
  const target = targets[0];
  const variants = new Set(
    [
      subject,
      ...(target ? [...aliases(target), clean(target.name).split(" ")[0]] : []),
    ].filter((n) => find(n).length < 2),
  );
  const results = new Map<string, Source[]>();
  let caution = false;
  for (const s of hits) {
    if (s.disputed || s.revised) {
      caution = true;
      continue;
    }
    if (s.document && !s.confirmed) continue;
    if (s.document) {
      const doc = data.documents?.find((d) => d.id === s.id);
      const full = doc?.originalText ?? doc?.text ?? "";
      const offset = full.indexOf(s.quote);
      // A confirmed substring can still be part of a denial or a question.
      const before = full.slice(0, offset).trimEnd();
      const after = full.slice(offset + s.quote.length).trimStart();
      if (
        offset < 0 ||
        full.lastIndexOf(s.quote) !== offset ||
        (before && !/[.!;]$/.test(before)) ||
        (after && !/[.!;]$/.test(s.quote) && !/^[.!;]/.test(after))
      ) {
        caution = true;
        continue;
      }
    }
    const literalText = expand(s)
      .map((part) => part.quote)
      .join(" ");
    // A contrast names both the excluded and the asserted parent. Only
    // accept a complete sentence with one named child and no other doubt.
    const contrast = literalText.match(
      /(?:^|[.!;]\s*)[^.!;?]*?\btiene un(?:a)? hij[oa] que se llama (\p{Lu}\p{L}+)(?:,? que es mi (?:prim|herman|sobrin)[oa])?,? (?:pero |y )?su (madre|padre) no es (\p{Lu}\p{L}+),? sino (?:que es )?(\p{Lu}\p{L}+)[.]?\s*$/u,
    );
    if (
      contrast &&
      contrast[2] === role &&
      variants.has(clean(contrast[1])) &&
      !/[¿?«»"“”]/.test(literalText) &&
      !uncertain.test(
        clean(literalText.replace(/(?:pero )?su (madre|padre) no es /, "")),
      ) &&
      new Set([contrast[1], contrast[3], contrast[4]].map(clean)).size === 3 &&
      find(clean(contrast[4])).length <= 1
    ) {
      const answer = `Según la fuente, ${contrast[4]} es ${role} de ${contrast[1]}.`;
      results.set(answer, [...(results.get(answer) ?? []), s]);
      continue;
    }
    // Keep other negations, quoted speech and questions out of automatic conclusions.
    if (/[¿?«»"“”]/.test(literalText) || uncertain.test(clean(literalText))) {
      caution = true;
      continue;
    }
    const add = (text: string) => {
      const list = results.get(text) ?? [];
      if (!list.includes(s)) list.push(...expand(s));
      results.set(text, list);
    };
    for (const sentence of literalText.split(/[.!;\n]+/)) {
      const line = clean(sentence);
      if (role === "rama") {
        const branch = line.match(
          /^(?:luego |y |pues )*por parte de mi (padre|madre) (?:esta |estaba |es )?mi (?:tio|tia|primo|prima|abuelo|abuela) (.+)$/,
        );
        if (!branch) continue;
        const named = branch[2].split(/ (?:con|y|que) /)[0];
        if (!variants.has(named)) continue;
        const perspective = s.narratorId ? s.speaker : "quien habla";
        add(
          `Según el testimonio, ${target?.name ?? named} pertenece a la rama ${branch[1] === "padre" ? "paterna" : "materna"} de ${perspective}.`,
        );
        continue;
      }
      const direct = line.match(
        /^(.+?) (?:es|era) (?:la |el )?(madre|padre) de (.+)$/,
      );
      const reverse = line.match(
        /^(?:la |el )?(madre|padre) de (.+?) (?:es|era|se llama) (.+)$/,
      );
      const relative = line.match(
        /^mi (madre|padre) (?:es|era|se llama) (.+)$/,
      );
      const name =
        direct && direct[2] === role && variants.has(direct[3])
          ? direct[1]
          : reverse && reverse[1] === role && variants.has(reverse[2])
            ? reverse[3]
            : relative &&
                relative[1] === role &&
                target &&
                target.id === s.narratorId
              ? relative[2]
              : null;
      if (!name) continue;
      const candidates = find(name);
      if (candidates.length !== 1 || candidates[0].id === target?.id) {
        caution = true;
        continue;
      }
      // Preserve the name actually cited, without borrowing a surname from the tree.
      const literal =
        sentence
          .match(/[\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)*/gu)
          ?.join(" ")
          .split(/\s+/) ?? [];
      const count = name.split(" ").length;
      const person = (
        direct ? literal.slice(0, count) : literal.slice(-count)
      ).join(" ");
      if (clean(person) !== name) continue;
      add(
        `Según la fuente, ${person} es ${role} de ${target?.name ?? subject}.`,
      );
    }
  }
  if (results.size > 1)
    return {
      text: "Las fuentes ofrecen versiones distintas. Revisa las citas antes de elegir una.",
      sources,
    };
  if (caution || !results.size) return { text: fallback, sources };
  const [[text, evidence]] = [...results];
  return { text, sources: evidence };
}

// Answer each part independently so a citation cannot support the wrong person.
export function answerQuestions(data: Library, input: string): Answer[] {
  return input
    .split(/\s+y\s+(?=¿?(?:qui[eé]n |de qu[eé] rama |c[oó]mo se llama ))/i)
    .map((part) => answerArchive(data, part));
}

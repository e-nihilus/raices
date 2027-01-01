import { formatTime, type Library, type Person } from "@raices/shared";
import {
  eventMeaning,
  questionMeaning,
  relatedPassages,
} from "./archive-meaning";
import { searchArchive, type Source } from "./archive-search";

import {
  words as clean,
  parseQuestion,
  roles,
  actionAtStart,
} from "./archive-intent";
const directKin = new RegExp(
  `^(.+?) (?:es|era) (?:la |el )?(${roles}) de (.+)$`,
);
const reverseKin = new RegExp(
  `^(?:la |el )?(${roles}) de (.+?) (?:es|era|se llama) (.+)$`,
);
const relativeKin = new RegExp(`^mi (${roles}) (?:es|era|se llama) (.+)$`);
const firstPerson: Record<string, string> = {
  naci: "nacio",
  "me case": "se caso",
  "me mude": "se mudo",
  vivi: "vivio",
  trabaje: "trabajo",
  estudie: "estudio",
  emigre: "emigro",
};
const hasDate =
  /\b(?:[12]\d{3}|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/;
const hasPlace =
  /\b(?:en|a|desde) (?!el ano|los anos|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)[a-z]/;
const aliases = (person: Person) =>
  [person.name, ...person.aliases].map(clean).filter(Boolean);
const uncertain =
  /\b(no|nunca|tampoco|quizas?|creo|parece|posible|tal vez|si|seria|podria|duda|supongo|dicen|recuerdo mal|mentira|falso|pero|desconozco|corrijo|o)\b/;
const fallback =
  "No hay evidencia literal suficiente para responder con seguridad.";

type Answer = {
  supported?: true;
  text: string;
  sources: Source[];
  choices?: Person[];
  testimony?: boolean;
  versions?: { text: string; sources: Source[] }[];
};

// Only render assertions whose complete subject, predicate and target can
// be recovered from the same source. Other hits remain reviewable excerpts.
export function answerArchive(
  data: Library,
  question: string,
  selectedId?: string,
  mode: "exact" | "hybrid" = "hybrid",
): Answer {
  const hybrid = mode === "hybrid";
  if (hybrid) {
    data = {
      ...data,
      conversations: data.conversations.filter((c) => c.status === "ready"),
      documents: data.documents?.filter((d) => d.status === "ready"),
    };
    const related = relatedPassages(data, question);
    if (related)
      return {
        text: related.length
          ? "Estos fragmentos tratan temas relacionados con tu pregunta."
          : fallback,
        sources: related,
      };
    question = questionMeaning(question);
  }
  const hits = searchArchive(data, question);
  const expand = (s: Source) => (s.continuation ? [s, s.continuation] : [s]);
  const sources = hits.flatMap(expand);
  const intent = parseQuestion(question);
  if (!intent)
    return {
      text: sources.length
        ? "Estas son las fuentes que coinciden con la consulta."
        : fallback,
      sources,
    };
  const { role, subject } = intent;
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
  const targets = intent.context ? [] : find(subject);
  const target =
    targets.length === 1
      ? targets[0]
      : targets.find((p) => p.id === selectedId);
  if (targets.length > 1 && !target)
    return {
      text: "Hay varias personas con ese nombre. ¿A cuál te refieres?",
      choices: targets,
      sources: [],
    };

  const variants = new Set(
    [
      subject,
      ...(target ? [...aliases(target), clean(target.name).split(" ")[0]] : []),
    ].filter((n) => find(n).length < 2),
  );
  const matchingHits: Source[] = [];
  const results = new Map<string, Source[]>();
  let caution = false;
  for (const s of hits) {
    if (
      targets.length > 1 &&
      s.narratorId !== target?.id &&
      ![...variants].some((n) =>
        (
          " " +
          clean(s.quote + " " + (s.continuation?.quote ?? "")) +
          " "
        ).includes(" " + n + " "),
      )
    )
      continue;
    matchingHits.push(...expand(s));
    if (
      s.disputed ||
      s.revised ||
      s.qualified ||
      (role === "pareja" &&
        /\b(?:ex[ -]?(?:pareja|conyuge|espos[oa]|marido|mujer)|pareja anterior|antigua pareja)\b/.test(
          clean(s.quote),
        ))
    ) {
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
      if (role === "event" && intent.context) {
        const mentionsContext = (" " + line + " ").includes(
          " en " + subject + " ",
        );
        if (
          mentionsContext &&
          line
            .split(" ")
            .some((_, i, parts) =>
              actionAtStart.test(parts.slice(i, i + 2).join(" ")),
            )
        ) {
          add(`Según la fuente, «${sentence.trim()}».`);
        }
        continue;
      }
      if (role === "event") {
        const name = [...variants]
          .sort((a, b) => b.length - a.length)
          .find((n) => line.startsWith(n + " "));
        const literalRest = name
          ? line.slice(name.length + 1)
          : line.replace(/^yo /, "");
        const rest = hybrid ? eventMeaning(literalRest) : literalRest;
        const first =
          target && s.narratorId === target.id && !name
            ? Object.keys(firstPerson).find(
                (k) => rest.startsWith(k + " ") || rest === k,
              )
            : undefined;
        const action = name
          ? rest.match(actionAtStart)?.[1]
          : first
            ? firstPerson[first]
            : undefined;
        if (!action || (intent.action && intent.action !== action)) continue;
        if (
          intent.focus &&
          /cuando|fecha|ano/.test(intent.focus) &&
          !hasDate.test(rest)
        )
          continue;
        if (
          intent.focus &&
          /donde|ciudad|lugar/.test(intent.focus) &&
          !hasPlace.test(rest)
        )
          continue;
        add(
          first
            ? `${s.speaker} cuenta «${sentence.trim()}».`
            : `Según la fuente, «${sentence.trim()}».`,
        );
        continue;
      }
      if (role === "rama") {
        const branch = line.match(
          /^(?:luego |y |pues )*por parte de mi (padre|madre) (?:esta |estaba |es )?mi (?:tio|tia|primo|prima|abuelo|abuela) (.+)$/,
        );
        if (!branch) {
          const reverse = line.match(
            /^(?:mi |el |la )?(?:tio|tia|primo|prima|abuelo|abuela) (.+?) (?:es|era) (?:por parte de mi (padre|madre)|del lado (materno|paterno))$/,
          );
          if (reverse && variants.has(reverse[1]))
            add(
              `Según el testimonio, ${target?.name ?? reverse[1]} pertenece a la rama ${reverse[2] === "padre" || reverse[3] === "paterno" ? "paterna" : "materna"} de ${s.narratorId ? s.speaker : "quien habla"}.`,
            );
          continue;
        }
        const named = branch[2].split(/ (?:con|y|que) /)[0];
        if (!variants.has(named)) continue;
        const perspective = s.narratorId ? s.speaker : "quien habla";
        add(
          `Según el testimonio, ${target?.name ?? named} pertenece a la rama ${branch[1] === "padre" ? "paterna" : "materna"} de ${perspective}.`,
        );
        continue;
      }
      const direct = line.match(directKin);
      const reverse = line.match(reverseKin);
      const relative = line.match(relativeKin);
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
        `Según la fuente, ${person} es ${role.replace(/^ti([oa])$/, "tí$1")} de ${target?.name ?? subject}.`,
      );
    }
  }
  const versions = [...results].map(([text, sources]) => ({ text, sources }));
  if (results.size > 1 || (caution && results.size))
    return {
      text: caution
        ? "Hay fuentes que requieren revisión. Contrasta los fragmentos."
        : role === "event" &&
            !["nacio", "murio", "fallecio"].includes(intent.action ?? "")
          ? "Acontecimientos citados en las fuentes."
          : "Las fuentes ofrecen versiones distintas. Revisa las citas antes de elegir una.",
      versions,
      sources: matchingHits,
    };
  if (caution || !results.size)
    return { text: fallback, sources: matchingHits };
  const [[text, evidence]] = [...results];
  return { text, sources: evidence, supported: true };
}

export function archiveParts(input: string) {
  const scoped = input
    .trim()
    .replace(/^«|»$/g, "")
    .match(/^seg[uú]n el recuerdo\s+(.+?),\s*(.+)$/is);
  const query = (scoped?.[2] ?? input).replace(
    /\?\s*(?:indica|incluye|dime)\s+(?:los )?(?:minutos|tiempos|qu[eé] queda por confirmar).*$/is,
    "?",
  );
  const parts = query.split(
    /(?:\s+y\s+|\?\s*)(?=¿?(?:qui[eé]n |de qu[eé] (?:rama|lado) |c[oó]mo se llama |cu[aá]ndo |qu[eé] ocurri[oó] ))/i,
  );
  return { scoped, query, parts };
}

// Answer each part independently so a citation cannot support the wrong person.
export function answerQuestions(
  data: Library,
  input: string,
  choices: Record<number, string> = {},
): Answer[] {
  const { scoped, query, parts } = archiveParts(input);
  if (scoped)
    data = {
      ...data,
      documents: [],
      conversations: data.conversations.filter(
        (c) => clean(c.title) === clean(scoped[1]),
      ),
    };
  return parts.map((part, index) => {
    const answer = answerArchive(data, part, choices[index]);
    if (
      (!scoped && query === input) ||
      answer.choices ||
      answer.versions ||
      !answer.sources.length ||
      !answer.text.startsWith("Según")
    )
      return answer;
    const times = [
      ...new Set(
        answer.sources.flatMap((s) =>
          s.start == null ? [] : [formatTime(s.start)],
        ),
      ),
    ];
    if (!times.length) return answer;
    return {
      ...answer,
      testimony: true,
      text: times.join(", ") + " · " + answer.text,
    };
  });
}

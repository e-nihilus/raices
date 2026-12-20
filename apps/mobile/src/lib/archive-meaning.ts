import type { Library } from "@raices/shared";
import { words } from "./archive-intent";
import { searchArchive } from "./archive-search";

// Only expand the predicate. Names and the displayed quote remain literal.
export function eventMeaning(rest: string) {
  return rest
    .replace(/^vino al mundo\b/, "nacio")
    .replace(/^contrajo matrimonio\b/, "se caso")
    .replace(/^(?:perdio la vida|fallecio)\b/, "murio")
    .replace(/^cambio de residencia\b/, "se mudo");
}
export function questionMeaning(question: string) {
  const q = words(question);
  const noun = q.match(
    /^(?:(?:cual es|cual fue) (?:el |la )?)?(fecha|ano|lugar) de (nacimiento|defuncion|fallecimiento|matrimonio|boda|mudanza) de (.+)$/,
  );
  if (noun) {
    const action: Record<string, string> = {
      nacimiento: "nacio",
      defuncion: "murio",
      fallecimiento: "murio",
      matrimonio: "se caso",
      boda: "se caso",
      mudanza: "se mudo",
    };
    return "en que " + noun[1] + " " + action[noun[2]] + " " + noun[3];
  }
  return q
    .replace(
      /^(quien (?:es|era) |como se llama )(?:la )?(?:mama|progenitora) de /,
      "$1madre de ",
    )
    .replace(
      /^(quien (?:es|era) |como se llama )(?:el )?(?:papa|progenitor) de /,
      "$1padre de ",
    )
    .replace(
      /^(cuando|donde|en que (?:ano|fecha|ciudad|lugar)|cuando y donde) (.+)$/,
      (_, focus, rest) => focus + " " + eventMeaning(rest),
    );
}

const topics = [
  "colegio escuela clase aulas aula instituto estudios estudie estudio",
  "trabajo empleo oficio profesion fabrica taller",
  "infancia ninez pequeno pequena nino nina",
  "mudanza traslado mudamos mude mudo",
  "boda matrimonio casaron casamos",
  "viaje viajes vacaciones viajamos",
  "guerra posguerra conflicto",
].map((group) => new Set(group.split(" ")));
function concepts(tokens: string[]) {
  return topics.flatMap((group, i) =>
    tokens.some((t) => group.has(t)) ? [i] : [],
  );
}

// Build the sparse index only for topical requests, from this snapshot alone.
// Unknown terms (including names) must match literally. Never infer a fact.
export function relatedPassages(data: Library, question: string) {
  const request = words(question).match(
    /^(?:recuerdos|historias|que sabemos|que se cuenta|que recuerdas) (?:del?|sobre) (.+)$/,
  );
  if (!request) return;
  const tokens = request[1]
    .split(" ")
    .filter((t) => !/^(el|la|los|las|de|del|y|en|su|mi)$/.test(t));
  const wanted = concepts(tokens);
  if (!wanted.length) return;
  const required = tokens.filter((t) => !topics.some((g) => g.has(t)));
  return searchArchive(data, "¿Qué sabemos de nuestra familia?")
    .flatMap((source) => {
      if (
        (source.revised && !source.correctedQuote) ||
        source.disputed ||
        source.qualified ||
        (source.document && !source.confirmed)
      )
        return [];
      const terms = words(source.correctedQuote ?? source.quote).split(" ");
      const vector = concepts(terms);
      if (
        !required.every((t) => terms.includes(t)) ||
        !wanted.every((i) => vector.includes(i))
      )
        return [];
      const cosine = wanted.length / Math.sqrt(wanted.length * vector.length);
      const exact =
        tokens.filter((t) => terms.includes(t)).length / tokens.length;
      return [{ source, score: cosine + exact }];
    })
    .sort((a, b) => b.score - a.score)
    .map((hit) => hit.source);
}

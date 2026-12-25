import type { Library } from "@raices/shared";
import { parseQuestion, roles, words } from "./archive-intent";
import { questionMeaning } from "./archive-meaning";
import { recordingAnswers } from "./recording-archive";
import { wakePhrase } from "./wake-phrase";

export const assistantName = wakePhrase.split(",").at(-1)!.trim();
export const followSeconds = 6;
export const recentSeconds = 15;
export type Dialogue = {
  query: string;
  spoken: string;
  origin: "archive" | "recent" | "guide";
  subject?: string;
  action?: string;
  person?: string;
  source?: string;
  recent?: string;
  excerpt?: string;
};
const relationship = new RegExp(
  `^(?:quien (?:es|era) |como se llama )?(?:su |el |la )?(${roles})$`,
);
const event =
  /^(cuando|donde|en que ano|en que ciudad|en que fecha|en que lugar)(?: (nacio|murio|fallecio|se caso|se mudo|vivio|trabajo|estudio|emigro))?(?: (?:el|ella))?$/;
const priorAudio =
  /\b(?:acaba(?:n|mos|s)? de (?:decir|contar|mencionar|hablar)|(?:estabamos hablando|estabamos contando|estaba contando|acabamos de oir|acabo de decir|acabo de contar|se ha mencionado|hemos dicho|han dicho|ha dicho|has dicho antes)|(?:dijo|dijimos|dijeron|se dijo|mencionaron|se menciono) (?:ahora|antes|hace|recien|la|el)|(?:esta conversacion|esta charla|ultimos (?:15|quince) segundos|lo que acabas de oir))\b/;

export function voiceIntent(text: string, follow: boolean) {
  let q = words(text);
  const name = words(assistantName);
  const wake = words(wakePhrase);
  const restart = q.startsWith(wake + " ");
  if (restart) q = q.slice(wake.length + 1);
  if (q.endsWith(" " + name)) q = q.slice(0, -name.length - 1);
  if (
    /^(?:muchas )?gracias(?: por (?:todo|la ayuda))?$|^(?:ya esta|eso es todo|terminar consulta|cerrar consulta|cancelar|hasta luego|adios|nada mas)$/.test(
      q,
    )
  )
    return { kind: "close" } as const;
  if (
    follow &&
    !restart &&
    !text.includes("?") &&
    !/^(?:(?:y|o) )?(?:cuando|donde|como|que|quien|quienes|cual|cuantos?|cuantas?|por que|de que|de donde|en que|me puedes|dime|repite|repitelo|recuerdas|hablame|segun|sobre|su)\b/.test(
      q,
    )
  )
    return { kind: "conversation" } as const;
  return {
    kind: "ask",
    restart,
    recent: priorAudio.test(q),
    query: restart ? q : text.trim(),
  } as const;
}
function uniqueName(library: Library, value: string) {
  const named = library.people.filter((p) =>
    [p.name, ...p.aliases].some((alias) => words(alias) === value),
  );
  return named.length === 1 ? named[0].name : undefined;
}

export function respond(
  library: Library,
  query: string,
  previous?: Dialogue,
  heard?: string,
): Dialogue {
  const q = words(query).replace(/^y /, "");
  const guide = (spoken: string): Dialogue => ({
    query,
    spoken,
    origin: "guide",
  });
  if (
    /^(?:de donde (?:lo sabes|sale eso|sacaste eso)|cual es la fuente|en que (?:fuente|documento|recuerdo)|quien lo dijo)$/.test(
      q,
    )
  ) {
    return previous?.source
      ? { ...previous, query, origin: "guide", spoken: previous.source }
      : guide("No tengo una fuente concreta para esa pregunta.");
  }
  if (/^(?:repite|repitelo|puedes repetirlo|que has dicho)$/.test(q))
    return previous ?? guide("¿Qué te gustaría consultar?");
  if (priorAudio.test(q)) {
    if (heard === undefined)
      return guide(
        "El contexto reciente está desactivado. Puedes activarlo en la pantalla de grabación con permiso de todos.",
      );
    if (!heard)
      return guide("Todavía no hay conversación reciente disponible.");
    const sentences =
      heard
        .match(/[^.!?]+[.!?]*/g)
        ?.map((s) => s.trim())
        .filter(Boolean) ?? [];
    const terms = q
      .split(" ")
      .filter(
        (t) =>
          t.length >= 4 &&
          !/^(?:acaba|decir|contar|dijo|dicho|esta|sobre|antes|ahora|hace|abuela|abuelo|madre|padre)$/.test(
            t,
          ),
      );
    const excerpt =
      sentences
        .filter((s) => terms.some((t) => words(s).split(" ").includes(t)))
        .at(-1) ??
      sentences.at(-1) ??
      heard;
    const people = library.people.filter((p) =>
      [p.name, ...p.aliases].some(
        (a) =>
          words(a) &&
          (" " + words(excerpt) + " ").includes(" " + words(a) + " "),
      ),
    );
    const action = words(excerpt).match(
      /\b(nacio|murio|fallecio|se caso|se mudo|vivio|trabajo|estudio|emigro)\b/,
    )?.[1];
    return {
      query,
      origin: "recent",
      spoken:
        "En esta conversación se oyó: «" +
        excerpt +
        "». No puedo confirmar quién habló.",
      recent: heard,
      excerpt,
      source: "Es de esta conversación, no del archivo familiar.",
      subject: people.length === 1 ? people[0].name : undefined,
      action,
    };
  }
  let resolved = query;
  const follow = event.exec(q);
  const kin = relationship.exec(q);
  if (
    follow &&
    previous?.excerpt &&
    (!follow[2] || previous.action === follow[2])
  ) {
    const place = /donde|lugar|ciudad/.test(follow[1]);
    const line = words(previous.excerpt);
    const supported = place
      ? /\b(?:en|a|desde) [a-z]+/.test(line)
      : /\b(?:[12]\d{3}|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/.test(
          line,
        );
    return {
      ...previous,
      origin: "recent",
      query,
      spoken: supported
        ? "En esta conversación se oyó «" + previous.excerpt + "»."
        : "En ese fragmento no distingo " +
          (place ? "el lugar" : "la fecha") +
          " con seguridad.",
    };
  }
  if (follow) {
    const action = follow[2] || previous?.action;
    const subject = follow[2]
      ? previous?.person || previous?.subject
      : previous?.subject;
    if (!action || !subject)
      return guide("¿De qué persona y acontecimiento hablamos?");
    const focus =
      (
        {
          donde: "dónde",
          cuando: "cuándo",
          "en que ano": "en qué año",
        } as Record<string, string>
      )[follow[1]] ?? follow[1];
    const verb =
      (
        {
          nacio: "nació",
          murio: "murió",
          fallecio: "falleció",
          "se caso": "se casó",
          "se mudo": "se mudó",
          vivio: "vivió",
          trabajo: "trabajó",
          estudio: "estudió",
          emigro: "emigró",
        } as Record<string, string>
      )[action] ?? action;
    resolved =
      "¿" +
      focus[0].toUpperCase() +
      focus.slice(1) +
      " " +
      verb +
      " " +
      (uniqueName(library, words(subject)) ?? subject) +
      "?";
  } else if (kin) {
    if (!previous?.subject)
      return guide("¿De quién quieres consultar ese parentesco?");
    resolved = kin[1] + " de " + previous.subject;
  } else if (previous && /^y /i.test(words(query))) {
    const other = uniqueName(library, q.replace(/^de /, ""));
    const last = parseQuestion(questionMeaning(previous.query));
    if (other && last)
      resolved = last.action
        ? [last.focus, last.action, other].join(" ")
        : last.role + " de " + other;
    else resolved = query.replace(/^\s*¿?y\s+/i, "");
  }
  const input = parseQuestion(questionMeaning(resolved));
  const answers = recordingAnswers(library, resolved);
  const first = answers.length === 1 ? answers[0] : undefined;
  const usable =
    first && !first.choices && !first.versions && first.sources.length > 0;
  const source = usable ? first.sources[0] : undefined;
  const subject =
    input && !input.context && !first?.choices && answers.length === 1
      ? input.subject
      : undefined;
  const relation = usable
    ? first.text.match(/^Según la fuente, (.+?) es /)?.[1]
    : undefined;
  const spoken = answers.map((a) => a.text).join(" ");
  return {
    query: resolved,
    spoken:
      spoken.length > 500
        ? "Consulta las respuestas y sus fuentes en pantalla."
        : spoken,
    origin: "archive",
    subject,
    action: input?.action,
    person: relation ? uniqueName(library, words(relation)) : undefined,
    source: source
      ? "La fuente es " +
        source.title.slice(0, 120) +
        ". " +
        source.quote.slice(0, 240)
      : undefined,
  };
}

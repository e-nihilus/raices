import { formatTime, type Library } from "@raices/shared";
import { words, parseQuestion, roles } from "./archive-intent";
import { questionMeaning } from "./archive-meaning";
import { effectiveVoice, voiceMap } from "./speaker-review";
import { recordingAnswers } from "./recording-archive";
import type { Passage } from "./session-transcript";
import type { Dialogue } from "./voice-dialogue";

const missing = "No tengo pruebas suficientes para responder con seguridad.";
const compare =
  /\b(coincide|coinciden|contrasta|compara|contradice|contradicciones|es cierto|es verdad)\b/;
const beginning = /\b(al principio|al inicio|al empezar|primeros minutos)\b/;
const ago = /hace (\d+|un|dos|tres|cuatro|cinco|diez) minutos?\b/;
const about =
  /\b(?:sobre|acerca de|(?:hablamos|hablando|hablado|dijimos|se dijo|contamos) de) (.+)$/;
const mentioned =
  /\b(?:esa persona|la persona de la que (?:estamos )?hablando|la persona de la que hablamos|de quien hablamos|de quien estamos hablando|que sabemos de ella|que sabemos de el)\b/;
const action =
  /\b(nacio|murio|fallecio|se caso|se mudo|vivio|trabajo|estudio|emigro)\b/;
const relation = new RegExp(
  "^.+? (?:es|era) (?:la |el )?(" + roles + ") de (.+)$",
);
export const sessionQuestion = (q: string) =>
  compare.test(q) ||
  beginning.test(q) ||
  ago.test(q) ||
  mentioned.test(q) ||
  /\b(?:hemos hablado|hemos contado|se hablo|nos conto|comentamos|se comento|esta grabacion)\b/.test(
    q,
  );

function peopleIn(library: Library, line: string) {
  const clean = " " + words(line) + " ";
  return library.people.filter((p) =>
    [p.name, ...p.aliases].some(
      (alias) => words(alias) && clean.includes(" " + words(alias) + " "),
    ),
  );
}

function currentLibrary(library: Library, parts: Passage[]): Library {
  return {
    people: library.people,
    documents: [],
    conversations: [
      {
        id: "live",
        title: "Esta conversación",
        status: "ready",
        createdAt: "",
        error: null,
        summary: "",
        duration: parts.at(-1)?.end ?? 0,
        claims: [],
        events: [],
        bookmarks: [],
        segments: parts.map((p, i) => ({ ...p, id: String(i), speaker: "" })),
      },
    ],
  };
}

function inferredQuestion(library: Library, text: string) {
  const line = words(text);
  const kin = line.match(relation);
  if (kin) return kin[1] + " de " + kin[2];
  const event = line.match(action);
  if (!event) return;
  const name = line.slice(0, event.index).trim();
  if (!name || peopleIn(library, name).length > 1) return;
  return (
    (/\b[12]\d{3}\b/.test(line) ? "cuando " : "donde ") + event[1] + " " + name
  );
}

export function evidenceAnswer(
  library: Library,
  query: string,
  parts: Passage[] | undefined,
  recall: boolean,
  incomplete: boolean,
  at?: number,
): Dialogue {
  const q = words(query);
  const guide = (spoken = missing): Dialogue => ({
    query,
    origin: "guide",
    spoken,
  });
  const comparison = compare.test(q);
  const contextual = recall || sessionQuestion(q);
  const explicitArchive =
    /\b(?:segun el archivo|en el archivo familiar)\b/.test(q) && !comparison;
  if (contextual && !parts)
    return guide(
      "El contexto de la conversación está desactivado. No sé qué se ha dicho.",
    );
  if (contextual && incomplete)
    return guide(
      "Faltan fragmentos de la conversación. No puedo comprobarlo con seguridad.",
    );
  const sentences = (parts ?? [])
    .flatMap((p) =>
      (p.text.match(/[^.!?]+[.!?]*/g) ?? []).map((text) => ({
        ...p,
        text: text.trim(),
      })),
    )
    .filter((p) => words(p.text));
  let scope = sentences;
  if (beginning.test(q)) scope = scope.filter((p) => p.start < 60);
  const offset = q.match(ago)?.[1];
  if (offset) {
    const numbers: Record<string, number> = {
      un: 1,
      dos: 2,
      tres: 3,
      cuatro: 4,
      cinco: 5,
      diez: 10,
    };
    const target = (at ?? -1) - (numbers[offset] ?? Number(offset)) * 60;
    if (target < 0) return guide("No tengo conversación de ese momento.");
    scope = scope.filter((p) => p.start <= target + 12 && p.end >= target - 12);
  }
  let resolved = query;
  let archiveData = library;
  let attribution = "";
  const implicit = mentioned.test(q) && !comparison;
  const last = scope.at(-1);
  if (implicit) {
    const names = peopleIn(library, last?.text ?? "");
    if (names.length !== 1)
      return guide("No sé a qué persona te refieres. ¿Puedes decir su nombre?");
    if (!/^(?:que sabemos|que sabes|hablame|cuentame|dime algo)/.test(q))
      return guide("¿Qué dato quieres comprobar? Dime la persona y el hecho.");
    resolved = "historia de " + names[0].name;
  } else if (comparison) {
    if (!last)
      return guide(
        "No tengo una afirmación de esta conversación que pueda contrastar.",
      );
    const previousYear = /\bel ano pasado$/.test(q);
    const qualifier = q.replace(/ el ano pasado$/, "");
    const narrator = qualifier.match(
      /\b(?:nos )?(?:conto|dijo|relato) (.+)$/,
    )?.[1];
    if (narrator || previousYear) {
      const matches = library.people.filter((p) =>
        [p.name, ...p.aliases].some((alias) => words(alias) === narrator),
      );
      if (narrator && matches.length !== 1)
        return guide(
          "No puedo identificar con seguridad a quien contó esa historia.",
        );
      const speaker = matches[0];
      const year = new Date().getFullYear() - 1;
      archiveData = {
        ...library,
        documents: [],
        conversations: library.conversations.flatMap((c) => {
          if (previousYear && new Date(c.createdAt).getFullYear() !== year)
            return [];
          if (!speaker) return [c];
          const voices = voiceMap(c);
          return [
            {
              ...c,
              segments: c.segments.filter(
                (s) => effectiveVoice(s, voices) === speaker.id,
              ),
            },
          ];
        }),
      };
      attribution =
        (speaker ? "Voz asignada a " + speaker.name + ". " : "") +
        (previousYear ? "Recuerdo guardado en " + year + ". " : "");
    }
    // Never use a different person's statement to support the requested comparison.
    if (
      /[?¿]/.test(last.text) ||
      /\b(?:no|quizas|creo|parece|tal vez|supongo)\b/.test(words(last.text)) ||
      peopleIn(
        library,
        narrator ? qualifier.slice(0, -narrator.length) : qualifier,
      ).some((person) => !peopleIn(library, last.text).includes(person)) ||
      /\b(?:es verdad que|es cierto que|ayer)\b/.test(q)
    )
      return guide(
        "No puedo verificar esa comparación con las fuentes disponibles.",
      );
    const inferred = inferredQuestion(library, last.text);
    if (!inferred)
      return guide(
        "No puedo identificar el dato que quieres comparar. Indica una persona y un hecho.",
      );
    resolved = inferred;
    scope = [last];
  } else if (contextual) {
    const clean = q
      .replace(
        /\b(?:en esta (?:conversacion|charla|grabacion)|al principio|al inicio|al empezar)\b/g,
        "",
      )
      .trim();
    if (parseQuestion(questionMeaning(clean))) resolved = clean;
    else {
      const topic = clean.match(about)?.[1];
      if (topic) {
        scope = scope.filter((p) =>
          (" " + words(p.text) + " ").includes(" " + topic + " "),
        );
      } else {
        const requested = peopleIn(library, clean);
        if (requested.length)
          scope = scope.filter((p) =>
            requested.every((person) =>
              peopleIn(library, p.text).includes(person),
            ),
          );
        // Only a request for a literal recap can use the first or last line.
        const recap =
          /^(?:que |de que |que nos |sobre que |que se )?(?:nos |se )?(?:acaba(?:n|mos|s)? de (?:decir|contar|mencionar|hablar)|acabo de (?:decir|contar)|dijo|dijeron|dijimos|dicho|menciono|mencionaron|contaron|conto|hemos (?:dicho|hablado|contado)|hablamos|hablo|estabamos (?:hablando|contando)|estaba contando|ha dicho|han dicho|has dicho|comento|comentamos|se ha mencionado)(?: (?:el abuelo|la abuela|mi abuelo|mi abuela|antes|ahora|de (?:esta|la) (?:conversacion|charla|grabacion)|hace (?:\d+|un|dos|tres|cuatro|cinco|diez) minutos?))*$/;
        if (!recap.test(clean.replace(/ +/g, " "))) return guide();
      }
      const p = beginning.test(q) ? scope[0] : scope.at(-1);
      if (!p || p.text.length > 355)
        return guide(
          "No encuentro un fragmento que responda a eso en esta conversación.",
        );
      const people = peopleIn(library, p.text);
      return {
        query,
        origin: "recent",
        excerpt: p.text,
        subject: people.length === 1 ? people[0].name : undefined,
        action: words(p.text).match(action)?.[1],
        spoken:
          "En esta conversación se oyó: «" +
          p.text +
          "». No puedo confirmar quién habló.",
        source: "Esta conversación · " + formatTime(p.start),
      };
    }
  }
  if (explicitArchive)
    resolved = q
      .replace(
        /\b(?:segun el archivo(?: familiar)?|en el archivo familiar)\b/g,
        "",
      )
      .trim();
  resolved = resolved.replace(
    /^¿?qu[eé] (?:sabemos|sabes) (?:de|sobre) /i,
    "historia de ",
  );
  const input = parseQuestion(questionMeaning(resolved));
  const onlySession = contextual && !comparison && !implicit;
  const lookup = (data: Library) => {
    const answers = recordingAnswers(data, resolved);
    return answers.length === 1 ? answers[0] : undefined;
  };
  const saved = onlySession ? undefined : lookup(archiveData);
  const live =
    parts && !explicitArchive
      ? lookup(currentLibrary(library, scope))
      : undefined;
  for (const answer of [saved, live]) {
    if (answer?.choices) return guide(answer.text);
    if (answer?.versions)
      return guide(
        "Hay varias versiones o datos que requieren revisión. No puedo confirmar una respuesta única.",
      );
    if (answer?.text.startsWith("¿De quién"))
      return guide("¿De quién hablamos? Dime el nombre de la persona.");
  }
  const usable = (a: typeof saved) =>
    a?.supported && a.sources.length ? a : undefined;
  const archive = usable(saved),
    current = usable(live);
  if (comparison && (!current || !archive))
    return guide(
      "No encuentro pruebas suficientes en ambas fuentes para contrastar ese dato.",
    );
  if (!archive && !current) return guide();
  const literal = (a: NonNullable<typeof saved>) =>
    a.text.replace(/^Según la fuente, /, "");
  const source =
    attribution +
    [
      current &&
        "Esta conversación · " + formatTime(current.sources[0].start ?? 0),
      archive &&
        "Archivo · " +
          archive.sources[0].title.slice(0, 100) +
          (archive.sources[0].start != null
            ? " · " + formatTime(archive.sources[0].start)
            : ""),
    ]
      .filter(Boolean)
      .join(". ");
  let spoken = archive?.text ?? "";
  if (current) {
    const here = literal(current);
    spoken = "En esta conversación se oyó: " + here;
    if (archive) {
      const there = literal(archive);
      const year = (text: string) => words(text).match(/\b[12]\d{3}\b/g) ?? [];
      const conflict =
        input?.role === "madre" ||
        input?.role === "padre" ||
        (["nacio", "murio", "fallecio"].includes(input?.action ?? "") &&
          year(here).length === 1 &&
          year(there).length === 1 &&
          year(here)[0] !== year(there)[0]);
      spoken =
        words(here) === words(there)
          ? "La conversación y el archivo coinciden: " + here
          : !conflict
            ? "En esta conversación se oyó: " +
              here +
              " En el archivo: " +
              there +
              " No puedo asegurar que se refieran al mismo dato."
            : "Las versiones difieren. En esta conversación se oyó: " +
              here +
              " En el archivo: " +
              there +
              " No puedo confirmar cuál es correcta.";
    }
  }
  if (incomplete && !explicitArchive)
    spoken = "Faltan fragmentos de la conversación. " + spoken;
  if (spoken.length > 500)
    return guide(
      "Hay demasiados datos para responder con precisión. Pregunta por un hecho concreto.",
    );
  const person = input?.action
    ? undefined
    : literal((current ?? archive)!).match(/^(.+?) es /)?.[1];
  return {
    query: resolved,
    spoken,
    origin: current ? (archive ? "both" : "recent") : "archive",
    source,
    subject: input?.subject,
    action: input?.action,
    person:
      person && peopleIn(library, person).length === 1 ? person : undefined,
  };
}

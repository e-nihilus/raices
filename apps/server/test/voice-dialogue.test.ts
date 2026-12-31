import { test } from "node:test";
import assert from "node:assert/strict";
import type { Library } from "@raices/shared";
import {
  voiceIntent,
  respond,
  assistantName,
} from "../../mobile/src/lib/voice-dialogue.ts";
const library: Library = {
  people: ["Vera", "Alba", "Luis"].map((name) => ({
    name,
    id: name,
    aliases: [],
    candidateIds: [],
  })),
  conversations: [
    {
      id: "recuerdo",
      title: "La casa",
      status: "ready",
      duration: 20,
      error: null,
      summary: "",
      bookmarks: [],
      claims: [],
      createdAt: "",
      events: [],
      segments: [
        "Vera es madre de Alba.",
        "Luis es padre de Alba.",
        "Vera nació en Jaén en 1940.",
        "Alba nació en Madrid en 1970.",
      ].map((text, i) => ({
        text,
        start: i * 4,
        end: i * 4 + 3,
        id: String(i),
        speaker: "A",
      })),
    },
  ],
};
test("La repregunta conserva el sujeto, el hecho y la fuente de la respuesta", () => {
  const mother = respond(library, "¿Quién es la madre de Alba?");
  assert.match(mother.spoken, /Vera/);
  assert.match(respond(library, "¿Y su padre?", mother).spoken, /Luis/);
  const where = respond(library, "¿Y dónde nació?", mother);
  assert.match(where.spoken, /Jaén/);
  const when = respond(library, "¿Y cuándo?", where);
  assert.match(when.spoken, /1940/);
  assert.match(respond(library, "¿De dónde lo sabes?", when).spoken, /La casa/);
  assert.match(respond(library, "¿Y Alba?", when).spoken, /1970/);
  assert.match(respond(library, "¿Y dónde?").spoken, /persona/);
});
test("Una nueva invocación, una despedida y una charla ordinaria no continúan el hilo", () => {
  assert.equal(
    voiceIntent("Gracias, " + assistantName + ".", true).kind,
    "close",
  );
  assert.equal(
    voiceIntent("Y luego fuimos a la casa.", true).kind,
    "conversation",
  );
  const fresh = voiceIntent("Oye, " + assistantName + ", ¿Y dónde?", true);
  assert.ok(fresh.kind === "ask" && fresh.restart);
  assert.doesNotMatch(respond(library, fresh.query).spoken, /Jaén/);
});
test("La conversación reciente necesita consentimiento y no se confunde con el archivo", () => {
  const q = "¿Qué acaba de decir la abuela?";
  const intent = voiceIntent(q, true);
  assert.ok(intent.kind === "ask" && intent.recent);
  assert.match(respond(library, q).spoken, /desactivado/);
  const result = respond(
    library,
    q,
    undefined,
    "Vera nació en Córdoba en 1938.",
  );
  assert.equal(result.origin, "recent");
  assert.match(result.spoken, /No puedo confirmar quién habló/);
  const when = respond(library, "¿Y cuándo?", result);
  assert.match(when.spoken, /1938/);
  assert.doesNotMatch(when.spoken, /1940/);
  assert.match(respond(library, "¿Cuándo nació Vera?", result).spoken, /1940/);
});

const passages = [
  { text: "Vera nació en Córdoba en 1938.", start: 5, end: 9 },
  { text: "Luis vivió en Cádiz en 1965.", start: 300, end: 305 },
];
test("Se puede volver al inicio y buscar por tema o por minuto sin atribuir voces", () => {
  for (const q of [
    "¿Qué nos contó el abuelo al principio de la conversación?",
    "¿Qué hemos dicho sobre Vera?",
    "¿De qué estábamos hablando hace cinco minutos?",
  ]) {
    const answer = respond(library, q, undefined, passages, false, 305);
    assert.match(answer.spoken, /Córdoba/);
    assert.doesNotMatch(answer.spoken, /Cádiz/);
    assert.match(answer.source!, /00:05/);
  }
  assert.match(
    respond(library, "¿Dónde vivió Luis?", undefined, passages).spoken,
    /Cádiz/,
  );
});
test("Compara sin elegir entre versiones y mantiene ambas procedencias", () => {
  for (const q of ["¿Cuándo nació Vera?", "¿Coincide esto con el archivo?"]) {
    const result = respond(library, q, undefined, passages.slice(0, 1));
    assert.equal(result.origin, "both");
    assert.match(result.spoken, /1938.*1940.*No puedo confirmar/);
    assert.match(result.source!, /Esta conversación.*La casa/);
  }
  const same = respond(library, "¿Cuándo nació Vera?", undefined, [
    { ...passages[0], text: "Vera nació en Jaén en 1940." },
  ]);
  assert.match(same.spoken, /coinciden/);
});
test("No sustituye datos ausentes por el último fragmento o por una conjetura", () => {
  for (const q of [
    "¿Qué hemos dicho sobre Pedro?",
    "¿Cuándo murió Luis?",
    "¿Qué se ha mencionado sobre Toledo?",
    "¿En qué año nació Pedro?",
  ]) {
    const result = respond(library, q, undefined, passages);
    assert.equal(result.origin, "guide");
    assert.doesNotMatch(result.spoken, /Cádiz|1938|1940/);
  }
  assert.equal(
    respond(library, "¿Qué acaba de decir?", undefined, passages, true).origin,
    "guide",
  );
  assert.equal(
    respond(
      library,
      "¿Qué sabemos de esa persona?",
      undefined,
      "Luis y Vera hablaron.",
    ).origin,
    "guide",
  );
  assert.equal(
    respond(
      library,
      "¿Dónde vivió Luis?",
      undefined,
      "Creo que Luis vivió en Toledo.",
    ).origin,
    "guide",
  );
});

test("El contexto de persona solo se usa con una referencia inequívoca", () => {
  const result = respond(
    library,
    "¿Qué sabemos de la persona de la que estamos hablando?",
    undefined,
    "Hemos visto a Vera.",
  );
  assert.match(result.spoken, /1940/);
  assert.match(result.source!, /La casa/);
  const unknown = respond(
    library,
    "¿Qué sabemos de esa persona?",
    undefined,
    "Hemos estado en la playa.",
  );
  assert.equal(unknown.origin, "guide");
  assert.doesNotMatch(unknown.spoken, /1940/);
});

test("Al borrar la sesión se cancelan los envíos y se descartan respuestas tardías", async () => {
  const { SessionTranscript } =
    await import("../../mobile/src/lib/session-transcript.ts");
  const session = new SessionTranscript();
  await session.append(300, async () => [
    { text: "Segundo.", start: 1, end: 3 },
  ]);
  await session.append(0, async () => [{ text: "Primero.", start: 1, end: 3 }]);
  assert.deepEqual(
    (await session.read()).map((p) => p.start),
    [1, 301],
  );
  await session.append(400, async () => {
    throw Error("sin red");
  });
  assert.equal(session.incomplete, true);
  let aborted = false;
  const late = session.append(500, async (signal) => {
    signal.addEventListener("abort", () => {
      aborted = true;
    });
    return passages;
  });
  session.clear();
  await late;
  assert.ok(aborted);
  assert.deepEqual(await session.read(), []);
});

test("Al contrastar una voz concreta exige asignación y fecha del recuerdo", () => {
  const saved = structuredClone(library);
  const piece = saved.conversations[0];
  const q = "¿Coincide esta historia con lo que nos contó Luis el año pasado?";
  const ask = () => respond(saved, q, undefined, passages.slice(0, 1));
  piece.createdAt = new Date(new Date().getFullYear() - 1, 5, 1).toISOString();
  assert.equal(ask().origin, "guide");
  piece.speakers = [{ label: "A", personId: "Luis", revision: 1 }];
  assert.equal(ask().origin, "both");
  assert.match(ask().source!, /Voz asignada a Luis/);
  piece.createdAt = new Date().toISOString();
  assert.equal(ask().origin, "guide");
});

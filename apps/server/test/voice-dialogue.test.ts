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

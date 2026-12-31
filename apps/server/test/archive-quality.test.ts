import { test } from "node:test";
import assert from "node:assert/strict";
import {
  candidatesFor,
  searchArchive,
} from "../../mobile/src/lib/archive-search.ts";
import { extract } from "../src/ai.ts";
import type { Library } from "@raices/shared";

const quote =
  "Luego, por parte de mi padre está mi tío Nilo con su mujer Ada y su hija Eva, mi prima.";
const segment = {
  id: "a",
  start: 52,
  end: 60,
  text: quote,
  speaker: "Hablante 2",
};
const people = ["Nilo", "Ivo", "Zoe", "Alba", "Vera"].map((name) => ({
  name,
  id: name,
  aliases: [],
  candidateIds: [],
}));
const data: Library = {
  people,
  referencePersonId: "Ivo",
  conversations: [
    {
      id: "c",
      title: "Recuerdo",
      createdAt: "",
      status: "ready",
      error: null,
      duration: 90,
      summary: "Se desconoce la rama. Zoe es la madre.",
      segments: [
        segment,
        {
          ...segment,
          id: "b",
          start: 61,
          end: 68,
          text: "Ivo es pareja de Zoe y padre de Alba.",
        },
        {
          ...segment,
          id: "c",
          start: 69,
          end: 77,
          text: "Vera es madre de Alba.",
        },
      ],
      claims: [],
      events: [],
      bookmarks: [],
    },
  ],
};

test("recupera la rama literal con voz y tiempo sin identificar al titular", () => {
  const hits = searchArchive(data, "¿De qué rama es Nilo?");
  assert.deepEqual(hits, [
    {
      id: "c",
      title: "Recuerdo",
      quote,
      segment: "a",
      speaker: "Hablante 2",
      start: 52,
    },
  ]);
  assert.deepEqual(searchArchive(data, "¿De qué rama es Nil?"), []);
});
test("la pareja del padre no demuestra maternidad", () => {
  assert.deepEqual(
    searchArchive(data, "¿Quién es la madre de Alba?").map((h) => h.quote),
    ["Vera es madre de Alba."],
  );
  assert.deepEqual(searchArchive(data, "¿Quién es la madre de Zoe?"), []);
});
test("solo tres sugerencias iniciales y búsqueda fuera de candidatos", () => {
  const person = {
    id: "p",
    name: "N",
    aliases: [],
    candidateIds: people.slice(0, 4).map((p) => p.id),
  };
  assert.equal(candidatesFor(person, people, "").length, 3);
  assert.deepEqual(candidatesFor(person, people, "véra"), [people[4]]);
  assert.deepEqual(
    candidatesFor({ ...person, candidateIds: [] }, people, ""),
    [],
  );
});
test("un resumen que pierde la rama explícita se sustituye por citas verificadas", async () => {
  const original = globalThis.fetch,
    key = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test";
  const inputs: string[] = [];
  const outputs = [
    {
      highlights: [],
      people: [],
      relationships: [],
      events: [],
      claims: [
        {
          key: "k",
          personKey: null,
          quote,
          segmentId: "a",
          statement: "El hablante menciona a su tío.",
          certainty: "pending",
        },
      ],
    },
    { title: "Familia", summary: "Se desconoce la rama." },
  ];
  globalThis.fetch = async (_, init) => {
    inputs.push(JSON.parse(String(init?.body)).input);
    return Response.json({
      id: "resp",
      object: "response",
      status: "completed",
      output: [
        {
          id: "msg",
          type: "message",
          role: "assistant",
          status: "completed",
          content: [
            {
              type: "output_text",
              text: JSON.stringify(outputs.shift()),
              annotations: [],
            },
          ],
        },
      ],
    });
  };
  try {
    const result = await extract([segment], people, []);
    assert.equal(JSON.parse(inputs[1])[0].quote, quote);
    assert.equal(result.summary, quote);
    assert.deepEqual(result.relationships, []);
  } finally {
    globalThis.fetch = original;
    if (key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = key;
  }
});

import { speakerContext } from "../../mobile/src/lib/speaker-review.ts";
import { familyGraph } from "@raices/shared";

test("la perspectiva depende de la voz elegida, sin asignar otras voces", () => {
  const assignments = new Map([["Hablante 2", "Alba"]]);
  assert.match(speakerContext(segment, assignments, people), /tío de Alba/);
  assert.equal(
    speakerContext({ ...segment, speaker: "Hablante 1" }, assignments, people),
    "Hablante 1",
  );
  assert.equal(speakerContext(segment, new Map(), people), "Hablante 2");
});
test("el grafo conserva la pareja y ambas filiaciones independientes", () => {
  const graph = familyGraph(
    people,
    [
      ["Ivo", "Zoe", "pareja"],
      ["Ivo", "Alba", "padre"],
      ["Vera", "Alba", "madre"],
    ].map(([fromId, toId, type]) => ({
      fromId,
      toId,
      type,
      id: type,
      claimId: type,
    })),
  );
  assert.deepEqual(graph.parentsByChild.get("Alba"), new Set(["Ivo", "Vera"]));
  assert.deepEqual(graph.partners, [["Ivo", "Zoe"]]);
});

import {
  answerArchive,
  answerQuestions,
} from "../../mobile/src/lib/archive-answer.ts";

test("responde con citas originales y se abstiene ante negación, edición, homónimos o desacuerdo", () => {
  const question = "¿Quién es la madre de Alba?";
  const response = answerArchive(data, question);
  assert.match(response.text, /Vera es madre de Alba/);
  assert.equal(response.sources[0].start, 69);
  assert.match(
    answerArchive(data, "¿De qué rama es Nilo?").text,
    /rama paterna de quien habla/,
  );
  const copy = structuredClone(data);
  const c = copy.conversations[0];
  c.speakers = [{ label: "Hablante 2", personId: "Ivo", revision: 1 }];
  assert.match(
    answerArchive(copy, "¿De qué rama es Nilo?").text,
    /rama paterna de Ivo/,
  );
  c.segments[2].text = "Vera no es madre de Alba.";
  assert.match(answerArchive(copy, question).text, /suficiente/);
  c.segments[2].text = "Vera es madre de Alba.";
  c.segments[2].originalText = "Zoe es madre de Alba.";
  assert.match(answerArchive(copy, question).text, /suficiente/);
  delete c.segments[2].originalText;
  c.segments.push({ ...segment, id: "d", text: "Zoe es madre de Alba." });
  assert.match(answerArchive(copy, question).text, /versiones distintas/);
  copy.people.push({ ...people[0], id: "x", name: "Alba Sierra" });
  assert.match(answerArchive(copy, question).text, /varias personas/);
});

test("una rama partida conserva las dos citas y exige la misma voz", () => {
  const copy = structuredClone(data);
  copy.conversations[0].segments = [
    { ...segment, text: "Por parte de mi madre," },
    { ...segment, id: "otro", start: 60.5, end: 66, text: "está mi tío Nilo." },
  ];
  const question = "¿De qué rama es Nilo?";
  const result = answerArchive(copy, question);
  assert.match(result.text, /materna/);
  assert.deepEqual(
    result.sources.map((s) => s.start),
    [52, 60.5],
  );
  copy.conversations[0].segments[1].speaker = "Hablante 1";
  assert.match(answerArchive(copy, question).text, /suficiente/);
});

test("el archivo verifica el contexto documental y excluye citas inventadas o pendientes", () => {
  const text = "Vera es madre de Alba.";
  const doc: NonNullable<Library["documents"]>[number] = {
    id: "d",
    title: "Carta",
    fileName: "c.pdf",
    kind: "Carta",
    mimeType: "application/pdf",
    createdAt: "",
    status: "ready",
    summary: "",
    text,
    error: null,
    personIds: [],
    relationships: [],
    events: [],
    claims: [
      {
        id: "claim",
        personId: "Vera",
        statement: text,
        quote: text,
        certainty: "pending",
      },
    ],
  };
  const ask = () =>
    answerArchive(
      { people, conversations: [], documents: [doc] },
      "¿Quién es la madre de Alba?",
    );
  assert.match(ask().text, /suficiente/);
  doc.claims[0].certainty = "confirmed";
  assert.match(ask().text, /Vera es madre/);
  assert.equal(ask().sources[0].citation, "claim");
  doc.text = "Es falso que " + text;
  assert.match(ask().text, /suficiente/);
  doc.text = "Otra cosa.";
  assert.equal(ask().sources.length, 0);
});

test("una pregunta doble conserva citas distintas por respuesta", () => {
  const answers = answerQuestions(
    data,
    "¿De qué rama es Nilo y quién es la madre de Alba?",
  );
  assert.deepEqual(
    answers.map((a) => a.sources.map((s) => s.start)),
    [[52], [69]],
  );
  assert.match(answers[0].text, /paterna/);
  assert.match(answers[1].text, /Vera es madre/);
});

test("una rectificación explícita solo atribuye la maternidad afirmada", () => {
  const copy = structuredClone(data);
  const c = copy.conversations[0];
  const text =
    "Ivo tiene una hija que se llama Alba, que es mi prima, pero su madre no es Zoe, sino que es Vera.";
  c.segments = [{ ...segment, text, start: 40.3 }];
  const ask = () => answerArchive(copy, "¿Quién es la madre de Alba?");
  assert.match(ask().text, /Vera es madre de Alba/);
  assert.equal(ask().sources[0].start, 40.3);
  for (const invalid of [
    "Quizás " + text,
    text.replace("sino que es Vera", "sino que podría ser Vera"),
    text.replace("Vera", "Zoe"),
    "¿" + text + "?",
  ]) {
    c.segments[0].text = invalid;
    assert.match(ask().text, /suficiente/);
  }
});

import { recordingAnswers } from "../../mobile/src/lib/recording-archive.ts";

test("grabación · fecha documentada con cita y exclusión previa al análisis", () => {
  const text = "Alba nació en 1954.";
  const doc: NonNullable<Library["documents"]>[number] = {
    id: "doc",
    title: "Partida",
    fileName: "partida.pdf",
    kind: "Carta",
    mimeType: "application/pdf",
    createdAt: "",
    status: "ready",
    summary: "",
    text,
    error: null,
    personIds: ["Alba"],
    relationships: [],
    events: [],
    claims: [
      {
        id: "fecha",
        personId: "Alba",
        statement: text,
        quote: text,
        certainty: "confirmed",
      },
    ],
  };
  const ask = () =>
    recordingAnswers(
      { people, conversations: [], documents: [doc] },
      "¿Cuándo nació Alba?",
    )[0];
  assert.match(ask().text, /1954/);
  assert.equal(ask().sources[0].citation, "fecha");
  doc.media = {
    revision: 1,
    policy: "exclude",
    canEdit: true,
    subjects: [],
    tags: [],
  };
  assert.doesNotMatch(JSON.stringify(ask()), /1954|partida.pdf/);
  assert.deepEqual(ask().sources, []);
});

test("grabación · aclara parentescos y homónimos, distingue versiones y omite audio excluido", () => {
  const library = structuredClone(data);
  const question = "¿Quién es la madre de Alba?";
  const ask = () => recordingAnswers(library, question)[0];
  assert.match(
    recordingAnswers(library, "¿Quién es mi abuelo?")[0].text,
    /Escribe el nombre/,
  );
  assert.deepEqual(
    recordingAnswers(library, "¿Dónde nació Juana?")[0].sources,
    [],
  );
  assert.equal(ask().sources[0].start, 69);
  const c = library.conversations[0];
  c.segments.push({ ...segment, id: "otro", text: "Zoe es madre de Alba." });
  assert.equal(ask().versions?.length, 2);
  library.people.push({ ...people[0], id: "otra", name: "Alba Sierra" });
  assert.equal(ask().choices?.length, 2);
  assert.equal(
    recordingAnswers(library, question, { 0: "otra" })[0].sources.length,
    0,
  );
  library.people.pop();
  c.media = {
    revision: 1,
    policy: "exclude",
    canEdit: false,
    subjects: [],
    tags: [],
  };
  assert.deepEqual(ask().sources, []);
  assert.doesNotMatch(ask().text, /Vera|Zoe/);
});

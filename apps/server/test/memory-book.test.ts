import test from "node:test";
import assert from "node:assert/strict";
import { type Library, type MediaSettings } from "@raices/shared";
import {
  bookChoices,
  bookHtml,
  buildBook,
  validateBook,
} from "../../mobile/src/lib/memory-book.ts";

const selection = {
  title: "Una <historia> & recuerdos",
  keys: ["story:a", "person:p", "photo:d"],
};
function fixture(): Library {
  const media: MediaSettings = {
    policy: "include",
    subjects: ["p"],
    tags: [],
    canEdit: true,
    revision: 1,
  };
  const quote = "Eva nació en Jaén en 1952.";
  return {
    people: ["p", "other"].map((id) => ({
      id,
      name: id === "p" ? "Eva" : "Privado",
      aliases: [],
      candidateIds: [],
    })),
    conversations: [
      {
        id: "a",
        createdAt: "2026",
        status: "ready",
        summary: "Resumen",
        title: "Entrevista",
        duration: 20,
        error: null,
        bookmarks: [],
        media,
        audioUri: "idb:secret",
        recordingNotes: [{ at: 4, text: "Nota privada" }],
        segments: [{ id: "s", speaker: "A", start: 8, end: 12, text: quote }],
        claims: [
          {
            id: "c",
            personId: "p",
            conversationId: "a",
            quote,
            statement: quote,
            segmentId: "s",
            certainty: "pending",
          },
        ],
        events: [
          {
            id: "e",
            conversationId: "a",
            personIds: ["p"],
            claimIds: ["c"],
            type: "birth",
            year: 1952,
            description: "Nacimiento",
            place: null,
            certainty: "pending",
          },
        ],
      },
    ],
    documents: ["d", "x", "y", "z"].map((id, i) => ({
      id,
      createdAt: "2026",
      status: "ready",
      title: id === "d" ? "Retrato" : "Privado",
      fileName: "secreto.jpg",
      kind: "foto",
      mimeType: "image/jpeg",
      text: "Lectura privada",
      summary: "",
      personIds: [],
      relationships: [],
      events: [],
      claims: [],
      error: null,
      media: {
        ...media,
        policy: i === 1 ? "archive" : i === 2 ? "exclude" : "include",
      },
    })),
  };
}
const image = new Map([["d", "data:image/jpeg;base64,AAAA"]]);
test("el libro incluye citas, cronología y minutos, sin notas, identificadores ni piezas ajenas", () => {
  const data = fixture();
  assert.deepEqual(
    bookChoices(data, []).map((c) => c.key),
    ["story:a", "photo:d", "photo:z"],
  );
  assert.deepEqual(
    bookChoices(data, selection.keys)
      .filter((c) => c.kind === "person")
      .map((c) => c.label),
    ["Eva"],
  );
  const html = bookHtml(buildBook(data, selection), image);
  assert.match(html, /Una &lt;historia&gt; &amp; recuerdos/);
  assert.match(html, /1952 · Nacimiento/);
  assert.match(html, /Por confirmar/);
  assert.match(html, /Audio · 00:08/);
  assert.match(html, /href="#piece-0"/);
  assert.doesNotMatch(html, /privad|secreto|idb:|<historia>|data:audio/i);
  data.conversations[0].audioAvailable = false;
  const text = bookHtml(buildBook(data, selection), image);
  assert.match(text, /Solo transcripción/);
  assert.doesNotMatch(text, /Audio ·/);
  data.conversations[0].claims[0].quote = "Texto sin respaldo";
  assert.doesNotMatch(
    bookHtml(buildBook(data, selection), image),
    /Cronología|Texto sin respaldo/,
  );
});
test("la revisión queda invalidada al cambiar el contenido, los permisos o la disponibilidad", () => {
  const original = buildBook(fixture(), selection);
  validateBook(original, fixture(), selection);
  for (const change of [
    (data: Library) => (data.conversations[0].segments[0].text = "Otro texto"),
    (data: Library) => (data.conversations[0].audioAvailable = false),
    (data: Library) => data.documents![0].media!.revision++,
    (data: Library) => (data.people[0].name = "Otro nombre"),
    (data: Library) => (data.documents![0].media!.policy = "exclude"),
    (data: Library) => (data.conversations[0].media!.policy = "archive"),
    (data: Library) => data.documents!.shift(),
  ]) {
    const data = fixture();
    change(data);
    assert.throws(() => validateBook(original, data, selection));
  }
  assert.throws(() => bookHtml(original, new Map()));
  assert.throws(() =>
    bookHtml(original, new Map([["d", "https://example.test/image.jpg"]])),
  );
  for (const key of ["photo:x", "photo:y", "person:other"])
    assert.throws(() =>
      buildBook(fixture(), { title: "", keys: ["story:a", key] }),
    );
});

test("el libro por persona incluye vínculos reales, sin mezclar homónimos ni material privado", async () => {
  const { personBookInput, writePersonBook, checkChapters } =
    await import("../src/person-book.ts");
  const { requiresAiConsent } = await import("@raices/shared");
  assert(requiresAiConsent("POST", "/media/person-book"));
  const data = fixture();
  data.people[1].name = "Eva";
  data.documents![3].media!.subjects = ["other"];
  data.conversations[0].media!.subjects = [];
  const input = personBookInput(data, "p")!;
  assert.deepEqual(input.keys, ["story:a", "photo:d"]);
  assert(!personBookInput(data, "unknown"));
  assert.doesNotMatch(
    JSON.stringify(input.sources),
    /Nota privada|Privado|idb:secret|secreto.jpg/,
  );
  const chapters = [
    {
      title: "En <Jaén>",
      paragraphs: [
        {
          text: "La familia recuerda a Eva.",
          citations: [
            { source: 1, quote: "Eva nació en Jaén" },
            { source: 2, quote: "Retrato" },
          ],
        },
      ],
    },
  ];
  assert(checkChapters(chapters, input.sources));
  const partial = structuredClone(chapters);
  partial[0].paragraphs[0].citations.pop();
  assert(!checkChapters(partial, input.sources));
  const invented = structuredClone(chapters);
  invented[0].paragraphs[0].citations[0].quote = "Eva viajó a París";
  assert(!checkChapters(invented, input.sources));
  let attempts = 0;
  const story = await writePersonBook(
    input,
    new AbortController().signal,
    async () => (++attempts === 1 ? partial : chapters),
  );
  assert.equal(attempts, 2);
  const chosen = { title: "", keys: [], auto: { personId: "p", story } };
  const book = buildBook(data, chosen);
  const html = bookHtml(book, image);
  assert.match(html, /La vida de Eva/);
  assert.match(html, /En &lt;Jaén&gt;/);
  assert.match(html, /Fuente 2 · Retrato/);
  assert.match(html, /href="#dates"/);
  assert.doesNotMatch(html, /Nota privada|Privado|idb:secret/);
  data.documents![0].media!.policy = "exclude";
  assert.notEqual(personBookInput(data, "p")!.stamp, story.stamp);
  assert.throws(() => validateBook(book, data, chosen));
});

test("una entrevista larga conserva sus últimas palabras y las citas no verificadas bloquean el libro", async () => {
  const { personBookInput, writePersonBook } =
    await import("../src/person-book.ts");
  const data = fixture();
  data.documents = [];
  data.conversations[0].segments[0].text =
    "Un verano ".repeat(6000) + "Final en Jaén";
  const input = personBookInput(data, "p")!;
  let combined = "";
  const story = await writePersonBook(
    input,
    new AbortController().signal,
    async (_, sources) => {
      assert.equal(sources.length, 1);
      combined += sources[0].text;
      return [
        {
          title: "Recuerdos",
          paragraphs: [
            {
              text: "Un verano",
              citations: [{ source: 1, quote: "Un verano" }],
            },
          ],
        },
      ];
    },
  );
  assert.equal(story.chapters.length, 2);
  assert.equal(combined, data.conversations[0].segments[0].text);
  await assert.rejects(
    writePersonBook(input, new AbortController().signal, async () => []),
    /Unverified/,
  );
});

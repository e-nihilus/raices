import { test } from "node:test";
import assert from "node:assert/strict";
import { identityIndex, type Library } from "@raices/shared";
import { answerQuestions } from "../../mobile/src/lib/archive-answer.ts";
const person = (name: string) => ({
  id: name,
  name,
  aliases: [],
  candidateIds: [],
});
const data: Library = {
  referencePersonId: null,
  people: ["Daniel Pardo", "Luna", "Estrella"].map(person),
  conversations: [
    {
      id: "c",
      title: "Más familia",
      status: "ready",
      createdAt: "",
      summary: "",
      error: null,
      duration: 60,
      claims: [],
      events: [],
      bookmarks: [],
      segments: [
        {
          id: "1",
          start: 40,
          end: 50,
          speaker: "A",
          text: "Fran tiene una hija que se llama Luna, que es mi prima, pero su madre no es Ana, sino que es Estrella.",
        },
        {
          id: "2",
          start: 52,
          end: 58,
          speaker: "A",
          text: "Luego, por parte de mi padre está mi tío Dani con su mujer Eva.",
        },
      ],
    },
  ],
};
test("consulta de auditoría con ámbito, minutos y confirmación", () => {
  const q =
    "Según el recuerdo Más familia, ¿de qué lado es el tío Dani y quién es la madre de Luna? Indica los minutos y qué queda por confirmar";
  const a = answerQuestions(data, q);
  assert.match(a[0].text, /00:52.*paterna/);
  assert.match(a[1].text, /00:40/);
  assert.ok(a.every((x) => x.testimony));
  assert.match(
    answerQuestions(data, q.replace("Dani", "Nadie"))[1].text,
    /Estrella/,
  );
  assert.match(a[1].text, /Estrella es madre de Luna/);
  assert.deepEqual(
    a.map((x) => x.sources.map((s) => s.start)),
    [[52], [40]],
  );
  assert.equal(
    answerQuestions(data, q.replace("Más familia", "Ausente"))[1].sources
      .length,
    0,
  );
});
test("Dani sugiere Daniel", () =>
  assert.equal(identityIndex(data)(person("Dani"), [])[0]?.id, "Daniel Pardo"));
import { randomUUID } from "node:crypto";
import {
  ancestors,
  relativeGenerations,
  type Extraction,
} from "@raices/shared";
import { createDatabase } from "../src/db.ts";
import { ensureFamily, library } from "../src/store.ts";
import { processNextDocument, reviewImport } from "../src/documents.ts";
import {
  digital,
  docx,
  sections,
  directText,
  combine,
} from "../src/digital-document.ts";
import { zipSync, strToU8 } from "fflate";
import { timeline, displayDate } from "../../mobile/src/lib/timeline.ts";
test("lectura digital, límites y separación de claves", () => {
  const text = "Mi padre\n".repeat(2400);
  assert.equal(sections(text).join(""), text);
  assert.ok(sections(text).every((s) => s.length <= 12000));
  for (const type of digital.filter((m) => m !== docx))
    assert.equal(directText(Buffer.from(text), type), text);
  const file = zipSync({
    "word/document.xml": strToU8(
      "<w:document><w:p><w:r><w:t>Germán</w:t></w:r></w:p></w:document>",
    ),
  });
  assert.equal(directText(Buffer.from(file), docx).trim(), "Germán");
  assert.throws(() => directText(Buffer.from([0xff]), "text/plain"));
  assert.deepEqual(
    relativeGenerations(
      "Mi padre. Mi abuelo. Mis bisabuelos. Mis tatarabuelos.",
    ).map((x) => x.generation),
    [1, 2, 3, 4],
  );
});
test("cinco generaciones, transacción, repetición y retirada de aprobaciones con fuente", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "test");
    const names = [
      "Germán Pardo Rayo",
      "Eugenio Pardo Corzo",
      "Eugenio Pardo Martín",
      "Eugenio Pardo Mazariegos",
      "María Rosa Martín Gutiérrez",
      "Eugenio Pardo y Pardo",
      "Irene Mazariegos Durango",
    ];
    const root = randomUUID();
    await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?)", [
      root,
      family,
      names[0],
    ]);
    const parents = [0, 1, 2, 2, 3, 3];
    const facts: Extraction = {
      summary: "",
      people: names.map((name, i) => ({ name, key: String(i), aliases: [] })),
      relationships: [],
      events: [],
      claims: [],
    };
    parents.forEach((child, i) => {
      const type = i === 3 || i === 5 ? "madre" : "padre";
      const quote = names[i + 1] + " es " + type + " de " + names[child] + ".";
      facts.claims.push({
        key: String(i),
        quote,
        statement: quote,
        personKey: String(i + 1),
        segmentId: "document-text",
        certainty: "pending",
      });
      facts.relationships.push({
        claimKey: String(i),
        fromKey: String(i + 1),
        toKey: String(child),
        type,
      });
    });
    const text = facts.claims.map((c) => c.quote).join("\n");
    assert.equal(
      new Set(combine([facts, facts]).people.map((p) => p.key)).size,
      14,
    );
    async function load() {
      const id = randomUUID();
      await db.all(
        "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at) VALUES(?,?,'Prueba','Texto','test.txt','text/plain','local','')",
        [id, family],
      );
      await db.all(
        "INSERT INTO document_processing_jobs(id,document_id,available_at) VALUES(?,?,'')",
        [randomUUID(), id],
      );
      await processNextDocument(db, {
        readDocumentFile: async () => Buffer.from(text),
        readDocumentText: async () => text,
        extractDocumentFacts: async () => facts,
      });
      return (await library(db, family)).documents!.find((d) => d.id === id)!;
    }
    const doc = await load();
    const items = facts.claims.map((c) => {
      const id = doc.claims.find((a) => a.quote === c.quote)!.id;
      const link = doc.relationships.find((r) => r.claimId === id)!;
      return { id, reviewedIds: [link.fromId, link.toId] };
    });
    const ids = doc.personIds;
    await assert.rejects(
      reviewImport(
        db,
        family,
        doc.id,
        [items[0], { ...items[1], reviewedIds: [] }],
        ids,
      ),
    );
    assert.equal((await library(db, family)).people.length, 1);
    await reviewImport(db, family, doc.id, items, ids);
    const result = await library(db, family);
    const levels = ancestors(root, result.relationships!);
    assert.deepEqual(
      names.map((name) =>
        levels.get(result.people.find((p) => p.name === name)!.id),
      ),
      [0, 1, 2, 3, 3, 4, 4],
    );
    assert.equal(result.people.length, 7);
    assert.equal(
      result.documents![0].originalText ?? result.documents![0].text,
      text,
    );
    const repeat = await load();
    assert.deepEqual(new Set(repeat.personIds), new Set(ids));
    await reviewImport(db, family, doc.id, items, [], true);
    const end = await library(db, family);
    assert.equal(end.people.length, 1);
    assert.equal(end.documents!.find((d) => d.id === doc.id)!.claims.length, 6);
    assert.equal(end.relationships!.length, 0);
  } finally {
    await db.close();
  }
});
test("fechas sin evento estructurado conservan persona, intervalo, mes, incertidumbre y cita", () => {
  const copy = structuredClone(data);
  const c = copy.conversations[0];
  c.segments = [
    "Luna vivió entre 1940 y 1945 en Jaén.",
    "Luna se mudó en marzo de 1947.",
    "Luna se casó hacia 1950.",
  ].map((text, i) => ({
    text,
    start: i,
    end: i + 1,
    speaker: null,
    id: String(i),
  }));
  c.claims = c.segments.map((s) => ({
    id: s.id,
    conversationId: c.id,
    personId: "Luna",
    segmentId: s.id,
    statement: s.text,
    quote: s.text,
    certainty: "pending",
  }));
  assert.deepEqual(timeline(copy, "Luna").map(displayDate), [
    "1940–1945",
    "marzo de 1947",
    "Hacia 1950",
  ]);
  assert.equal(timeline(copy, "Estrella").length, 0);
  c.claims[0].quote = "Luna vivió en 1900.";
  assert.equal(timeline(copy).length, 2);
});
import {
  gedcomFamilies,
  documentAudit,
  type FamilyDocument,
} from "@raices/shared";
test("GEDCOM conserva identificadores incluso con nombres repetidos", () => {
  const [f] = gedcomFamilies(
    "0 @I1@ INDI\n1 NAME Luis /Pardo/\n0 @I2@ INDI\n1 NAME Luis /Pardo/\n0 @F1@ FAM\n1 HUSB @I1@\n1 CHIL @I2@",
  );
  assert.deepEqual(f, {
    id: "@F1@",
    parents: ["@I1@ · Luis Pardo"],
    children: ["@I2@ · Luis Pardo"],
  });
});
test("distingue estructura de cita literal y nombre ausente", () => {
  const quote = "1.2 Hijos: Eva Ruiz";
  const doc = {
    text: "Luis Ruiz\n" + quote,
    people: ["Luis Ruiz", "Eva Ruiz"].map(person),
    events: [],
    claims: [{ id: "q", certainty: "pending", quote }],
    relationships: [
      {
        id: "r",
        fromId: "Luis Ruiz",
        toId: "Eva Ruiz",
        type: "padre",
        claimId: "q",
      },
    ],
  } as unknown as FamilyDocument;
  const entry = () => documentAudit(doc, [], []).relations[0];
  assert.match(entry().evidenceKind!, /estructura/);
  assert.equal(entry().unverified, true);
  doc.text = quote;
  assert.match(entry().evidenceKind!, /incompleto/);
  doc.text = doc.claims[0].quote = "Luis Ruiz es padre de Eva Ruiz.";
  assert.match(entry().evidenceKind!, /explícito/);
});
import { selectablePdf } from "../src/digital-document.ts";
test("PDF con texto seleccionable se lee sin OCR", async () => {
  const content = "BT /F1 14 Tf 50 600 Td (Familia Pardo) Tj ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream",
  ];
  let pdf = "%PDF-1.4\n";
  let xref = "xref\n0 6\n0000000000 65535 f \n";
  objs.forEach((obj, i) => {
    xref += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += i + 1 + " 0 obj\n" + obj + "\nendobj\n";
  });
  pdf +=
    xref +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
    pdf.length +
    "\n%%EOF";
  assert.equal(await selectablePdf(Buffer.from(pdf)), "Familia Pardo");
});

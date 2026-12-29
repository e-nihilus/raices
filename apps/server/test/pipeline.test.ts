import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDatabase } from "../src/db.ts";
import {
  ensureFamily,
  library,
  saveExtraction,
  mergePeople,
} from "../src/store.ts";
import { preserveOtherCitations } from "../src/audio-links.ts";
import { processNext } from "../src/worker.ts";
import { validateConversationEvidence } from "../src/ai.ts";
import {
  validateEvidence,
  type Extraction,
  type Segment,
} from "@raices/shared";
const segments: Segment[] = [
  {
    id: randomUUID(),
    start: 32,
    end: 46,
    text: "Mi hermano Antonio y yo nos mudamos de Jaén a Madrid en 1964.",
    speaker: "Hablante 1",
  },
];
const extraction: Extraction = {
  summary: "Una mudanza familiar.",
  people: [
    { key: "manuel", name: "Manuel Sánchez", aliases: ["Manuel"] },
    { key: "antonio", name: "Antonio", aliases: [] },
  ],
  claims: [
    {
      key: "c1",
      personKey: "manuel",
      segmentId: segments[0].id,
      quote: segments[0].text,
      statement: "La familia se mudó a Madrid en 1964.",
      certainty: "pending",
    },
  ],
  relationships: [
    { fromKey: "manuel", toKey: "antonio", type: "hermano", claimKey: "c1" },
  ],
  events: [
    {
      key: "e1",
      description: "Mudanza a Madrid",
      type: "mudanza",
      year: 1964,
      place: "Madrid",
      certainty: "pending",
      personKeys: ["manuel", "antonio"],
      claimKeys: ["c1"],
    },
  ],
};
async function conversation(
  db: ReturnType<typeof createDatabase>,
  family: string,
) {
  const id = randomUUID();
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,?,?,?,?,?)",
    [
      id,
      family,
      "Una charla",
      new Date().toISOString(),
      "queued",
      `${family}/${id}`,
      "audio/mp4",
    ],
  );
  await db.all(
    "INSERT INTO processing_jobs(id,conversation_id,available_at) VALUES(?,?,?)",
    [randomUUID(), id, new Date().toISOString()],
  );
  return id;
}
test("rechaza citas inventadas y referencias inexistentes", () => {
  assert.throws(
    () =>
      validateEvidence(
        {
          ...extraction,
          claims: [{ ...extraction.claims[0], quote: "Nunca se dijo esto" }],
        },
        segments,
      ),
    /cita literal/,
  );
  assert.throws(
    () =>
      validateEvidence(
        {
          ...extraction,
          events: [{ ...extraction.events[0], claimKeys: ["inventado"] }],
        },
        segments,
      ),
    /evidencia/,
  );
  assert.throws(
    () =>
      validateEvidence(
        { ...extraction, people: [...extraction.people, extraction.people[0]] },
        segments,
      ),
    /duplicadas/,
  );
});
test("la IA no puede confirmar automáticamente un hecho", () => {
  const data = structuredClone(extraction);
  data.claims[0].certainty = "confirmed";
  data.events[0].certainty = "confirmed";
  const result = validateEvidence(data, segments);
  assert.equal(result.claims[0].certainty, "pending");
  assert.equal(result.events[0].certainty, "pending");
});
test("no atribuye una pareja a una cita que solo habla de otros familiares", () => {
  const data = structuredClone(extraction);
  data.relationships = [{ fromKey: "manuel", toKey: "antonio", type: "novia", claimKey: "c1" }];
  const result = validateConversationEvidence(data, segments);
  assert.equal(result.relationships.length, 0);
});
test("descarta citas inválidas y sus vínculos sin bloquear los datos válidos", () => {
  const invalid = { ...extraction.claims[0], key: "invalid", quote: "Una frase inventada" };
  const result = validateConversationEvidence({
    ...extraction,
    claims: [...extraction.claims, invalid],
    relationships: [...extraction.relationships, { ...extraction.relationships[0], claimKey: "invalid" }],
    events: [...extraction.events, { ...extraction.events[0], key: "invalid-event", claimKeys: ["invalid"] }],
  }, segments);
  assert.deepEqual(result.claims.map((claim) => claim.key), ["c1"]);
  assert.equal(result.relationships.length, 1);
  assert.equal(result.events.length, 1);
  assert.match(result.summary, /Algunos datos no se incorporaron/);
});
test("guarda fuentes y relaciones en una transacción sin duplicar al reintentar", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "user-a");
    const id = await conversation(db, family);
    await saveExtraction(db, id, segments, extraction);
    await saveExtraction(db, id, segments, extraction);
    const data = await library(db, family);
    assert.equal(data.people.length, 1);
    assert.equal(data.conversations[0].pendingPeople?.[0].name, "Antonio");
    assert.equal(data.relationships!.length, 0);
    assert.equal(data.conversations[0].claims.length, 1);
    assert.equal(data.conversations[0].segments[0].start, 32);
    assert.equal(data.conversations[0].segments[0].speaker, "Hablante 1");
    assert.equal(data.conversations[0].events[0].personIds.length, 2);
    assert.equal((await db.all("SELECT * FROM relationships")).length, 1);
    assert.equal(data.conversations[0].status, "ready");
  } finally {
    await db.close();
  }
});
test("conserva la cita y señala una relación nueva que crearía un ciclo", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "cycle-user");
    const first = structuredClone(extraction);
    first.people[1].name = "Antonio Sánchez";
    first.relationships = [{ fromKey: "manuel", toKey: "antonio", type: "padre", claimKey: "c1" }];
    await saveExtraction(db, await conversation(db, family), segments, first);
    const laterSegments = segments.map((segment) => ({ ...segment, id: randomUUID() }));
    const later = structuredClone(first);
    later.claims[0].segmentId = laterSegments[0].id;
    later.relationships = [{ fromKey: "antonio", toKey: "manuel", type: "padre", claimKey: "c1" }];
    const id = await conversation(db, family);
    await saveExtraction(db, id, laterSegments, later);
    const data = await library(db, family);
    assert.equal(data.relationships!.length, 1);
    const saved = data.conversations.find((item) => item.id === id)!;
    assert.equal(saved.claims[0].certainty, "contradictory");
    assert.equal(saved.claims[0].quote, segments[0].text);
    assert.match(saved.summary, /no se añadieron al árbol/);
  } finally {
    await db.close();
  }
});
test("guarda el título generado solo cuando no se ha puesto uno propio", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "user-title");
    const generated = await conversation(db, family);
    const renamed = await conversation(db, family);
    await db.all("UPDATE conversations SET title=? WHERE id=?", ["Una conversación familiar", generated]);
    await db.all("UPDATE conversations SET title=? WHERE id=?", ["Mi título", renamed]);
    const result = { ...extraction, title: "La mudanza a Madrid" };
    await saveExtraction(db, generated, segments, result);
    const laterSegments = segments.map((segment) => ({ ...segment, id: randomUUID() }));
    await saveExtraction(db, renamed, laterSegments, { ...result, claims: result.claims.map((claim) => ({ ...claim, segmentId: laterSegments[0].id })) });
    const rows = await db.all("SELECT id,title FROM conversations WHERE family_id=?", [family]);
    assert.equal(rows.find((row) => row.id === generated)?.title, "La mudanza a Madrid");
    assert.equal(rows.find((row) => row.id === renamed)?.title, "Mi título");
  } finally {
    await db.close();
  }
});
test("reutiliza nombres completos y deja nombres cortos pendientes de revisión", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "user-a");
    await saveExtraction(
      db,
      await conversation(db, family),
      segments,
      extraction,
    );
    const pending = (await library(db, family)).conversations[0].pendingPeople![0];
    await db.all("DELETE FROM conversation_pending_people WHERE person_id=?", [pending.id]);
    const laterSegments = segments.map((s) => ({ ...s, id: randomUUID() }));
    const later = structuredClone(extraction);
    later.claims[0].segmentId = laterSegments[0].id;
    await saveExtraction(
      db,
      await conversation(db, family),
      laterSegments,
      later,
    );
    const data = await library(db, family);
    assert.equal(
      data.people.filter((p) => p.name === "Manuel Sánchez").length,
      1,
    );
    const existing = data.people.find((p) => p.name === "Antonio")!;
    const proposed = data.conversations.flatMap((c) => c.pendingPeople || []).find((p) => p.name === "Antonio")!;
    assert.deepEqual(proposed.candidateIds, [existing.id]);
    await mergePeople(db, family, proposed.id, existing.id);
    assert.equal((await library(db, family)).people.length, 2);
  } finally {
    await db.close();
  }
});
test("deja los nombres parciales y cortos para revisión", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "partial-names");
    await saveExtraction(db, await conversation(db, family), segments, {
      ...extraction,
      people: [
        { key: "manuel", name: "Manuel Sánchez Rayo", aliases: [] },
        { key: "antonio", name: "Antonio Sánchez Rayo", aliases: [] },
      ],
    });
    const laterSegments = segments.map((segment) => ({ ...segment, id: randomUUID() }));
    await saveExtraction(db, await conversation(db, family), laterSegments, {
      ...extraction,
      claims: extraction.claims.map((claim) => ({ ...claim, segmentId: laterSegments[0].id })),
    });
    const data = await library(db, family);
    assert.equal(data.people.filter((person) => person.name.startsWith("Manuel")).length, 1);
    const pending = data.conversations.flatMap((conversation) => conversation.pendingPeople || []);
    const short = pending.find((person) => person.name === "Antonio")!;
    assert.deepEqual(short.candidateIds, [data.people.find((person) => person.name === "Antonio Sánchez Rayo")!.id]);
    assert.equal(pending.find((person) => person.name === "Manuel Sánchez")!.candidateIds.length, 1);
  } finally {
    await db.close();
  }
});
test("aísla familias y rechaza fusiones entre ellas", async () => {
  const db = createDatabase(":memory:");
  try {
    const a = await ensureFamily(db, "a"),
      b = await ensureFamily(db, "b");
    await saveExtraction(db, await conversation(db, a), segments, extraction);
    assert.equal((await library(db, b)).conversations.length, 0);
    const data = await library(db, a);
    await assert.rejects(
      () => mergePeople(db, b, data.people[0].id, data.conversations[0].pendingPeople![0].id),
      /inexistente/,
    );
  } finally {
    await db.close();
  }
});
test("el worker procesa la cola sin claves reales utilizando proveedores de prueba", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "user");
    await conversation(db, family);
    assert.equal(
      await processNext(db, {
        readAudio: async () => Buffer.from("fixture"),
        transcribe: async () => segments,
        extract: async () => extraction,
      }),
      true,
    );
    assert.equal((await library(db, family)).conversations[0].status, "ready");
    assert.equal(
      await processNext(db, {
        readAudio: async () => Buffer.from(""),
        transcribe: async () => segments,
        extract: async () => extraction,
      }),
      false,
    );
  } finally {
    await db.close();
  }
});
test("los fallos conservan el audio y reprograman el trabajo", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "user");
    await conversation(db, family);
    await processNext(db, {
      readAudio: async () => Buffer.from(""),
      transcribe: async () => {
        throw new Error("Error de cita literal: contenido privado");
      },
      extract: async () => extraction,
    });
    const [job] = await db.all("SELECT * FROM processing_jobs");
    assert.equal(job.status, "queued");
    assert.equal(job.attempts, 1);
    assert.equal((await library(db, family)).conversations[0].status, "queued");
    assert.match(job.error, /transcribir/);
    assert.doesNotMatch(job.error, /contenido privado/);
  } finally {
    await db.close();
  }
});

test("el diagnóstico indica la etapa y el código sin guardar detalles privados", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "user");
    await conversation(db, family);
    await processNext(db, {
      readAudio: async () => Buffer.from("fixture"),
      transcribe: async () => {
        throw new Error("ElevenLabs rechazó la transcripción (401)");
      },
      extract: async () => extraction,
    });
    const [job] = await db.all("SELECT * FROM processing_jobs");
    assert.match(job.error, /ElevenLabs: 401/);
    assert.doesNotMatch(job.error, /fixture/);
  } finally {
    await db.close();
  }
});

test("conserva y señala versiones de fechas diferentes sin elegir una", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "user");
    await saveExtraction(
      db,
      await conversation(db, family),
      segments,
      extraction,
    );
    const laterSegments = segments.map((s) => ({
      ...s,
      id: randomUUID(),
      text: s.text.replace("1964", "1965"),
    }));
    const later = structuredClone(extraction);
    later.claims[0].segmentId = laterSegments[0].id;
    later.claims[0].quote = laterSegments[0].text;
    later.claims[0].statement = "La familia se mudó en 1965.";
    later.events[0].year = 1965;
    await saveExtraction(
      db,
      await conversation(db, family),
      laterSegments,
      later,
    );
    const events = (await library(db, family)).conversations.flatMap(
      (c) => c.events,
    );
    assert.deepEqual(events.map((e) => e.year).sort(), [1964, 1965]);
    assert.ok(events.every((e) => e.certainty === "contradictory"));
  } finally {
    await db.close();
  }
});

test("dos padres incompatibles en un audio quedan para revisión en cualquier orden", async () => {
  for (const reverse of [false, true]) {
    const db = createDatabase(":memory:");
    try {
      const family = await ensureFamily(db, "dos-padres");
      const batch = structuredClone(extraction);
      batch.people[1].name = "Antonio Sánchez";
      batch.people.push({ key: "otro", name: "Pedro Pérez", aliases: [] });
      batch.claims.push({ ...batch.claims[0], key: "otro-padre" });
      batch.relationships = [
        { fromKey: "antonio", toKey: "manuel", type: "padre", claimKey: "c1" },
        { fromKey: "otro", toKey: "manuel", type: "padre", claimKey: "otro-padre" },
      ];
      if (reverse) batch.relationships.reverse();
      await saveExtraction(db, await conversation(db, family), segments, batch);
      const data = await library(db, family);
      assert.equal(data.relationships!.length, 0);
      assert.ok(data.conversations[0].claims.every((c) => c.certainty === "contradictory" && c.quote === batch.claims[0].quote));
    } finally { await db.close(); }
  }
});

test("dos audios reutilizan el vínculo incluso en sentido inverso y sobreviven al borrado del primero", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "dos-audios");
    const save = async (inverse: boolean) => {
      const id = await conversation(db, family), segmentId = randomUUID();
      const quote = inverse ? "Germán Pardo Rayo es hijo de María del Mar." : "María del Mar es madre de Germán Pardo Rayo.";
      await saveExtraction(db, id, [{ ...segments[0], id: segmentId, text: quote }], {
        summary: quote, events: [],
        people: [{ key: "g", name: "Germán Pardo Rayo", aliases: [] }, { key: "m", name: "María del Mar", aliases: [] }],
        claims: [{ key: "dato", personKey: "g", segmentId, quote, statement: quote, certainty: "pending" }],
        relationships: [inverse ? { fromKey: "g", toKey: "m", type: "hijo", claimKey: "dato" } : { fromKey: "m", toKey: "g", type: "madre", claimKey: "dato" }],
      });
      return id;
    };
    const first = await save(false);
    await Promise.all([save(true), save(false)]);
    const before = await library(db, family);
    assert.equal(before.people.length, 2);
    assert.equal(before.relationships?.length, 1);
    assert.equal((await db.all("SELECT id FROM relationships")).length, 1);
    assert.equal((await db.all("SELECT id FROM audio_relationship_citations")).length, 2);
    assert.equal(before.conversations.flatMap((c) => c.claims).length, 3);
    await db.transaction(async (tx) => {
      await preserveOtherCitations(tx, family, first, "audio");
      await tx.all("DELETE FROM conversations WHERE id=?", [first]);
    });
    const after = await library(db, family);
    assert.equal(after.relationships?.length, 1);
    assert.equal(after.relationships![0].type, "madre");
    assert.equal((await db.all("SELECT id FROM audio_relationship_assertions")).length, 2);
  } finally { await db.close(); }
});

test("el worker consulta el árbol y vuelve a cotejar altas manuales hechas durante la extracción", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "manual-y-audio");
    const me = randomUUID(), brother = randomUUID(), mother = randomUUID();
    await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?),(?,?,?)", [me,family,"Germán Pardo Rayo",brother,family,"Eugenio Pardo Rayo"]);
    await db.all("UPDATE people SET aliases=? WHERE id=?", [JSON.stringify(["Uge"]),brother]);
    await db.all("INSERT INTO manual_relationships VALUES(?,?,?,?,?)", [randomUUID(),family,brother,me,"hermano"]);
    await conversation(db, family);
    const quote = "Uge es hermano de Germán Pardo Rayo. María del Mar Rayo Matas es su madre.";
    await processNext(db, {
      readAudio: async () => Buffer.from("fixture"),
      transcribe: async () => [{ ...segments[0], text: quote }],
      extract: async (_segments, people, links) => {
        assert.equal(people.length, 2);
        assert.equal(links[0].fromId, brother);
        await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?)", [mother, family, "María del Mar Rayo Matas"]);
        await db.all("INSERT INTO manual_relationships VALUES(?,?,?,?,?)", [randomUUID(),family,mother,me,"madre"]);
        return { summary: quote, events: [], people: [
          {key:"g",name:"Germán Pardo Rayo",aliases:[]}, {key:"u",name:"Uge",aliases:[]}, {key:"m",name:"María del Mar Rayo Matas",aliases:[]},
        ], claims: [{...extraction.claims[0],personKey:"u",quote}], relationships: [
          {fromKey:"u",toKey:"g",type:"hermano",claimKey:"c1"}, {fromKey:"m",toKey:"g",type:"madre",claimKey:"c1"},
        ] };
      },
    });
    const result = await library(db, family);
    assert.equal(result.people.length, 3);
    assert.equal(result.conversations[0].pendingPeople?.length, 0);
    assert.equal(result.conversations[0].claims[0].personId, brother);
    assert.equal(result.relationships?.length, 2);
    assert.equal((await db.all("SELECT id FROM relationships")).length, 0);
    assert.equal((await db.all("SELECT id FROM audio_relationship_citations")).length, 2);
  } finally { await db.close(); }
});

test("un apellido omitido, una transcripción parecida y un rol ocupado quedan por identificar", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "nombres-parecidos");
    const son = randomUUID(), mother = randomUUID();
    await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?),(?,?,?)", [son, family, "Germán Pardo Rayo", mother, family, "María del Mar Rayo Matas"]);
    await db.all("INSERT INTO manual_relationships VALUES(?,?,?,?,?)", [randomUUID(), family, mother, son, "madre"]);
    for (const name of ["Germán Rayo", "Germán Pardo Raya", "Marta García Sanz"]) {
      const segment = { ...segments[0], id: randomUUID(), text: name };
      const relation = name.startsWith("Marta");
      await saveExtraction(db, await conversation(db, family), [segment], {
        summary: name, events: [], people: [{key:"p",name,aliases:[]}, ...(relation ? [{key:"h",name:"Germán Pardo Rayo",aliases:[]}] : [])],
        claims: [{ ...extraction.claims[0], personKey:"p", segmentId: segment.id, quote:name }],
        relationships: relation ? [{fromKey:"p",toKey:"h",type:"madre",claimKey:"c1"}] : [],
      });
    }
    const result = await library(db, family);
    assert.equal(result.people.length, 2);
    const pending = result.conversations.flatMap((c) => c.pendingPeople || []);
    assert.equal(pending.length, 3);
    for (const p of pending) assert.deepEqual(p.candidateIds, [p.name.startsWith("Marta") ? mother : son]);
    assert.equal(result.relationships?.length, 1);
  } finally { await db.close(); }
});

test("aísla claves ambiguas y referencias rotas sin perder hechos independientes", () => {
  const data = structuredClone(extraction);
  data.people.push(data.people[1]);
  data.claims.push({ ...data.claims[0], key: "c2", personKey: "antonio" });
  data.claims.push({ ...data.claims[0], key: "c3", statement: " " });
  data.summary = "Resumen con información descartada";
  const result = validateConversationEvidence(data, segments);
  assert.deepEqual(result.people.map((p) => p.key), ["manuel"]);
  assert.deepEqual(result.claims.map((c) => c.key), ["c1"]);
  assert.deepEqual(result.relationships, []);
  assert.deepEqual(result.events, []);
  assert.doesNotMatch(result.summary, /información descartada/);
});

test("no conserva un evento con una cita ausente aunque las demás sean válidas", () => {
  const data = structuredClone(extraction);
  data.events[0].claimKeys.push("ausente");
  data.relationships[0].claimKey = "ausente";
  const result = validateConversationEvidence(data, segments);
  assert.deepEqual(result.claims, extraction.claims);
  assert.deepEqual(result.events, []);
  assert.deepEqual(result.relationships, []);
});

test("M1 · tras fallar extracción y guardado, se transcribe una vez y se recuperan las dos etapas", async()=>{
 const db=createDatabase(":memory:");
 try{
 const family=await ensureFamily(db,"M1");
 const id=await conversation(db,family);
 let calls=0,reads=0,loads=0;
 const provider={readAudio:async()=>{loads++;return Buffer.from("audio")},transcribe:async()=>{calls++;return segments},extract:async()=>{if(++reads===1)throw Error("fallo");return extraction}};
 await processNext(db,provider);
 assert.equal((await db.all("SELECT transcript FROM audio_progress")).length,1);
 await db.all("CREATE TRIGGER stop_save BEFORE INSERT ON segments BEGIN SELECT RAISE(ABORT,'fallo'); END");
 await db.all("UPDATE processing_jobs SET available_at='2000'");
 await processNext(db,provider);
 assert.equal((await db.all("SELECT * FROM people")).length,0);
 assert.ok((await db.all("SELECT facts FROM audio_progress"))[0].facts);
 await db.all("DROP TRIGGER stop_save");
 await db.all("UPDATE processing_jobs SET available_at='2000'");
 await processNext(db,provider);
 assert.deepEqual([loads,calls,reads],[1,1,2]);
 assert.equal((await db.all("SELECT * FROM audio_progress")).length,0);
 const result=await library(db,family);
 assert.equal(result.conversations[0].id,id);
 assert.equal(result.conversations[0].status,"ready");
 assert.equal((await db.all("SELECT * FROM people")).length,2);
 assert.equal((await db.all("SELECT * FROM segments")).length,1);
 assert.equal((await db.all("SELECT * FROM relationships")).length,1);
 }finally{await db.close()}
});

test("M1 · una dirección invertida queda bloqueada con su cita y una razón",async()=>{
 const db=createDatabase(":memory:");
 try{
 const f=await ensureFamily(db,"dirección");
 const facts=structuredClone(extraction);
 const quote="Antonio Ruiz es padre de Manuel Sánchez.";
 facts.people[1].name="Antonio Ruiz";
 facts.claims[0].quote=quote;
 facts.relationships[0].type="padre";
 facts.events=[];
 await saveExtraction(db,await conversation(db,f),[{...segments[0],text:quote}],facts);
 const data=await library(db,f);
 assert.equal(data.relationships?.length,0);
 assert.match(data.conversations[0].claims[0].blockReason!,/invertida/);
 assert.equal(data.conversations[0].claims[0].quote,quote);
 }finally{await db.close()}
});

test("el procesamiento respeta la extensión elegida por quien subió el audio", async () => {
  const db = createDatabase(":memory:");
  try {
    const family = await ensureFamily(db, "user");
    const id = await conversation(db, family);
    await db.all("INSERT INTO app_users VALUES(?,?,?,?,?)", ["abc","ana","ana","unused","2026"]);
    await db.all("INSERT INTO account_preferences(user_id,summary_style,ai_consent) VALUES(?,?,'v1')", ["abc","detailed"]);
    await db.all("INSERT INTO media_permissions(id,conversation_id,manager) VALUES(?,?,?)", ["audio:"+id,id,"abc"]);
    let selected: string | undefined;
    await processNext(db, {
      readAudio: async () => Buffer.from("fixture"),
      transcribe: async () => segments,
      extract: async (_segments, _people, _relationships, style) => {
        selected = style;
        return extraction;
      },
    });
    assert.equal(selected, "detailed");
    assert.equal((await library(db, family)).conversations[0].status, "ready");
  } finally {
    await db.close();
  }
});

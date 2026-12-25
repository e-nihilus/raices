import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { type Library, type Extraction } from "@raices/shared";
import { createDatabase } from "../src/db.ts";
import { createApp } from "./legacy-fixture.ts";
import { library } from "../src/store.ts";
import {
  proposeSummary,
  restoreBranchContext,
} from "../src/branch-evidence.ts";
import { answerArchive } from "../../mobile/src/lib/archive-answer.ts";
import {
  speakerContext,
  voiceMap,
} from "../../mobile/src/lib/speaker-review.ts";

const quote = "Luego, por parte de mi padre está mi tío Nilo con su mujer Eva.";
const summary =
  "Otros recuerdos. Nilo es tío del hablante, pero no se especifica de qué lado de la familia; Eva es su esposa.";
const segment = {
  id: "s",
  speaker: "Voz A",
  start: 52.9,
  end: 63,
  text: quote,
};
const people = ["Ivo", "Zoe", "Alba", "Vera", "Nilo"].map((name) => ({
  id: name,
  name,
  candidateIds: [],
  aliases: [],
}));
const data = (...texts: string[]): Library => ({
  people,
  conversations: [
    {
      id: "c",
      title: "Test",
      createdAt: "",
      status: "ready",
      summary,
      duration: 90,
      error: null,
      claims: [],
      events: [],
      bookmarks: [],
      segments: texts.map((text, i) => ({ ...segment, text, id: String(i) })),
    },
  ],
});

test("recupera la rama omitida sin inventar personas ni cambiar afirmaciones ajenas", () => {
  const facts: Extraction = {
    summary: "",
    people: [],
    events: [],
    relationships: [],
    claims: [
      {
        key: "k",
        personKey: null,
        segmentId: "s",
        quote: "mi tío Nilo",
        statement:
          "Nilo es tío del hablante; no se especifica de qué lado de la familia.",
        certainty: "pending",
      },
    ],
  };
  for (const [parent, side] of [
    ["madre", "materna"],
    ["padre", "paterna"],
  ]) {
    const s = { ...segment, text: quote.replace("padre", parent) };
    const result = restoreBranchContext(facts, [s]);
    assert.ok(result.claims[0].statement.includes(side));
    assert.ok(s.text.includes(result.claims[0].quote));
    assert.equal(result.relationships.length, 0);
    assert.equal(result.people.length, 0);
    assert.ok(
      proposeSummary(summary, [s])?.summary.endsWith(
        side + "; Eva es su esposa.",
      ),
    );
  }
  for (const text of [
    "¿" + quote + "?",
    quote.replace("está", "no está"),
    "Creo que " + quote,
  ]) {
    assert.equal(proposeSummary(summary, [{ ...segment, text }]), undefined);
  }
  assert.equal(
    proposeSummary(summary, [
      segment,
      { ...segment, id: "x", text: quote.replace("padre", "madre") },
    ]),
    undefined,
  );
});

test("dos voces y excepciones identificadas, dudosas y heredadas cambian la perspectiva", () => {
  const d = data("Mi hermana es Vera.", "Mi hermana es Alba.");
  const c = d.conversations[0];
  c.segments[1].speaker = "Voz B";
  c.speakers = [
    { label: "Voz A", personId: "Ivo", revision: 1 },
    { label: "Voz B", personId: "Zoe", revision: 1 },
  ];
  const ask = (name: string) =>
    answerArchive(d, "¿Quién es la hermana de " + name + "?");
  assert.match(ask("Ivo").text, /Vera es hermana de Ivo/);
  assert.match(ask("Zoe").text, /Alba es hermana de Zoe/);
  const s = c.segments[0];
  s.voiceOverride = { personId: null, inherit: false, revision: 1 };
  assert.equal(ask("Ivo").sources.length, 0);
  s.voiceOverride = { personId: "Zoe", inherit: false, revision: 2 };
  assert.match(speakerContext(s, voiceMap(c), people), /hermana de Zoe/);
  assert.match(ask("Zoe").text, /versiones distintas/);
  assert.equal(ask("Zoe").versions?.length, 2);
  s.voiceOverride = { personId: null, inherit: true, revision: 3 };
  assert.equal(ask("Ivo").sources[0].segment, "0");
});

test("el archivo separa homónimos y vincula fechas, lugares y acontecimientos a sus citas", () => {
  const d = data(
    "Ivo Lago nació en Vigo en 1940.",
    "Ivo Mar nació en Lugo en 1952.",
    "Ivo Lago se mudó a León en 1972.",
    "Ivo nació en Madrid en 1930.",
  );
  d.people = ["Ivo Lago", "Ivo Mar"].map((name) => ({
    ...people[0],
    name,
    id: name,
  }));
  assert.equal(
    answerArchive(d, "¿Qué ocurrió en 1952?").sources[0].segment,
    "1",
  );
  assert.match(answerArchive(d, "¿Qué pasó en Vigo?").text, /1940/);
  const q = "¿Dónde nació Ivo?";
  assert.equal(answerArchive(d, q).choices?.length, 2);
  const result = answerArchive(d, q, "Ivo Lago");
  assert.match(result.text, /Vigo/);
  assert.deepEqual(
    result.sources.map((s) => s.segment),
    ["0"],
  );
  assert.match(answerArchive(d, "¿Cuándo nació Ivo Mar?").text, /1952/);
  assert.equal(
    answerArchive(d, "¿Qué acontecimientos hay de Ivo Lago?").versions?.length,
    2,
  );
  assert.match(answerArchive(d, "¿Dónde se mudó Ivo Lago?").text, /León/);
  assert.match(answerArchive(d, "¿Dónde nació Vera?").text, /suficiente/);
  assert.match(
    answerArchive(data("Ivo no nació en Vigo."), "¿Dónde nació Ivo?").text,
    /suficiente/,
  );
  assert.match(
    answerArchive(data("Ivo nació en 1940."), "¿Dónde nació Ivo?").text,
    /suficiente/,
  );
});

test("una cita partida no salta una excepción de voz", () => {
  const d = data("Por parte de mi padre,", "está mi tío Nilo.");
  d.conversations[0].segments[1].start = 63.5;
  const ask = () => answerArchive(d, "¿De qué rama es Nilo?");
  assert.equal(ask().sources.length, 2);
  d.conversations[0].segments[1].voiceOverride = {
    inherit: false,
    personId: "Ivo",
    revision: 1,
  };
  assert.match(ask().text, /suficiente/);
});

test("API de revisión aislada, aceptación explícita e historial sin modificar la extracción", async () => {
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error();
  const send = (path: string, method: string, body: object, token = "") =>
    fetch("http://127.0.0.1:" + addr.port + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
  try {
    const register = async (username: string) =>
      (
        await send("/fixtures/legacy", "POST", {
          username,
          password: "password-123",
        })
      ).json();
    const a = await register("primera"),
      b = await register("segunda");
    const family = async (user: string) =>
      (
        await db.all(
          "SELECT family_id FROM app_family_members WHERE user_id=?",
          [user],
        )
      )[0].family_id;
    const f = await family(a.user.id);
    const [p, other, cid, sid] = Array.from({ length: 4 }, () => randomUUID());
    for (const [id, familyId] of [
      [p, f],
      [other, await family(b.user.id)],
    ])
      await db.all("INSERT INTO people(id,name,family_id) VALUES(?,'Ivo',?)", [
        id,
        familyId,
      ]);
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type,summary,extraction) VALUES (?,?,'test','today','ready','file','audio/mp4',?,'{}')",
      [cid, f, summary],
    );
    await db.all("INSERT INTO segments VALUES (?,?,52,60,?,'Voz A')", [
      sid,
      cid,
      quote,
    ]);
    const read = async () => (await library(db, f)).conversations[0];
    const review = async (body: object, token = a.token) =>
      (await send("/conversations/" + cid + "/review", "PUT", body, token))
        .status;
    const select = { kind: "participant", personId: p, selected: true };
    assert.equal(await review(select, b.token), 404);
    assert.equal(await review({ ...select, personId: other }), 409);
    assert.equal(await review(select), 200);
    assert.deepEqual((await read()).participantIds, [p]);
    assert.deepEqual((await read()).speakers, []);
    const voice = {
      kind: "voice",
      segmentId: sid,
      personId: p,
      inherit: false,
      revision: 0,
    };
    assert.equal(await review({ ...voice, personId: other }), 404);
    assert.equal(await review({ ...voice, segmentId: randomUUID() }), 404);
    assert.equal(await review(voice), 200);
    assert.equal(await review(voice), 409);
    assert.equal((await read()).segments[0].voiceOverride?.personId, p);
    assert.equal(await review({ ...voice, personId: null, revision: 1 }), 200);
    assert.equal((await read()).segments[0].voiceOverride?.personId, null);
    const proposal = (await read()).summaryProposal!;
    const acceptance = {
      kind: "summary",
      segmentId: sid,
      revision: 0,
      previous: summary,
      proposed: proposal.summary,
      quote,
    };
    assert.equal(await review({ ...acceptance, proposed: "Inventado" }), 409);
    assert.equal(await review({ ...acceptance, quote: "Inventada" }), 409);
    assert.equal((await read()).summary, summary);
    assert.equal(await review(acceptance), 200);
    assert.equal(await review(acceptance), 409);
    const c = await read();
    assert.equal(c.summaryHistory?.[0].previous, summary);
    assert.equal(c.summary, proposal.summary);
    assert.equal(c.summaryProposal, undefined);
    assert.equal(c.segments[0].text, quote);
    assert.equal(
      (
        await db.all("SELECT extraction FROM conversations WHERE id=?", [cid])
      )[0].extraction,
      "{}",
    );
    assert.equal((await library(db, f)).relationships?.length, 0);
  } finally {
    server.close();
    await db.close();
  }
});

test("M1 · fecha y parentesco partidos requieren la misma voz, sin confundir participantes con narradores",()=>{
 for(const [head,tail,question,expected] of [
 ["Nilo nació en","1948.","¿Cuándo nació Nilo?",/1948/],
 ["Alba es madre de","Nilo.","¿Quién es la madre de Nilo?",/Alba/]
 ] as const){
 const d=data(head,tail);
 const c=d.conversations[0];
 c.participantIds=["Nilo"];
 const next=c.segments[1];next.start=c.segments[0].end+.1;next.end=next.start+1;
 const ask=()=>answerArchive(d,question);
 assert.match(ask().text,expected);
 assert.equal(ask().sources.length,2);
 next.speaker="Voz B";assert.doesNotMatch(ask().text,expected);
 next.speaker="Voz A";next.voiceOverride={inherit:false,personId:"Zoe",revision:1};assert.doesNotMatch(ask().text,expected);
 next.voiceOverride=undefined;next.start+=3;assert.doesNotMatch(ask().text,expected);
 }
});

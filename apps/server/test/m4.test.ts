import { storyDraft } from "../src/story-draft.ts";
import { suggestPhoto } from "../src/document-ai.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID as uuid } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createDatabase } from "../src/db.ts";
import { createApp } from "./legacy-fixture.ts";
import { saveAudio, readAudio, deleteAudio } from "../src/audio.ts";
import { saveDocumentFile, deleteDocumentFile } from "../src/documents.ts";
import {
  biography,
  profilePieces,
  readingPhotos,
  type Library,
} from "@raices/shared";

test("M4 · las versiones discordantes se conservan con sus citas y se retira la fuente excluida", () => {
  const data = {
    people: [{ id: "eva" }],
    conversations: [],
    documents: [1940, 1941].map((year, i) => ({
      id: "doc" + i,
      title: "Acta " + i,
      text: "Nació en " + year,
      status: "ready",
      relationships: [],
      media: { policy: "include", subjects: ["eva"] },
      claims: [
        {
          id: "claim" + i,
          quote: "Nació en " + year,
          certainty: "confirmed",
          passages: [{ zone: "Margen", page: 1 }],
        },
      ],
      events: [
        {
          personIds: ["eva"],
          claimIds: ["claim" + i],
          type: "nacimiento",
          certainty: "confirmed",
          year,
        },
      ],
    })),
  } as unknown as Library;
  const rows = biography(data, "eva");
  assert.equal(rows.length, 2);
  assert.ok(
    rows.every(
      (r) =>
        r.warning.includes("incompatibles") && r.location.includes("Margen"),
    ),
  );
  data.documents![0].media!.policy = "exclude";
  assert.equal(biography(data, "eva").length, 1);
  assert.equal(biography(data, "eva")[0].warning, "");
  data.documents![1].events[0].certainty = "pending";
  assert.match(biography(data, "eva")[0].warning, /pendiente/);
  data.documents![1].claims[0].quote = "Texto inventado";
  assert.deepEqual(biography(data, "eva"), []);
});

test("M4 · permisos, etiquetas, revisión privada, copia de audio y revocación en tres cuentas", async () => {
  assert.ok(!process.env.DATABASE_URL && !process.env.SUPABASE_URL);
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error();
  const url = "http://127.0.0.1:" + addr.port;
  const source = uuid(),
    doc = uuid(),
    segment = uuid(),
    person = uuid(),
    claim = uuid();
  const audioPath = "test/" + source,
    docPath = "test/" + doc;
  const call = (token: string, path: string, body?: unknown) =>
    fetch(url + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  const account = async (username: string) =>
    (
      await call("", "/fixtures/legacy", {
        username,
        password: "abc-test-1234",
      })
    ).json();
  try {
    const a = await account("prueba1"),
      b = await account("prueba2"),
      peer = await account("prueba3");
    const family = (
      await db.all("SELECT family_id FROM app_family_members WHERE user_id=?", [
        a.user.id,
      ])
    )[0].family_id;
    await db.all("UPDATE app_family_members SET family_id=? WHERE user_id=?", [
      family,
      peer.user.id,
    ]);
    const bytes = execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=300:duration=5",
      "-f",
      "mp3",
      "pipe:1",
    ]);
    const image = execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=blue:s=600x400",
      "-frames:v",
      "1",
      "-c:v",
      "mjpeg",
      "-f",
      "image2pipe",
      "pipe:1",
    ]);
    await saveAudio(audioPath, bytes, "audio/mpeg");
    await saveDocumentFile(docPath, image, "image/jpeg");
    await db.all("INSERT INTO people(id,name,family_id) VALUES(?,'Eva',?)", [
      person,
      family,
    ]);
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Audio reservado','2026','ready',?,'audio/mpeg')",
      [source, family, audioPath],
    );
    const quote = "Eva estudió en el colegio azul.";
    await db.all("INSERT INTO segments VALUES (?,?,1,2,?,NULL)", [
      segment,
      source,
      quote,
    ]);
    await db.all("INSERT INTO claims VALUES (?,?,?,?,?,?,'confirmed')", [
      claim,
      source,
      person,
      segment,
      quote,
      quote,
    ]);
    await db.all(
      "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES (?,?,'Imagen reservada','foto','a.jpg','image/jpeg',?,'2026','ready')",
      [doc, family, docPath],
    );
    const audio = "/media/audio/" + source,
      photo = "/media/document/" + doc,
      story = "/media/story/" + person;
    const edit = (
      path: string,
      revision: number,
      policy: string,
      tags: string[] = [],
      token = a.token,
    ) =>
      call(token, path + "/settings", {
        revision,
        policy,
        tags,
        subjects: [person],
      });
    const reading = audio + "/reading";
    assert.equal((await call(a.token, reading)).status, 404);
    const clip = { segment, before: 0.5, after: 0.5 };
    assert.equal((await call(a.token, audio + "/clip", clip)).status, 404);
    assert.equal((await call(a.token, photo + "/thumbnail")).status, 404);
    assert.equal((await edit(audio, 0, "include")).status, 200);
    assert.equal((await edit(photo, 0, "include", ["calle"])).status, 200);
    assert.equal((await edit(photo, 1, "include", ["jardín"])).status, 200);
    assert.equal((await edit(photo, 1, "exclude")).status, 409);
    assert.equal((await edit(photo, 2, "include", [], peer.token)).status, 403);
    assert.equal(
      (await call(a.token, photo + "/suggest", { consent: false })).status,
      400,
    );
    const data = await (await call(a.token, "/library")).json();
    assert.equal(profilePieces(data, person).length, 2);
    const memory = data.conversations[0],
      picture = data.documents[0];
    assert.deepEqual(readingPhotos(memory, data.documents), [picture]);
    for (const changes of [
      { status: "failed" },
      { mimeType: "application/pdf" },
      { media: { policy: "include", subjects: [uuid()] } },
      { media: { ...picture.media, policy: "archive" } },
      { media: { ...picture.media, policy: "exclude" } },
    ]) {
      assert.deepEqual(readingPhotos(memory, [{ ...picture, ...changes }]), []);
    }
    assert.deepEqual(
      readingPhotos({ ...memory, media: undefined }, [picture]),
      [],
    );
    assert.equal((await call(b.token, reading)).status, 404);
    assert.deepEqual(await (await call(peer.token, reading)).json(), {
      revision: 1,
      text: "Audio reservado\n\n" + quote,
    });
    assert.equal(
      (await call(a.token, photo + "/thumbnail?revision=1")).status,
      404,
    );
    assert.deepEqual(data.documents[0].media.tags, ["jardín"]);
    assert.match(
      (await (await call(a.token, photo + "/thumbnail")).json()).uri,
      /^data:image\/jpeg;base64,/,
    );
    assert.equal((await call(b.token, photo + "/thumbnail")).status, 404);
    assert.equal((await call(b.token, audio + "/clip", clip)).status, 404);
    assert.equal((await call(b.token, story, { action: "read" })).status, 404);
    assert.doesNotMatch(
      await (await call(b.token, "/export")).text(),
      /reservad|colegio azul/,
    );
    const preview = await (await call(a.token, audio + "/clip", clip)).json();
    assert.equal(preview.start, 0.5);
    const pcm = execFileSync(
      "ffmpeg",
      [
        "-loglevel",
        "error",
        "-i",
        "pipe:0",
        "-ar",
        "8000",
        "-ac",
        "1",
        "-f",
        "s16le",
        "pipe:1",
      ],
      { input: Buffer.from(preview.audio, "base64") },
    );
    assert.ok(Math.abs(pcm.length / 16000 - 2) < 0.12);
    assert.deepEqual(await readAudio(audioPath), bytes);
    const approved = { ...clip, preview: preview.preview, reviewed: true };
    assert.equal(
      (await call(peer.token, audio + "/clip", approved)).status,
      409,
    );
    assert.equal(
      (await call(a.token, audio + "/clip", { ...approved, after: 1 })).status,
      409,
    );
    assert.equal((await call(a.token, audio + "/clip", approved)).status, 200);
    const draft = await (await call(a.token, story, { action: "read" })).json();
    assert.equal(draft.paragraphs[0].segment, segment);
    const output = { action: "export", stamp: draft.stamp };
    assert.equal((await call(a.token, story, output)).status, 403);
    assert.equal(
      (
        await call(a.token, story, {
          action: "review",
          stamp: draft.stamp,
          selected: [claim],
        })
      ).status,
      200,
    );
    assert.equal((await call(peer.token, story, output)).status, 403);
    assert.match(
      await (await call(a.token, story, output)).text(),
      /colegio azul/,
    );
    const personal = "La escuela estaba en la plaza.";
    const editDraft = {
      action: "correct",
      stamp: draft.stamp,
      correction: { id: claim, text: personal },
    };
    const corrected = await (await call(a.token, story, editDraft)).json();
    assert.equal(corrected.reviewed, false);
    assert.equal(corrected.paragraphs[0].correction, personal);
    assert.equal((await call(a.token, story, output)).status, 409);
    assert.equal(
      (await call(a.token, story, { ...output, stamp: corrected.stamp }))
        .status,
      403,
    );
    assert.equal((await call(a.token, story, editDraft)).status, 409);
    assert.doesNotMatch(
      await (await call(peer.token, story, { action: "read" })).text(),
      /escuela estaba/,
    );
    const approvedDraft = await (
      await call(a.token, story, {
        action: "review",
        stamp: corrected.stamp,
        selected: [claim],
      })
    ).json();
    assert.equal(approvedDraft.reviewed, true);
    const exported = await (
      await call(a.token, story, { ...output, stamp: approvedDraft.stamp })
    ).json();
    assert.match(exported.text, /Corrección personal · La escuela estaba/);
    assert.ok(exported.text.includes(quote));
    assert.ok(exported.text.includes("Fuente · Audio reservado"));
    assert.equal((await edit(photo, 2, "exclude")).status, 200);
    assert.equal((await edit(audio, 1, "exclude")).status, 200);
    for (const token of [a.token, peer.token]) {
      assert.doesNotMatch(
        await (await call(token, story, { action: "read" })).text(),
        /escuela estaba|colegio azul/,
      );
      assert.equal((await call(token, photo + "/thumbnail")).status, 404);
      assert.equal((await call(token, audio + "/clip", clip)).status, 404);
      assert.equal((await call(token, audio + "/export")).status, 404);
      assert.equal((await call(token, reading)).status, 404);
      assert.doesNotMatch(
        await (await call(token, "/export")).text(),
        /reservad|colegio azul|jardín/,
      );
      assert.deepEqual(
        profilePieces(await (await call(token, "/library")).json(), person),
        [],
      );
    }
    assert.equal((await call(a.token, story, output)).status, 409);
  } finally {
    await deleteAudio(audioPath);
    await deleteDocumentFile(docPath);
    await new Promise<void>((r) => server.close(() => r()));
    await db.close();
  }
});

test("M4 · sugerencias visuales delimitadas sin enviar identidades ni aceptar nombres", async () => {
  const originalFetch = globalThis.fetch,
    originalKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test";
  let tags = ["playa", "barco", "playa"];
  globalThis.fetch = async (_, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.store, false);
    assert.equal(body.input.length, 1);
    assert.equal(body.input[0].content[0].type, "input_image");
    assert.equal(body.input[0].content.length, 1);
    return Response.json({
      id: "resp_test",
      object: "response",
      status: "completed",
      output: [
        {
          type: "message",
          role: "assistant",
          id: "msg_test",
          status: "completed",
          content: [
            {
              type: "output_text",
              text: JSON.stringify({ tags }),
              annotations: [],
            },
          ],
        },
      ],
    });
  };
  try {
    const ask = () => suggestPhoto(Buffer.from("fixture"), "image/jpeg");
    assert.deepEqual(await ask(), ["playa", "barco"]);
    tags = ["Eva Pérez"];
    await assert.rejects(ask);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalKey;
  }
});

test("5.11 · una corrección sobrevive al reanálisis solo con una cita única de la misma fuente", () => {
  const base = {
    id: "old",
    source: "doc",
    title: "Registro",
    location: "Pág. 1",
    text: "Vivía en Jaén",
    warning: "",
  };
  const draft = storyDraft(JSON.stringify(["old"]), [{ ...base }]);
  assert(!draft.change("unknown", "otra"));
  assert(draft.change("old", "Aclaración familiar"));
  const raw = draft.serialize(draft.selected);
  const updated = { ...base, id: "new", title: "Registro de 1920" };
  const current = storyDraft(raw, [updated]);
  assert.deepEqual(current.selected, ["new"]);
  assert.equal(Reflect.get(updated, "correction"), "Aclaración familiar");
  for (const rows of [
    [{ ...base, source: "otra" }],
    [{ ...base, text: "Se fue a Madrid" }],
    [
      { ...base, id: "a" },
      { ...base, id: "b" },
    ],
  ]) {
    storyDraft(raw, rows);
    assert.ok(rows.every((p) => !("correction" in p)));
  }
  assert(current.change("new", ""));
  assert.equal(current.serialize(current.selected), '["new"]');
});

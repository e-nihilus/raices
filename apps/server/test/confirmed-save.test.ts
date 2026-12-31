import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { Library } from "@raices/shared";
import {
  syncConfirmedSave,
  type ConfirmedSave,
} from "../../mobile/src/lib/confirmed-save.ts";
import { createDatabase } from "../src/db.ts";
import { deleteAudio } from "../src/audio.ts";
import { deleteDocumentFile } from "../src/documents.ts";
import { createApp } from "./legacy-fixture.ts";

test("una respuesta descartada o sin el elemento nuevo no abre una ficha vacía", async () => {
  const empty = { conversations: [], people: [], documents: [] };
  for (const kind of ["interview", "document", "review"] as const) {
    const save = { kind, id: "pendiente" };
    assert.equal(await syncConfirmedSave(save, async () => undefined), false);
    assert.equal(await syncConfirmedSave(save, async () => empty), false);
  }
  assert.equal(
    await syncConfirmedSave({ kind: "correction" }, async () => undefined),
    false,
  );
});

test("tras guardar, el fallo del GET se recupera sin repetir entrevistas, documentos ni correcciones", async () => {
  assert.ok(
    !process.env.DATABASE_URL && !process.env.SUPABASE_URL,
    "Usar solo almacenamiento local de pruebas",
  );
  const db = createDatabase(":memory:");
  const app = createApp(db);
  const server = app.listen(0, "127.0.0.1");
  const calls: string[] = [];
  server.on("request", (req) => calls.push(req.method + " " + req.url));
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = "http://127.0.0.1:" + address.port;
    const account = await fetch(base + "/fixtures/legacy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "guardado", password: "password-123" }),
    });
    assert.equal(account.status, 201);
    const headers = { Authorization: "Bearer " + (await account.json()).token };
    async function post(path: string, input: object) {
      const multipart = input instanceof FormData;
      const response = await fetch(base + path, {
        method: "POST",
        headers: multipart
          ? headers
          : { ...headers, "Content-Type": "application/json" },
        body: multipart ? input : JSON.stringify(input),
      });
      assert.ok(response.ok, path + " " + response.status);
      return response.json();
    }

    const all = db.all.bind(db);
    let fail = false;
    db.all = async (sql, values) => {
      if (fail && sql.includes("interview_originals"))
        throw Error("Fallo de lectura simulado");
      return all(sql, values);
    };
    async function recover(save: ConfirmedSave) {
      const start = calls.length;
      let snapshot: Library | undefined;
      const read = async () => {
        const response = await fetch(base + "/library", { headers });
        if (!response.ok) throw Error("Lectura fallida");
        snapshot = (await response.json()) as Library;
        return snapshot;
      };
      fail = true;
      assert.equal(await syncConfirmedSave(save, read), false);
      assert.equal(await syncConfirmedSave(save, read), false);
      fail = false;
      assert.equal(await syncConfirmedSave(save, read), true);
      assert.deepEqual(calls.slice(start), Array(3).fill("GET /library"));
      assert.ok(snapshot);
      return snapshot;
    }

    const id = randomUUID();
    const audio = execFileSync("ffmpeg", [
      "-nostdin",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=0.4",
      "-c:a",
      "aac",
      "-movflags",
      "frag_keyframe+empty_moov",
      "-f",
      "mp4",
      "pipe:1",
    ]);
    const interview = new FormData();
    interview.append("id", id);
    interview.append("duration", "0.4");
    interview.append(
      "audio",
      new Blob([new Uint8Array(audio)], { type: "audio/mp4" }),
      "voz.m4a",
    );
    await post("/interview/finish", interview);
    const conversations = (await recover({ kind: "interview", id }))
      .conversations;
    assert.deepEqual(
      conversations.map((c) => c.id),
      [id],
    );

    const form = new FormData();
    form.append("title", "Carta");
    form.append("kind", "Carta");
    form.append(
      "file",
      new Blob(["Una carta"], { type: "text/plain" }),
      "carta.txt",
    );
    const doc = await post("/documents", form);
    const docs = (await recover({ kind: "document", id: doc.id })).documents;
    assert.deepEqual(
      docs?.map((d) => d.id),
      [doc.id],
    );

    const segment = randomUUID(),
      claim = randomUUID();
    await all("UPDATE conversations SET status='ready' WHERE id=?", [id]);
    await all(
      "INSERT INTO segments(id,conversation_id,start_time,end_time,text) VALUES(?,?,0,1,'Jaén')",
      [segment, id],
    );
    await all(
      "INSERT INTO claims(id,conversation_id,segment_id,quote,statement,certainty) VALUES(?,?,?,'Jaén','Viaje','pending')",
      [claim, id, segment],
    );
    const input = {
      action: "claim",
      id: claim,
      previousQuote: "Jaén",
      quote: "Jaén",
      previousStatement: "Viaje",
      statement: "Viaje a Jaén",
    };
    const { token } = await post("/corrections/preview", input);
    await post("/corrections/apply", {
      input,
      token,
      reason: "Precisar lugar",
    });
    const corrected = await recover({ kind: "correction" });
    assert.equal(
      corrected.conversations[0].claims[0].statement,
      input.statement,
    );
    const review = { kind: "review", id: claim } as const;
    assert.equal(await syncConfirmedSave(review, async () => corrected), false);
    await post("/claims/" + claim + "/review/apply", {
      originalStatement: input.statement,
      statement: input.statement,
      relationshipId: null,
      relationshipType: null,
    });
    const reviewed = await recover(review);
    assert.equal(reviewed.conversations[0].claims[0].certainty, "confirmed");
    assert.equal(
      (await all("SELECT version FROM correction_history")).length,
      2,
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const row of await db.all(
      "SELECT audio_path FROM conversations UNION SELECT audio_path FROM interview_originals",
    ))
      await deleteAudio(row.audio_path);
    for (const row of await db.all("SELECT storage_path FROM documents"))
      await deleteDocumentFile(row.storage_path);
    await db.close();
  }
});

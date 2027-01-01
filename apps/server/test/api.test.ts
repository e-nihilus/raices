import { writeMarks } from "@raices/shared";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDatabase } from "../src/db.ts";
import { createApp } from "./legacy-fixture.ts";
test("API: autenticación, upload, idempotencia, reproducción, exportación y borrado", async () => {
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("No address");
  const url = `http://127.0.0.1:${addr.port}`;
  try {
    assert.equal((await fetch(`${url}/library`)).status, 401);
    const account = await fetch(`${url}/fixtures/legacy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Prueba",
        password: "strong-password-123",
      }),
    });
    assert.equal(account.status, 201);
    const headers = { Authorization: `Bearer ${(await account.json()).token}` };
    const id = randomUUID();
    const participant = randomUUID();
    await db.all(
      "INSERT INTO people(id,name,family_id) SELECT ?, 'Ivo', id FROM families",
      [participant],
    );
    const recordingNotes = [{ at: 4.25, text: "Rosa, julio de 1968" }];
    const form = () => {
      const body = new FormData();
      body.append("id", id);
      body.append("participantIds", JSON.stringify([participant, participant]));
      body.append("title", "La infancia");
      body.append("duration", "12");
      body.append("bookmarks", writeMarks({ bookmarks: [], recordingNotes }));
      body.append("createdAt", "2026-12-12T16:18:00.000Z");
      body.append(
        "audio",
        new Blob([Buffer.from("audio fixture")], { type: "audio/mp4" }),
        "audio.m4a",
      );
      return body;
    };
    assert.equal(
      (
        await fetch(`${url}/conversations`, {
          method: "POST",
          headers,
          body: form(),
        })
      ).status,
      201,
    );
    assert.equal(
      (
        await fetch(`${url}/conversations`, {
          method: "POST",
          headers,
          body: form(),
        })
      ).status,
      200,
    );
    const library = await (await fetch(`${url}/library`, { headers })).json();
    assert.deepEqual(library.conversations[0].recordingNotes, recordingNotes);
    assert.deepEqual(library.conversations[0].participantIds, [participant]);
    assert.deepEqual(library.conversations[0].speakers, []);
    assert.equal(library.conversations.length, 1);
    assert.equal(
      library.conversations[0].createdAt,
      "2026-12-12T16:18:00.000Z",
    );
    const documentForm = new FormData();
    documentForm.append("approximateDate", " Década de 1940 ");
    documentForm.append("title", "Partida familiar");
    documentForm.append("kind", "Documento oficial");
    documentForm.append(
      "file",
      new Blob([Buffer.from("%PDF-1.7\nfixture")], { type: "application/pdf" }),
      "partida.pdf",
    );
    const uploadedDocument = await fetch(`${url}/documents`, {
      method: "POST",
      headers,
      body: documentForm,
    });
    assert.equal(uploadedDocument.status, 201);
    const documentId = (await uploadedDocument.json()).id;
    const documentLibrary = await (
      await fetch(`${url}/library`, { headers })
    ).json();
    assert.equal(documentLibrary.documents[0].id, documentId);
    assert.equal(documentLibrary.documents[0].approximateDate, "Década de 1940");
    const signedDocument = await (
      await fetch(`${url}/documents/${documentId}/file-url`, { headers })
    ).json();
    assert.equal(
      await (await fetch(`${url}${signedDocument.url}`)).text(),
      "%PDF-1.7\nfixture",
    );
    assert.equal(
      (await fetch(`${url}/document-file/${documentId}?expires=1&sig=bad`))
        .status,
      403,
    );
    const stranger = await fetch(`${url}/fixtures/legacy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "OtraPersona",
        password: "strong-password-123",
      }),
    });
    const strangerHeaders = {
      Authorization: `Bearer ${(await stranger.json()).token}`,
    };
    assert.equal(
      (
        await fetch(`${url}/documents/${documentId}/file-url`, {
          headers: strangerHeaders,
        })
      ).status,
      404,
    );
    documentForm.set("preventDuplicate","true");
    const blockedCopy=await fetch(url+"/documents",{method:"POST",headers,body:documentForm});
    assert.equal(blockedCopy.status,409);
    const conflict = await blockedCopy.json();
    assert.equal(conflict.code, "DOCUMENT_DUPLICATE");
    assert.equal(conflict.existingId, documentId);
    assert.equal((await db.all("SELECT id FROM documents")).length, 1);
    documentForm.delete("approximateDate");
    documentForm.delete("preventDuplicate");
    const duplicate = await fetch(url + "/documents", {
      method: "POST",
      headers,
      body: documentForm,
    });
    assert.equal(duplicate.status, 201);
    const copy = (await duplicate.json()).id;
    const claim = randomUUID(),
      quote = "Una línea. Otra línea.";
    await db.all(
      "UPDATE documents SET status='ready',extracted_text=? WHERE id=?",
      [quote, documentId],
    );
    await db.all("INSERT INTO document_claims VALUES(?,?,NULL,?,?,'pending')", [
      claim,
      documentId,
      quote,
      quote,
    ]);
    const passages = [
      { page: 1, zone: "Margen", quote: "Una línea." },
      { page: 2, zone: "Pie", quote: "Otra línea." },
    ];
    const locate = async (
      rows = passages,
      revision = 0,
      auth = headers,
      doc = documentId,
    ) =>
      (
        await fetch(
          url + "/documents/" + doc + "/claims/" + claim + "/passages",
          {
            method: "POST",
            headers: { ...auth, "Content-Type": "application/json" },
            body: JSON.stringify({ revision, passages: rows }),
          },
        )
      ).status;
    assert.equal(await locate(passages, 0, strangerHeaders), 404);
    assert.equal(await locate(passages, 0, headers, copy), 404);
    assert.equal(await locate([{ ...passages[0], quote: "Inventada" }]), 422);
    assert.equal(await locate(), 200);
    assert.equal(await locate(), 200);
    assert.equal(await locate([]), 409);
    const reviewed = (
      await (await fetch(url + "/library", { headers })).json()
    ).documents.find((d: { id: string }) => d.id === documentId);
    assert.deepEqual(reviewed.identicalFiles, [copy]);
    assert.deepEqual(reviewed.claims[0].passages, passages);
    assert.equal(reviewed.claims[0].certainty, "pending");
    assert.equal(reviewed.claims[0].passageRevision, 1);
    assert.equal(
      (await fetch(url + "/documents/" + copy, { method: "DELETE", headers }))
        .status,
      200,
    );
    const signed = await (
      await fetch(`${url}/conversations/${id}/audio-url`, { headers })
    ).json();
    assert.equal(
      await (await fetch(`${url}${signed.url}`)).text(),
      "audio fixture",
    );
    assert.equal(
      (await fetch(`${url}/audio/${id}?expires=1&sig=bad`)).status,
      403,
    );
    const exported = await (await fetch(`${url}/export`, { headers })).json();
    assert.deepEqual(exported.conversations[0].recordingNotes, recordingNotes);
    assert.equal(exported.conversations[0].title, "La infancia");
    assert.equal(
      (
        await fetch(`${url}/conversations/${id}`, {
          method: "PATCH",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Madrid" }),
        })
      ).status,
      200,
    );
    assert.equal(
      (await fetch(`${url}/conversations/${id}`, { method: "DELETE", headers }))
        .status,
      200,
    );
    assert.equal(
      (
        await fetch(`${url}/documents/${documentId}`, {
          method: "DELETE",
          headers,
        })
      ).status,
      200,
    );
    assert.equal(
      (await (await fetch(`${url}/library`, { headers })).json()).conversations
        .length,
      0,
    );
    assert.deepEqual(await db.all("SELECT * FROM document_passages"), []);
    assert.deepEqual(await db.all("SELECT * FROM document_fingerprints"), []);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  documentFileError,
  documentKinds,
  documentMime,
  maxDocumentBytes,
} from "@raices/shared";
import { createDatabase } from "../src/db.ts";
import { deleteDocumentFile } from "../src/documents.ts";
import { createApp } from "./legacy-fixture.ts";

test("una foto deja de ser válida al elegir Vídeo y vuelve a ser válida al volver a Fotografía", () => {
  for (const name of ["foto.JPG", "foto.jpeg", "foto.PNG", "foto.webp"]) {
    const mime = documentMime(name, "application/octet-stream");
    assert.equal(documentFileError("Fotografía antigua", mime, 100), null);
    assert.match(documentFileError("Vídeo", mime, 100) ?? "", /MP4/);
    assert.equal(documentFileError("Fotografía antigua", mime, 100), null);
  }
});

test("MP4 solo corresponde a Vídeo y los documentos pueden incluir imágenes escaneadas", () => {
  for (const kind of documentKinds) {
    assert.equal(
      documentFileError(kind, "video/mp4") === null,
      kind === "Vídeo",
    );
    assert.equal(
      documentFileError(kind, "image/png") === null,
      kind !== "Vídeo",
    );
    for (const ext of [
      "pdf",
      "docx",
      "txt",
      "md",
      "markdown",
      "ged",
      "gedcom",
    ]) {
      assert.equal(
        documentFileError(kind, documentMime("archivo." + ext)) === null,
        kind !== "Vídeo" && kind !== "Fotografía antigua",
        kind + " " + ext,
      );
    }
  }
});

test("reconoce tipos de texto genéricos, extensiones en mayúsculas y metadatos incompletos", () => {
  assert.equal(
    documentMime("árbol.GED", "text/plain"),
    "text/vnd.familysearch.gedcom",
  );
  assert.equal(
    documentMime("notas.MD", "text/plain;charset=utf-8"),
    "text/markdown",
  );
  assert.equal(documentMime("archivo", "application/pdf"), "application/pdf");
  assert.equal(documentFileError("Vídeo", documentMime("clip.MP4")), null);
  assert.ok(documentFileError("Vídeo", documentMime("foto.png", "video/mp4")));
  assert.ok(
    documentFileError(
      "Fotografía antigua",
      documentMime("foto.heic", "image/heic"),
    ),
  );
  assert.ok(documentFileError("Carta", documentMime("archivo.bin")));
});

test("rechaza archivos vacíos y admite exactamente el máximo indicado", () => {
  const check = (size: number) =>
    documentFileError("Carta", "application/pdf", size);
  assert.match(check(0) ?? "", /vacío/);
  assert.equal(check(maxDocumentBytes), null);
  assert.match(check(maxDocumentBytes + 1) ?? "", /20 MB/);
});

test("la API comprueba categoría, contenido y tamaño incluso sin el selector móvil", async () => {
  assert.ok(
    !process.env.DATABASE_URL && !process.env.SUPABASE_URL,
    "Usar solo almacenamiento local de pruebas",
  );
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const url = "http://127.0.0.1:" + address.port;
    const account = await fetch(url + "/fixtures/legacy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "archivo", password: "password-123" }),
    });
    assert.equal(account.status, 201);
    const headers = { Authorization: "Bearer " + (await account.json()).token };
    async function upload(kind: string, file: Blob, name: string) {
      const body = new FormData();
      body.append("title", "Prueba");
      body.append("kind", kind);
      body.append("file", file, name);
      const response = await fetch(url + "/documents", {
        method: "POST",
        headers,
        body,
      });
      await response.text();
      return response.status;
    }
    const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], {
      type: "image/png",
    });
    const video = new Blob(["0000ftypisom00000000"], { type: "video/mp4" });
    assert.equal(await upload("Vídeo", png, "foto.png"), 400);
    assert.equal(await upload("Fotografía antigua", video, "clip.mp4"), 400);
    assert.equal(
      await upload(
        "Vídeo",
        new Blob(["texto"], { type: "video/mp4" }),
        "falso.mp4",
      ),
      400,
    );
    assert.equal(
      await upload("Carta", new Blob(["a".repeat(300001)]), "larga.txt"),
      400,
    );
    const pdf = new Blob(["%PDF-", new Uint8Array(maxDocumentBytes - 5)], {
      type: "application/pdf",
    });
    assert.equal(
      await upload(
        "Carta",
        new Blob([pdf, "x"], { type: pdf.type }),
        "grande.pdf",
      ),
      413,
    );
    assert.equal((await db.all("SELECT id FROM documents")).length, 0);
    assert.equal(await upload("Carta", pdf, "limite.pdf"), 201);
    assert.equal(await upload("Fotografía antigua", png, "foto.png"), 201);
    assert.equal(await upload("Vídeo", video, "clip.mp4"), 201);
    assert.equal((await db.all("SELECT id FROM documents")).length, 3);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const row of await db.all("SELECT storage_path FROM documents"))
      await deleteDocumentFile(row.storage_path);
    await db.close();
  }
});

import {
  documentFileError,
  documentMime,
  maxDocumentBytes,
} from "@raices/shared";
import type { Express } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { preserveOtherCitations } from "../audio-links.ts";
import { cloud } from "../audio.ts";
import { redactHistory } from "../corrections.ts";
import type { Sql } from "../db.ts";
import { savePassages } from "../document-passages.ts";
import {
  confirmDocumentClaim,
  deleteDocumentFile,
  linkDocumentPerson,
  readDocumentFile,
  reviewImport,
  saveDocumentFile,
  validDocumentFile,
} from "../documents.ts";
import { registerPiece } from "../media.ts";
import { FamilyConflict, lockFamily, visibleTreePeople } from "../store.ts";
import { safeEquals, type Signature } from "./signed-media.ts";

const uuid = z.uuid();

class DuplicateDocument extends FamilyConflict {
  constructor(readonly existingId: string) {
    super("Este archivo ya está en la biblioteca con la misma categoría.");
  }
}
const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxDocumentBytes, files: 1, fields: 6 },
});

export function documentFileRoute(app: Express, db: Sql, signature: Signature) {
  app.get("/document-file/:id", async (req, res) => {
    const { expires, sig } = req.query;
    if (
      typeof expires !== "string" ||
      typeof sig !== "string" ||
      !/^\d+$/.test(expires) ||
      Number(expires) <= Date.now() ||
      !safeEquals(sig, signature(`document:${req.params.id}`, expires))
    )
      return res.sendStatus(403);
    const [doc] = await db.all("SELECT * FROM documents WHERE id=?", [
      req.params.id,
    ]);
    if (!doc) return res.sendStatus(404);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${doc.id}.${doc.mime_type === "application/pdf" ? "pdf" : doc.mime_type.split("/")[1]}"`,
    );
    res.type(doc.mime_type).send(await readDocumentFile(doc.storage_path));
  });
}

export function documentRoutes(app: Express, db: Sql, signature: Signature) {
  app.post(
    "/documents",
    rateLimit({ windowMs: 60_000, limit: 10 }),
    documentUpload.single("file"),
    async (req, res) => {
      if (!req.file)
        return res.status(400).json({ error: "Selecciona un archivo" });
      const title = z.string().trim().min(1).max(180).parse(req.body.title);
      const kind = z
        .string()
        .trim()
        .min(1)
        .max(80)
        .parse(req.body.kind || "Documento familiar");
      const mime = documentMime(req.file.originalname, req.file.mimetype);
      const error = documentFileError(kind, mime, req.file.size);
      if (error) return res.status(400).json({ error });
      if (!validDocumentFile(req.file.buffer, mime))
        return res.status(400).json({
          error:
            "Revisa el formato. Para TXT, Markdown y GEDCOM usa UTF-8 y hasta 300 000 caracteres.",
        });
      const id = randomUUID();
      const family = res.locals.familyId;
      const path = `${family}/${id}`;
      const approximateDate = z
        .string()
        .trim()
        .max(80)
        .parse(req.body.approximateDate ?? "");
      const author = z
        .string()
        .trim()
        .max(180)
        .parse(req.body.author ?? "");
      const perspective = req.body.perspective
        ? uuid.parse(req.body.perspective)
        : null;
      const digest = createHash("sha256").update(req.file.buffer).digest("hex");
      await saveDocumentFile(path, req.file.buffer, mime);
      try {
        await db.transaction(async (tx) => {
          await tx.all(
            "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES(?,?,?,?,?,?,?,?,?)",
            [
              id,
              family,
              title,
              kind,
              req.file!.originalname.slice(0, 180),
              mime,
              path,
              new Date().toISOString(),
              "queued",
            ],
          );
          await lockFamily(tx, family);
          if (
            perspective &&
            !(await visibleTreePeople(tx, family)).some(
              (p) => p.id === perspective,
            )
          )
            throw new FamilyConflict("Revisa la persona de referencia.");
          const [same] = await tx.all(
            "SELECT d.id FROM document_fingerprints f JOIN documents d ON d.id=f.document_id WHERE d.family_id=? AND f.digest=? AND d.kind=? ORDER BY d.created_at, d.id LIMIT 1",
            [family, digest, kind],
          );
          if (same && req.body.preventDuplicate === "true")
            throw new DuplicateDocument(same.id);
          await tx.all(
            "INSERT INTO document_context(document_id,author,perspective_id,approximate_date) VALUES(?,?,?,?)",
            [id, author, perspective, approximateDate || null],
          );
          await registerPiece(tx, "document", id, res.locals.userId);
          await tx.all(
            "INSERT INTO document_fingerprints(document_id,digest) VALUES(?,?)",
            [id, digest],
          );
          await tx.all(
            "INSERT INTO document_processing_jobs(id,document_id,available_at) VALUES(?,?,?)",
            [randomUUID(), id, new Date().toISOString()],
          );
        });
      } catch (error) {
        await deleteDocumentFile(path);
        if (error instanceof DuplicateDocument)
          return res.status(409).json({
            error: error.message,
            code: "DOCUMENT_DUPLICATE",
            existingId: error.existingId,
          });
        throw error;
      }
      res.status(201).json({ id, status: "queued" });
    },
  );
  const document = async (id: string, family: string) =>
    (
      await db.all("SELECT * FROM documents WHERE id=? AND family_id=?", [
        id,
        family,
      ])
    )[0];
  app.get("/documents/:id/file-url", async (req, res) => {
    const doc = await document(req.params.id as string, res.locals.familyId);
    if (!doc) return res.sendStatus(404);
    if (cloud) {
      const { data, error } = await cloud.storage
        .from("family-documents")
        .createSignedUrl(doc.storage_path, 600);
      if (error) throw error;
      return res.json({ url: data.signedUrl });
    }
    const expires = String(Date.now() + 600_000);
    res.json({
      url: `/document-file/${doc.id}?expires=${expires}&sig=${signature(`document:${doc.id}`, expires)}`,
    });
  });
  app.post("/documents/:id/retry", async (req, res) => {
    const doc = await document(req.params.id as string, res.locals.familyId);
    if (!doc) return res.sendStatus(404);
    if (doc.status !== "failed")
      return res
        .status(409)
        .json({ error: "El documento no está pendiente de reintento" });
    await db.transaction(async (tx) => {
      await tx.all(
        "UPDATE document_processing_jobs SET status='queued',attempts=0,error=NULL,available_at=? WHERE document_id=?",
        [new Date().toISOString(), doc.id],
      );
      await tx.all(
        "UPDATE documents SET status='queued',error=NULL WHERE id=?",
        [doc.id],
      );
    });
    res.json({ ok: true });
  });
  app.post("/documents/:id/claims/:claimId/passages", async (req, res) => {
    const status = await savePassages(
      db,
      res.locals.familyId,
      uuid.parse(req.params.id),
      uuid.parse(req.params.claimId),
      req.body,
    );
    if (status === 200) return res.json({ ok: true });
    res.status(status).json({
      error:
        status === 422
          ? "Comprueba la página, el texto literal y los pasajes repetidos."
          : status === 409
            ? "El documento ha cambiado. Actualiza la biblioteca y revisa los pasajes."
            : "Cita no disponible.",
    });
  });
  app.post("/documents/:id/review", async (req, res) => {
    const input = z
      .object({
        undo: z.boolean(),
        items: z
          .array(z.object({ id: uuid, reviewedIds: z.array(uuid) }))
          .min(1),
        distinct: z.array(uuid),
      })
      .parse(req.body);
    if (!input.undo && input.items.length > 30)
      throw new FamilyConflict("Revisa hasta 30 propuestas por grupo.");
    await reviewImport(
      db,
      res.locals.familyId,
      uuid.parse(req.params.id),
      input.items,
      input.distinct,
      input.undo,
    );
    res.json({ ok: true });
  });
  app.post("/documents/:id/claims/:claimId/confirm", async (req, res) => {
    const doc = await document(req.params.id as string, res.locals.familyId);
    if (!doc) return res.sendStatus(404);
    if (doc.status !== "ready")
      return res
        .status(409)
        .json({ error: "Espera a que termine el análisis" });
    const input = z
      .object({
        newPersonIds: z.array(uuid).default([]),
        reviewedIds: z.array(uuid).optional(),
      })
      .parse(req.body ?? {});
    const found = await confirmDocumentClaim(
      db,
      res.locals.familyId,
      doc.id,
      uuid.parse(req.params.claimId),
      input.newPersonIds,
      input.reviewedIds,
    );
    if (!found) return res.sendStatus(404);
    res.json({ ok: true });
  });
  app.post("/documents/:id/people/:personId/confirm", async (req, res) => {
    const { targetId } = z
      .object({ targetId: uuid.optional() })
      .parse(req.body ?? {});
    if (!targetId)
      return res.status(409).json({
        error:
          "Vincula la persona a una ficha o confirma el dato que la conecta con tu árbol.",
      });
    const found = await linkDocumentPerson(
      db,
      res.locals.familyId,
      uuid.parse(req.params.id),
      uuid.parse(req.params.personId),
      targetId,
    );
    if (!found) return res.sendStatus(404);
    res.json({ ok: true });
  });
  app.delete("/documents/:id", async (req, res) => {
    const doc = await document(req.params.id as string, res.locals.familyId);
    if (!doc) return res.sendStatus(404);
    if (["reading", "extracting"].includes(doc.status))
      return res
        .status(409)
        .json({ error: "Espera a que termine el procesamiento" });
    await deleteDocumentFile(doc.storage_path);
    await db.transaction(async (tx) => {
      await lockFamily(tx, res.locals.familyId);
      await preserveOtherCitations(tx, res.locals.familyId, doc.id, "document");
      await redactHistory(tx, res.locals.familyId, doc.id);
      await tx.all("DELETE FROM documents WHERE id=?", [doc.id]);
    });
    res.json({ ok: true });
  });
}

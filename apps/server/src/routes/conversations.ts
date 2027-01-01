import { readMarks, writeMarks } from "@raices/shared";
import type { Express } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { preserveOtherCitations } from "../audio-links.ts";
import { cloud, deleteAudio, readAudio, saveAudio } from "../audio.ts";
import {
  addParticipants,
  conversationReview,
  participants,
} from "../conversation-review.ts";
import { journal, redactHistory } from "../corrections.ts";
import type { Sql } from "../db.ts";
import { removeOriginals } from "../interview-originals.ts";
import { registerPiece } from "../media.ts";
import { lockFamily, visibleTreePeople } from "../store.ts";
import { forgetTreeSource } from "../tree-rebuild.ts";
import { safeEquals, type Signature } from "./signed-media.ts";

const uuid = z.uuid();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024, files: 1, fields: 6 },
});

export function audioRoute(app: Express, db: Sql, signature: Signature) {
  // Short-lived bearer capability for audio players that cannot set Authorization headers.
  app.get("/audio/:id", async (req, res) => {
    const position = req.query.position;
    if (
      position !== undefined &&
      (typeof position !== "string" || !/^([1-9]|1[0-9]|20)$/.test(position))
    )
      return res.sendStatus(403);
    const { expires, sig } = req.query;
    if (
      typeof expires !== "string" ||
      typeof sig !== "string" ||
      !/^\d+$/.test(expires) ||
      Number(expires) <= Date.now() ||
      !safeEquals(
        sig,
        signature(
          position
            ? "answer:" + req.params.id + ":" + position
            : (req.params.id as string),
          expires,
        ),
      )
    )
      return res.sendStatus(403);
    // Both the mix and individual answers must support seeking.
    const [c] = position
      ? await db.all(
          "SELECT i.audio_path,i.mime_type FROM interview_originals i JOIN conversations c ON c.id=i.conversation_id WHERE c.keep_audio=1 AND i.conversation_id=? AND i.position=?",
          [req.params.id, Number(position)],
        )
      : await db.all(
          "SELECT audio_path,mime_type FROM conversations WHERE id=? AND keep_audio=1",
          [req.params.id],
        );
    if (!c) return res.sendStatus(404);
    res.setHeader("Cache-Control", "private, no-store");
    const audio = await readAudio(c.audio_path);
    res.type(c.mime_type).set("Accept-Ranges", "bytes");
    const range = req.range(audio.length);
    if (range === -1)
      return res
        .status(416)
        .set("Content-Range", "bytes */" + audio.length)
        .end();
    if (Array.isArray(range) && range.type === "bytes" && range.length === 1) {
      const { start, end } = range[0];
      return res
        .status(206)
        .set("Content-Range", `bytes ${start}-${end}/${audio.length}`)
        .send(audio.subarray(start, end + 1));
    }
    res.send(audio);
  });
}

export function conversationRoutes(
  app: Express,
  db: Sql,
  signature: Signature,
) {
  app.post(
    "/conversations",
    rateLimit({ windowMs: 60_000, limit: 10 }),
    upload.single("audio"),
    async (req, res) => {
      const id = uuid.parse(req.body.id);
      const family = res.locals.familyId;
      const [existing] = await db.all(
        "SELECT * FROM conversations WHERE id=?",
        [id],
      );
      if (existing) {
        if (existing.family_id !== family) return res.sendStatus(404);
        return res.json({ id, status: existing.status });
      }
      if (!req.file)
        return res.status(400).json({ error: "Falta el archivo de audio" });
      const title = z
        .string()
        .trim()
        .min(1)
        .max(180)
        .parse(req.body.title || "Una conversación familiar");
      const duration = z.coerce
        .number()
        .min(0)
        .max(14400)
        .parse(req.body.duration || 0);
      const createdAt = req.body.createdAt
        ? z.iso.datetime({ offset: true }).parse(req.body.createdAt)
        : new Date().toISOString();
      const marks = readMarks(req.body.bookmarks || "[]", duration);
      const mime = req.file.mimetype;
      if (
        ![
          "audio/mp4",
          "audio/m4a",
          "audio/x-m4a",
          "audio/mpeg",
          "audio/mp3",
          "audio/wav",
          "audio/x-wav",
          "audio/webm",
          "audio/ogg",
          "audio/flac",
          "audio/x-flac",
          "audio/aac",
          "audio/x-caf",
          "audio/3gpp",
          "video/webm",
          "video/mp4",
          "application/octet-stream",
        ].includes(mime)
      )
        return res
          .status(400)
          .json({ error: "Formato de audio no compatible" });
      const path = `${family}/${randomUUID()}`;
      await saveAudio(path, req.file.buffer, mime);
      try {
        await db.transaction(async (tx) => {
          await tx.all(
            "INSERT INTO conversations(id,family_id,title,created_at,duration,status,audio_path,mime_type,bookmarks) VALUES(?,?,?,?,?,?,?,?,?)",
            [
              id,
              family,
              title,
              new Date(createdAt).toISOString(),
              duration,
              "queued",
              path,
              mime,
              writeMarks(marks),
            ],
          );
          await tx.all(
            "UPDATE conversations SET keep_audio=COALESCE((SELECT keep_audio FROM account_preferences WHERE CAST(user_id AS TEXT)=?),1) WHERE id=?",
            [res.locals.userId, id],
          );
          await registerPiece(tx, "audio", id, res.locals.userId);
          await addParticipants(
            tx,
            family,
            id,
            participants.parse(JSON.parse(req.body.participantIds || "[]")),
          );
          await tx.all(
            "INSERT INTO processing_jobs(id,conversation_id,available_at) VALUES(?,?,?)",
            [randomUUID(), id, new Date().toISOString()],
          );
        });
      } catch (error) {
        await deleteAudio(path);
        throw error;
      }
      res.status(201).json({ id, status: "queued" });
    },
  );
  const conversation = async (id: string, family: string) =>
    (
      await db.all("SELECT * FROM conversations WHERE id=? AND family_id=?", [
        id,
        family,
      ])
    )[0];
  conversationReview(app, db);
  app.put("/conversations/:id/speaker", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const family = res.locals.familyId;
    const { label, personId, revision } = z
      .object({
        label: z.string().min(1).max(120),
        personId: uuid.nullable(),
        revision: z.number().int().nonnegative(),
      })
      .parse(req.body);
    const status = await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      const [voice] = await tx.all(
        `SELECT c.id FROM conversations c JOIN segments s ON s.conversation_id=c.id
         WHERE c.id=? AND c.family_id=? AND c.status='ready' AND s.speaker=? LIMIT 1`,
        [id, family, label],
      );
      if (!voice) return 404;
      if (
        personId &&
        !(await visibleTreePeople(tx, family)).some((p) => p.id === personId)
      )
        return 404;
      const params = [personId, res.locals.userId, id, label];
      const saved =
        revision === 0
          ? await tx.all(
              `INSERT INTO conversation_speakers(person_id,changed_by,conversation_id,speaker,revision)
            VALUES(?,?,?,?,1) ON CONFLICT DO NOTHING RETURNING revision`,
              params,
            )
          : await tx.all(
              `UPDATE conversation_speakers SET person_id=?,changed_by=?,revision=revision+1
            WHERE conversation_id=? AND speaker=? AND revision=? RETURNING revision`,
              [...params, revision],
            );
      return saved.length ? 200 : 409;
    });
    if (status === 404)
      return res.status(404).json({ error: "Voz o persona no disponible." });
    if (status === 409)
      return res.status(409).json({
        error:
          "Esta voz ha cambiado. Actualiza la biblioteca y revisa la asignación.",
      });
    res.json({ ok: true });
  });
  app.patch("/conversations/:id", async (req, res) => {
    const c = await conversation(req.params.id as string, res.locals.familyId);
    if (!c) return res.sendStatus(404);
    const title = z.string().trim().min(1).max(180).parse(req.body.title);
    await db.transaction((tx) =>
      journal(
        tx,
        res.locals.familyId,
        res.locals.userId,
        "rename",
        "Cambio del título del recuerdo",
        () =>
          tx.all(
            "UPDATE conversations SET title=? WHERE id=? AND family_id=?",
            [title, c.id, res.locals.familyId],
          ),
      ),
    );
    res.json({ ok: true });
  });
  app.post("/conversations/:id/retry", async (req, res) => {
    const c = await conversation(req.params.id as string, res.locals.familyId);
    if (!c) return res.sendStatus(404);
    if (
      !c.keep_audio &&
      c.status === "failed" &&
      !(
        await db.all("SELECT 1 FROM audio_progress WHERE conversation_id=?", [
          c.id,
        ])
      ).length
    )
      return res.status(409).json({
        error: "El audio temporal ya se eliminó. Vuelve a enviar la grabación.",
      });
    if (!["failed", "queued"].includes(c.status))
      return res
        .status(409)
        .json({ error: "La conversación ya se está procesando o está lista" });
    await db.transaction(async (tx) => {
      await tx.all(
        "UPDATE processing_jobs SET status='queued',attempts=0,error=NULL,available_at=? WHERE conversation_id=?",
        [new Date().toISOString(), c.id],
      );
      await tx.all(
        "UPDATE conversations SET status='queued',error=NULL WHERE id=?",
        [c.id],
      );
    });
    res.json({ ok: true });
  });
  app.get("/conversations/:id/audio-url", async (req, res) => {
    const c = await conversation(req.params.id as string, res.locals.familyId);
    if (!c?.keep_audio) return res.sendStatus(404);
    if (req.query.position !== undefined) {
      const position = z.coerce
        .number()
        .int()
        .min(1)
        .max(20)
        .parse(req.query.position);
      const [original] = await db.all(
        "SELECT position FROM interview_originals WHERE conversation_id=? AND position=?",
        [c.id, position],
      );
      if (!original) return res.sendStatus(404);
      const expires = String(Date.now() + 600000);
      const sig = signature("answer:" + c.id + ":" + position, expires);
      return res.json({
        url: `/audio/${c.id}?position=${position}&expires=${expires}&sig=${sig}`,
      });
    }
    if (cloud) {
      const { data, error } = await cloud.storage
        .from("family-audio")
        .createSignedUrl(c.audio_path, 600);
      if (error) throw error;
      return res.json({ url: data.signedUrl });
    }
    const expires = String(Date.now() + 600_000);
    res.json({
      url: `/audio/${c.id}?expires=${expires}&sig=${signature(c.id, expires)}`,
    });
  });
  app.delete("/conversations/:id", async (req, res) => {
    const c = await conversation(req.params.id as string, res.locals.familyId);
    if (!c) return res.sendStatus(404);
    if (["transcribing", "extracting"].includes(c.status))
      return res.status(409).json({
        error: "Espera a que termine el procesamiento para eliminarlo",
      });
    const originals = await db.all(
      "SELECT audio_path FROM interview_originals WHERE conversation_id=?",
      [c.id],
    );
    await removeOriginals(originals.map((o) => o.audio_path));
    await deleteAudio(c.audio_path);
    await db.transaction(async (tx) => {
      await lockFamily(tx, res.locals.familyId);
      await forgetTreeSource(tx, res.locals.familyId, c.id);
      await preserveOtherCitations(tx, res.locals.familyId, c.id, "audio");
      await tx.all(
        "DELETE FROM people WHERE family_id=? AND id IN (SELECT person_id FROM conversation_pending_people WHERE conversation_id=?)",
        [res.locals.familyId, c.id],
      );
      await redactHistory(tx, res.locals.familyId, c.id);
      await tx.all("DELETE FROM conversations WHERE id=?", [c.id]);
    });
    res.json({ ok: true });
  });
}

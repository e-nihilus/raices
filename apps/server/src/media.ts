import {
  authorizeBook,
  bookPermissions,
  BookConflict,
} from "./book-permissions.ts";
import { personBookInput, writePersonBook } from "./person-book.ts";
import { quotaError } from "./quota.ts";
import { storyDraft } from "./story-draft.ts";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Express } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import {
  biography,
  mediaEdit,
  photoVocabulary,
  readingText,
  type Library,
  type Story,
} from "@raices/shared";
import { readAudio } from "./audio.ts";
import { readDocumentFile } from "./documents.ts";
import { library, visibleTreePeople } from "./store.ts";
import { fingerprint } from "./evidence.ts";
import type { Sql } from "./db.ts";
import { suggestPhoto } from "./document-ai.ts";

const kind = z.enum(["audio", "document"]);
type Kind = z.infer<typeof kind>;
const column = (k: Kind) => (k === "audio" ? "conversation_id" : "document_id");
const key = (k: Kind, id: string) => k + ":" + id;
export async function registerPiece(
  db: Sql,
  k: Kind,
  id: string,
  user: string,
) {
  await db.all(
    `INSERT INTO media_permissions(id,${column(k)},manager) VALUES(?,?,?)`,
    [key(k, id), id, user],
  );
}
async function piece(db: Sql, family: string, k: Kind, id: string) {
  const [row] = await db.all(
    `SELECT s.*,p.manager,p.policy,p.revision FROM ${k === "audio" ? "conversations" : "documents"} s LEFT JOIN media_permissions p ON p.${column(k)}=s.id WHERE s.id=? AND s.family_id=?`,
    [id, family],
  );
  return row;
}
export function archiveExport(data: Library) {
  const hidden = [...data.conversations, ...(data.documents ?? [])].some(
    (item) => item.media?.policy === "exclude",
  );
  if (!hidden) return data;
  // Avoid backlinks, names, matches and history derived from excluded items.
  const base = (item: { id: string; title: string; createdAt: string }) => ({
    id: item.id,
    title: item.title,
    createdAt: item.createdAt,
  });
  return {
    limited: true,
    conversations: data.conversations
      .filter((x) => x.media?.policy !== "exclude")
      .map((c) => ({
        ...base(c),
        segments: c.segments.map(({ text, start, end }) => ({
          text,
          start,
          end,
        })),
      })),
    documents: data.documents
      ?.filter((x) => x.media?.policy !== "exclude")
      .map((d) => ({ ...base(d), text: d.text })),
  };
}

export async function renderPiece(
  bytes: Buffer,
  clip?: { start: number; duration: number },
  book = false,
) {
  const dir = await mkdtemp(join(tmpdir(), "origins-media-"));
  try {
    const input = join(dir, "input");
    await writeFile(input, bytes, { mode: 0o600 });
    const args = clip
      ? [
          "-ss",
          String(clip.start),
          "-t",
          String(clip.duration),
          "-map",
          "0:a:0",
          "-ac",
          "1",
          "-b:a",
          "96k",
          "-f",
          "mp3",
        ]
      : [
          "-frames:v",
          "1",
          "-vf",
          book
            ? "scale='min(1080,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease"
            : "scale=320:320:force_original_aspect_ratio=decrease",
          "-c:v",
          "mjpeg",
          "-f",
          "image2pipe",
        ];
    const { stdout } = await promisify(execFile)(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        clip
          ? "mov,matroska,webm,ogg,wav,mp3,flac,aac,caf"
          : "jpeg_pipe,png_pipe,webp_pipe,image2",
        "-i",
        input,
        "-map_metadata",
        "-1",
        ...args,
        "pipe:1",
      ],
      { encoding: "buffer", timeout: 45000, maxBuffer: 4 * 1024 * 1024 },
    );
    if (stdout.length < 128) throw Error("Empty media");
    return stdout.toString("base64");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function mediaRoutes(app: Express, db: Sql) {
  const limit = rateLimit({ windowMs: 60000, limit: 30 });
  app.use("/media", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.post("/media/book-permissions", limit, async (req, res) => {
    const items = bookPermissions.parse(req.body);
    try {
      await authorizeBook(db, res.locals.familyId, res.locals.userId, items);
      res.json({ ok: true });
    } catch (error) {
      if (!(error instanceof BookConflict)) throw error;
      res.status(409).json({
        error:
          "Una pieza ha cambiado o no tienes permiso. No se ha modificado ninguna. Revisa la selección.",
      });
    }
  });
  app.post(
    "/media/person-book",
    rateLimit({ windowMs: 60000, limit: 8 }),
    async (req, res) => {
      const { personId, stamp } = z
        .object({ personId: z.uuid(), stamp: z.string().length(64).optional() })
        .strict()
        .parse(req.body);
      const { familyId, userId } = res.locals;
      const load = async () =>
        personBookInput(await library(db, familyId, userId), personId);
      const input = await load();
      const changed = () =>
        res.status(409).json({
          error:
            "Han cambiado los recuerdos o sus permisos. Genera el libro de nuevo.",
        });
      if (stamp)
        return input?.stamp === stamp ? res.json({ ok: true }) : changed();
      if (!input)
        return res.status(404).json({
          error: "No hay recuerdos autorizados disponibles para esta persona.",
        });
      if (!process.env.OPENAI_API_KEY)
        return res.status(503).json({
          error:
            "La redacción con IA no está configurada en el servidor. Puedes preparar el libro manualmente.",
        });
      const ctrl = new AbortController();
      res.once("close", () => ctrl.abort());
      try {
        const result = await writePersonBook(input, ctrl.signal);
        if ((await load())?.stamp !== input.stamp) return changed();
        res.json(result);
      } catch (error) {
        if (quotaError(error)) throw error;
        if (!ctrl.signal.aborted)
          res.status(502).json({
            error:
              "No se pudo completar la biografía con sus referencias. Vuelve a intentarlo.",
          });
      }
    },
  );
  app.post("/media/:kind/:id/settings", async (req, res) => {
    const k = kind.parse(req.params.kind),
      id = z.uuid().parse(req.params.id),
      { userId, familyId } = res.locals;
    const body = mediaEdit.parse(req.body);
    const row = await piece(db, familyId, k, id);
    if (!row) return res.sendStatus(404);
    if (row.manager && row.manager !== userId) return res.sendStatus(403);
    if (
      body.tags.length &&
      (k !== "document" || !row.mime_type.startsWith("image/"))
    )
      return res.sendStatus(400);
    const visible = new Set(
      (await visibleTreePeople(db, familyId)).map((p) => p.id),
    );
    if (body.subjects.some((p) => !visible.has(p))) return res.sendStatus(404);
    if ((row.revision ?? 0) !== body.revision)
      return res
        .status(409)
        .json({ error: "Actualiza la biblioteca para revisar los permisos." });
    const changed = await db.all(
      `INSERT INTO media_permissions(id,${column(k)},manager,revision,policy,tags,subjects) VALUES(?,?,?,?,?,?,?)
 ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, policy=excluded.policy,tags=excluded.tags,subjects=excluded.subjects WHERE media_permissions.revision=? AND media_permissions.manager=? RETURNING revision`,
      [
        key(k, id),
        id,
        userId,
        body.revision + 1,
        body.policy,
        JSON.stringify([...new Set(body.tags)]),
        JSON.stringify([...new Set(body.subjects)]),
        body.revision,
        userId,
      ],
    );
    if (!changed.length) return res.sendStatus(409);
    res.json({ ok: true });
  });
  app.get("/media/audio/:id/export", async (req, res) => {
    const row = await piece(
      db,
      res.locals.familyId,
      "audio",
      z.uuid().parse(req.params.id),
    );
    if (!row?.keep_audio || row.policy === "exclude")
      return res.sendStatus(404);
    res.json({ ok: true });
  });
  app.get("/media/audio/:id/reading", async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    const rows = await db.all(
      `SELECT c.title,c.summary,m.revision,s.text FROM conversations c
       JOIN media_permissions m ON m.conversation_id=c.id
       LEFT JOIN segments s ON s.conversation_id=c.id
       WHERE c.id=? AND c.family_id=? AND c.status='ready' AND m.policy='include'
       ORDER BY s.start_time`,
      [id, res.locals.familyId],
    );
    if (!rows.length) return res.sendStatus(404);
    const { title, summary, revision } = rows[0];
    res.json({
      revision,
      text: readingText(
        title,
        summary,
        rows.map((r) => r.text ?? ""),
      ),
    });
  });
  app.get("/media/document/:id/thumbnail", limit, async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    const get = () => piece(db, res.locals.familyId, "document", id);
    const row = await get();
    if (
      row?.policy !== "include" ||
      (req.query.revision !== undefined &&
        String(row.revision) !== req.query.revision) ||
      row.status !== "ready" ||
      !row.mime_type.startsWith("image/")
    )
      return res.sendStatus(404);
    const bytes = await renderPiece(
      await readDocumentFile(row.storage_path),
      undefined,
      req.query.book === "1",
    );
    if ((await get())?.revision !== row.revision) return res.sendStatus(404);
    res.json({ uri: "data:image/jpeg;base64," + bytes });
  });
  app.post("/media/document/:id/suggest", limit, async (req, res) => {
    const row = await piece(
      db,
      res.locals.familyId,
      "document",
      z.uuid().parse(req.params.id),
    );
    if (
      !row ||
      row.policy === "exclude" ||
      (row.manager && row.manager !== res.locals.userId) ||
      !row.mime_type.startsWith("image/")
    )
      return res.sendStatus(404);
    z.object({ consent: z.literal(true) }).parse(req.body);
    if (!process.env.OPENAI_API_KEY)
      return res.status(503).json({
        error: "Sugerencias sin configurar. Puedes escribir las etiquetas.",
      });
    const tags = await suggestPhoto(
      await readDocumentFile(row.storage_path),
      row.mime_type,
    );
    res.json({ tags: z.array(z.enum(photoVocabulary)).parse(tags) });
  });
  app.post("/media/audio/:id/clip", limit, async (req, res) => {
    const id = z.uuid().parse(req.params.id),
      { familyId, userId } = res.locals;
    const input = z
      .object({
        segment: z.uuid(),
        before: z.number().min(0).max(15),
        after: z.number().min(0).max(15),
        preview: z.uuid().optional(),
        reviewed: z.boolean().optional(),
      })
      .strict()
      .parse(req.body);
    const get = () => piece(db, familyId, "audio", id);
    const row = await get();
    if (!row?.keep_audio || row.policy !== "include" || row.status !== "ready")
      return res.sendStatus(404);
    const [s] = await db.all(
      "SELECT s.start_time,s.end_time FROM source_segments s JOIN segments t ON t.id=s.id WHERE t.conversation_id=? AND s.id=?",
      [id, input.segment],
    );
    if (!s) return res.sendStatus(404);
    const start = Math.max(0, s.start_time - input.before),
      duration = s.end_time + input.after - start;
    if (!(s.end_time > s.start_time && duration > 0 && duration <= 180))
      return res.status(422).json({
        error:
          "Elige un fragmento con tiempos válidos de hasta tres minutos, incluidos los márgenes.",
      });
    const stamp = fingerprint([
      userId,
      familyId,
      id,
      row.revision,
      input.segment,
      start,
      duration,
    ]);
    if (input.preview) {
      const receipt = previews.get(input.preview);
      if (
        !input.reviewed ||
        receipt?.stamp !== stamp ||
        receipt.expires < Date.now()
      )
        return res
          .status(409)
          .json({ error: "Vuelve a escuchar el clip y revisa sus permisos." });
      previews.delete(input.preview);
      return res.json({ ok: true });
    }
    const audio = await renderPiece(await readAudio(row.audio_path), {
      start,
      duration,
    });
    if ((await get())?.revision !== row.revision) return res.sendStatus(404);
    const preview = randomUUID();
    previews.set(preview, { stamp, expires: Date.now() + 600000 });
    setTimeout(() => previews.delete(preview), 600000).unref();
    res.json({ preview, audio, start });
  });
  const previews = new Map<string, { stamp: string; expires: number }>();
  app.post("/media/story/:id", async (req, res) => {
    const personId = z.uuid().parse(req.params.id),
      { familyId, userId } = res.locals;
    const input = z
      .object({
        action: z.enum(["read", "save", "review", "export", "correct"]),
        correction: z
          .object({ id: z.uuid(), text: z.string().trim().max(800) })
          .strict()
          .optional(),
        selected: z.array(z.uuid()).max(1500).optional(),
        stamp: z.string().optional(),
      })
      .strict()
      .parse(req.body);
    const data = await library(db, familyId, userId);
    const person = data.people.find((p) => p.id === personId);
    if (!person) return res.sendStatus(404);
    const paragraphs = biography(data, personId);
    const [draft] = await db.all(
      "SELECT selection,reviewed FROM private_stories WHERE user_id=? AND person_id=?",
      [userId, personId],
    );
    const privateDraft = storyDraft(draft?.selection, paragraphs);
    const stampFor = () =>
      fingerprint([
        person.name,
        paragraphs,
        [...data.conversations, ...(data.documents ?? [])]
          .filter(
            (i) =>
              i.media?.subjects.includes(personId) &&
              i.media.policy === "include",
          )
          .map((i) => [i.id, i.media?.revision])
          .sort(),
      ]);
    let stamp = stampFor();
    if (input.action !== "read" && input.stamp !== stamp)
      return res.status(409).json({
        error: "Las fuentes han cambiado. Abre otra vez el borrador.",
      });
    if (input.action === "correct") {
      const edit = input.correction;
      if (!edit || !privateDraft.change(edit.id, edit.text))
        return res.status(400).json({ error: "Párrafo no disponible." });
      stamp = stampFor();
    }
    const ids = new Set(
      input.action === "read" || input.action === "export"
        ? privateDraft.selected
        : (input.selected ?? privateDraft.selected),
    );
    const selected = paragraphs.filter((p) => ids.has(p.id)).map((p) => p.id);
    const review = fingerprint([stamp, selected]);
    let reviewed = draft?.reviewed === review;
    if (input.action === "export") {
      if (!reviewed || !selected.length) return res.sendStatus(403);
      if (
        input.selected &&
        fingerprint(input.selected) !== fingerprint(selected)
      )
        return res
          .status(409)
          .json({ error: "Cambió la selección. Revisa de nuevo el borrador." });
      const parts = paragraphs
        .filter((p) => selected.includes(p.id))
        .map((p) =>
          [
            p.year && (p.approximate ? "Hacia " : "") + p.year,
            p.warning,
            p.correction && "Corrección personal · " + p.correction,
            p.text,
            "Fuente · " + p.title + " · " + p.location,
          ]
            .filter(Boolean)
            .join("\n"),
        );
      return res.json({ text: [person.name, ...parts].join("\n\n") });
    }
    if (input.action !== "read") {
      reviewed = input.action === "review";
      if (reviewed && !selected.length) return res.sendStatus(400);
      const updated = await db.all(
        "INSERT INTO private_stories(user_id,person_id,selection,reviewed) VALUES(?,?,?,?) ON CONFLICT(user_id,person_id) DO UPDATE SET selection=excluded.selection,reviewed=excluded.reviewed WHERE private_stories.selection=? RETURNING person_id",
        [
          userId,
          personId,
          privateDraft.serialize(selected),
          reviewed ? review : null,
          draft?.selection ?? null,
        ],
      );
      if (!updated.length)
        return res.status(409).json({
          error: "El borrador ha cambiado. Vuelve a abrir la biografía.",
        });
    }
    res.json({ paragraphs, stamp, selected, reviewed } satisfies Story);
  });
}

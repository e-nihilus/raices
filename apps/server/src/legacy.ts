import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Express } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { profilePieces, type Piece } from "@raices/shared";
import { readAudio } from "./audio.ts";
import { readDocumentFile } from "./documents.ts";
import { library } from "./store.ts";
import type { Sql } from "./db.ts";

const digest = (bytes: Buffer | string) =>
  createHash("sha256").update(bytes).digest("hex");
const edit = z
  .object({
    revision: z.number().int().nonnegative(),
    delegate: z.uuid().nullable(),
    pieces: z.array(z.uuid()).max(1000),
  })
  .strict();
const members = async (db: Sql, family: string) =>
  db.all(
    `SELECT u.id,u.username FROM app_users u JOIN app_family_members m ON u.id=m.user_id WHERE m.family_id=?`,
    [family],
  );
type Selection = { id: string; revision: number };
function authorized(pieces: Piece[], saved: Selection[]) {
  return pieces.filter((item) =>
    saved.some((s) => s.id === item.id && item.media?.revision === s.revision),
  );
}
async function pack(
  db: Sql,
  family: string,
  name: string,
  pieces: Piece[],
  directory: string,
) {
  const files: { file: string; bytes: number; sha256: string; type: string }[] =
    [];
  const items = [];
  async function store(buffer: Buffer, type: string) {
    const ext: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "application/pdf": "pdf",
  "video/mp4":"mp4","text/plain":"txt","text/markdown":"md","text/vnd.familysearch.gedcom":"ged",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":"docx",
      "audio/mp4": "m4a",
      "audio/mpeg": "mp3",
      "audio/webm": "webm",
      "audio/wav": "wav",
      "audio/ogg": "ogg",
      "audio/flac": "flac",
      "audio/m4a": "m4a",
      "audio/aac": "aac",
    };
    const file = "original-" + (files.length + 1) + "." + (ext[type] ?? "bin");
    if (!buffer.length) throw Error("Falta un original");
    await writeFile(join(directory, file), buffer, { mode: 0o600 });
    files.push({ file, bytes: buffer.length, sha256: digest(buffer), type });
    return file;
  }
  for (const item of pieces) {
    const audio = "segments" in item;
    const [row] = await db.all(
      audio
        ? "SELECT audio_path,mime_type FROM conversations WHERE family_id=? AND id=?"
        : "SELECT storage_path,mime_type FROM documents WHERE family_id=? AND id=?",
      [family, item.id],
    );
    const file = audio && item.audioAvailable===false ? undefined : await store(
      audio
        ? await readAudio(row.audio_path)
        : await readDocumentFile(row.storage_path),
      row.mime_type,
    );
    const turns = [];
    if (audio && item.audioAvailable!==false) {
      const answers = await db.all(
        "SELECT position,audio_path,mime_type FROM interview_originals WHERE conversation_id=? ORDER BY position",
        [item.id],
      );
      if (answers.length !== (item.originalCount ?? 0))
        throw Error("Faltan respuestas");
      for (const a of answers)
        turns.push({
          position: a.position,
          file: await store(await readAudio(a.audio_path), a.mime_type),
        });
    }
    // Only data from this piece. Drop links to other sources, private drafts and identity suggestions.
    items.push({
      id: item.id,
      title: item.title,
      createdAt: item.createdAt,
      file,
      turns,
      tags: item.media?.tags,
      summary: item.summary,
      segments: audio
        ? item.segments.map(
            ({ id, start, end, text, originalText, speaker }) => ({
              id,
              start,
              end,
              text,
              originalText,
              speaker,
            }),
          )
        : undefined,
      text: audio ? undefined : item.text,
      originalText: audio ? undefined : item.originalText,
      claims: item.claims.map((c) => ({
        id: c.id,
        statement: c.statement,
        originalStatement: c.originalStatement,
        quote: c.quote,
        originalQuote: c.originalQuote,
        certainty: c.certainty,
        segment: "segmentId" in c ? c.segmentId : undefined,
        passages: "passages" in c ? c.passages : undefined,
      })),
      events: item.events.map((e) => ({
        description: e.description,
        year: e.year,
        place: e.place,
        certainty: e.certainty,
        claims: e.claimIds,
      })),
    });
  }
  const manifest = JSON.stringify(
    {
      format: "origins-legacy-1",
      name,
      created: new Date().toISOString(),
      items,
      files,
    },
    null,
    2,
  );
  await writeFile(join(directory, "inventario.json"), manifest, {
    mode: 0o600,
  });
  return digest(manifest);
}
export function legacyRoutes(app: Express, db: Sql) {
  app.use("/legacy", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.get("/legacy/:id", async (req, res) => {
    const person = z.uuid().parse(req.params.id),
      { familyId, userId } = res.locals;
    const data = await library(db, familyId, userId);
    if (!data.people.some((p) => p.id === person)) return res.sendStatus(404);
    const pieces = profilePieces(data, person);
    const team = await members(db, familyId);
    const lists = await db.all(
      "SELECT * FROM legacy_collections WHERE person_id=? AND (manager=? OR delegate=?)",
      [person, userId, userId],
    );
    const own = lists.find((l) => l.manager === userId);
    res.json({
      members: team.filter((u) => u.id !== userId),
      revision: own?.revision ?? 0,
      delegate: own?.delegate ?? null,
      selected: authorized(pieces, JSON.parse(own?.pieces ?? "[]")).map(
        (i) => i.id,
      ),
      collections: lists.flatMap((l) => {
        const owner = team.find((u) => u.id === l.manager);
        if (!owner && l.manager !== userId) return [];
        const saved = JSON.parse(l.pieces) as Selection[];
        const active = authorized(pieces, saved);
        return saved.length
          ? [
              {
                manager: l.manager,
                name: owner?.username ?? "Mi selección",
                revision: l.revision,
                titles: active.map((i) => i.title),
                stale: active.length !== saved.length,
                restored: l.restored_at,
              },
            ]
          : [];
      }),
    });
  });
  app.post("/legacy/:id", async (req, res) => {
    const person = z.uuid().parse(req.params.id),
      { familyId, userId } = res.locals;
    const input = edit.parse(req.body);
    const data = await library(db, familyId, userId);
    if (!data.people.some((p) => p.id === person)) return res.sendStatus(404);
    if (
      input.delegate &&
      (input.delegate === userId ||
        !(await members(db, familyId)).some((u) => u.id === input.delegate))
    )
      return res.sendStatus(404);
    const selected = profilePieces(data, person)
      .filter((i) => i.media?.canEdit && input.pieces.includes(i.id))
      .map((i) => ({ id: i.id, revision: i.media!.revision }));
    if (selected.length !== input.pieces.length) return res.sendStatus(403);
    const changed = await db.all(
      `INSERT INTO legacy_collections(person_id,manager,delegate,revision,pieces)
 SELECT ?,?,?,?,? WHERE ?=0 OR EXISTS (SELECT 1 FROM legacy_collections WHERE person_id=? AND manager=? AND revision=?)
 ON CONFLICT(person_id,manager) DO UPDATE SET delegate=excluded.delegate,pieces=excluded.pieces,revision=excluded.revision,proof=NULL,restored_at=NULL WHERE legacy_collections.revision=? RETURNING revision`,
      [
        person,
        userId,
        selected.length ? input.delegate : null,
        input.revision + 1,
        JSON.stringify(selected),
        input.revision,
        person,
        userId,
        input.revision,
        input.revision,
      ],
    );
    if (!changed.length)
      return res
        .status(409)
        .json({ error: "Actualiza el legado antes de guardar." });
    res.json({ ok: true });
  });
  const access = async (
    family: string,
    user: string,
    person: string,
    manager: string,
  ) => {
    const [list] = await db.all(
      `SELECT l.*,p.name FROM legacy_collections l JOIN people p ON p.id=l.person_id WHERE p.family_id=? AND l.person_id=? AND l.manager=? AND (l.manager=? OR l.delegate=?)`,
      [family, person, manager, user, user],
    );
    if (
      !list ||
      (manager !== user &&
        !(await members(db, family)).some((u) => u.id === manager))
    )
      return;
    const data = await library(db, family, user);
    const saved = JSON.parse(list.pieces) as Selection[];
    const pieces = authorized(profilePieces(data, person), saved);
    if (!pieces.length || pieces.length !== saved.length) return;
    return { list, pieces };
  };
  app.get(
    "/legacy/:id/:manager/:revision/archive",
    rateLimit({ windowMs: 60000, limit: 4 }),
    async (req, res) => {
      const { familyId, userId } = res.locals,
        person = z.uuid().parse(req.params.id),
        manager = z.uuid().parse(req.params.manager),
        revision = z.coerce.number().int().parse(req.params.revision);
      const check = () => access(familyId, userId, person, manager);
      const source = await check();
      if (!source || source.list.revision !== revision)
        return res.sendStatus(404);
      const root = await mkdtemp(join(tmpdir(), "origins-legacy-"));
      try {
        const folder = await mkdtemp(join(root, "files-"));
        const proof = await pack(
          db,
          familyId,
          source.list.name,
          source.pieces,
          folder,
        );
        const archive = join(root, "legado.tar");
        await promisify(execFile)("tar", ["-cf", archive, "-C", folder, "."], {
          env: { ...process.env, COPYFILE_DISABLE: "1" },
          timeout: 600000,
        });
        if ((await check())?.list.revision !== revision)
          return res.sendStatus(409);
        const written = await db.all(
          "UPDATE legacy_collections SET proof=? WHERE person_id=? AND manager=? AND revision=? RETURNING revision",
          [proof, person, manager, revision],
        );
        if (!written.length) return res.sendStatus(409);
        await new Promise<void>((resolve, reject) =>
          res.download(archive, "origins-legado.tar", (err) =>
            err ? reject(err) : resolve(),
          ),
        );
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );
  app.post("/legacy/:id/:manager/restored", async (req, res) => {
    const { familyId, userId } = res.locals,
      person = z.uuid().parse(req.params.id),
      manager = z.uuid().parse(req.params.manager);
    const proof = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(req.body.proof);
    const source = await access(familyId, userId, person, manager);
    if (!source) return res.sendStatus(404);
    const result = await db.all(
      "UPDATE legacy_collections SET restored_at=? WHERE person_id=? AND manager=? AND proof=? AND revision=? RETURNING revision",
      [new Date().toISOString(), person, manager, proof, source.list.revision],
    );
    if (!result.length)
      return res
        .status(409)
        .json({ error: "El código no corresponde a la última exportación." });
    res.json({ ok: true });
  });
}

import { execFile, execFileSync } from "node:child_process";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Express } from "express";
import multer from "multer";
import { rateLimit } from "express-rate-limit";
import type { Segment } from "@raices/shared";
import { dataDir, type Sql } from "./db.ts";
import { library, lockFamily, visibleTreePeople } from "./store.ts";

const model = "campplus-voxceleb-16k-v1";
const path = "/profile/voice";
const directory = () => process.env.VOICE_MODEL_DIR || join(dataDir, "voice");
function configuration() {
  const key = process.env.VOICE_PROFILE_KEY;
  if (
    !key ||
    !/^[a-f0-9]{64}$/i.test(key) ||
    !["camp", "vad"].every((name) =>
      existsSync(join(directory(), name + ".onnx")),
    )
  )
    return;
  return Buffer.from(key, "hex");
}

export async function verifyVoiceSetup(db: Sql) {
  if (!process.env.VOICE_PROFILE_KEY) return;
  if (!configuration())
    throw Error("Falta la clave válida o los modelos de voz.");
  await db.all(
    "SELECT person_id, encrypted, consent_at, version FROM voice_profiles LIMIT 0",
  );
  // Exercise the same native libraries and decoder as real recordings without using personal data.
  const pcm = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=16000:cl=mono",
      "-t",
      "15",
      "-f",
      "wav",
      "pipe:1",
    ],
    { timeout: 10000 },
  );
  const [silence] = await embeddings(pcm, [null]);
  if (silence !== null)
    throw Error("El detector de voz no ha rechazado el silencio.");
}

export function voiceConfigured() {
  return Boolean(configuration());
}

type Range = [number, number];
export async function embeddings(audio: Buffer, groups: (Range[] | null)[]) {
  const dir = await mkdtemp(join(tmpdir(), "origins-voice-"));
  try {
    const input = join(dir, "input");
    await writeFile(input, audio, { mode: 0o600 });
    return await new Promise<(number[] | null)[]>((resolve, reject) => {
      const child = execFile(
        process.execPath,
        [
          fileURLToPath(new URL("./voice-engine.cjs", import.meta.url)),
          directory(),
          input,
        ],
        { timeout: 90000, env: { PATH: process.env.PATH } },
        (err, out) => {
          if (err) return reject(new Error("Motor de voz no disponible"));
          try {
            resolve(JSON.parse(out));
          } catch {
            reject(new Error("Respuesta de voz incorrecta"));
          }
        },
      );
      child.stdin?.on("error", reject).end(JSON.stringify(groups));
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function seal(key: Buffer, context: string, embedding: number[]) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([
    cipher.update(JSON.stringify(embedding)),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function open(key: Buffer, context: string, value: string): number[] {
  const bytes = Buffer.from(value, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([
      decipher.update(bytes.subarray(28)),
      decipher.final(),
    ]).toString(),
  );
}
function context(
  family: string,
  user: string,
  person: string,
  version: string,
) {
  return JSON.stringify([model, family, user, person, version, "owner"]);
}

export function voiceRoutes(app: Express, db: Sql) {
  app.use(path, (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    if (!res.locals.account) return res.sendStatus(403);
    next();
  });
  const scope = "family_id=? AND user_id=? AND role='owner'";
  app.get(path, async (_req, res) => {
    const [row] = await db.all(
      "SELECT person_id,model FROM voice_profiles WHERE " + scope,
      [res.locals.familyId, res.locals.userId],
    );
    res.json({
      available: voiceConfigured(),
      personId: row?.person_id ?? null,
      compatible: !row || row.model === model,
    });
  });
  app.delete(path, async (_req, res) => {
    await db.all("DELETE FROM voice_profiles WHERE " + scope, [
      res.locals.familyId,
      res.locals.userId,
    ]);
    res.json({ ok: true });
  });
  const upload = multer({
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 2, fieldSize: 100 },
  });
  app.post(
    path,
    rateLimit({
      windowMs: 60000,
      limit: 4,
      keyGenerator: (_req, res) => res.locals.userId,
    }),
    upload.single("audio"),
    async (req, res) => {
      const key = configuration();
      if (!key)
        return res
          .status(503)
          .json({ error: "El reconocimiento de voz no está configurado." });
      const { familyId: family, userId: user } = res.locals;
      const person = req.body?.personId;
      if (!req.file || req.body.consent !== "owner" || !person)
        return res
          .status(400)
          .json({ error: "Confirma tu ficha y graba solo tu voz." });
      if ((await library(db, family, user)).referencePersonId !== person)
        return res.sendStatus(403);
      let vector;
      try {
        [vector] = await embeddings(req.file.buffer, [null]);
      } catch {
        return res.status(503).json({
          error: "No se pudo procesar la muestra de voz. Vuelve a intentarlo.",
        });
      }
      if (!vector)
        return res.status(422).json({
          error:
            "No se obtuvo una muestra clara. Habla a solas entre 15 y 30 segundos.",
        });
      const version = randomUUID();
      const encrypted = seal(
        key,
        context(family, user, person, version),
        vector,
      );
      const saved = await db.transaction(async (tx) => {
        await lockFamily(tx, family);
        if (!(await visibleTreePeople(tx, family)).some((p) => p.id === person))
          return false;
        await tx.all("DELETE FROM voice_profiles WHERE " + scope, [
          family,
          user,
        ]);
        await tx.all(
          "INSERT INTO voice_profiles(family_id,user_id,person_id,role,model,encrypted,version,consent_at) VALUES(?,?,?,'owner',?,?,?,?)",
          [
            family,
            user,
            person,
            model,
            encrypted,
            version,
            new Date().toISOString(),
          ],
        );
        return true;
      });
      if (!saved) return res.sendStatus(409);
      res.json({ available: true, personId: person, compatible: true });
    },
  );
}

export function bestSpeaker(
  profile: number[],
  candidates: Map<string, number[]>,
) {
  const scores = Array.from(candidates, ([label, vector]) => ({
    label,
    score: vector.reduce((sum, v, i) => sum + v * profile[i], 0),
  })).sort((a, b) => b.score - a.score);
  const best = scores[0];
  if (
    best &&
    best.score >= 0.6 &&
    best.score - (scores[1]?.score ?? -1) >= 0.12
  )
    return best.label;
}
export async function recognizeOwner(
  db: Sql,
  family: string,
  user: string,
  segments: Segment[],
  audio: () => Promise<Buffer>,
) {
  const key = configuration();
  if (!key || !user) return;
  const [row] = await db.all(
    "SELECT * FROM voice_profiles WHERE family_id=? AND user_id=? AND role='owner' AND model=?",
    [family, user, model],
  );
  if (!row) return;
  const person = (await visibleTreePeople(db, family)).find(
    (p) => p.id === row.person_id,
  );
  if (!person) return;
  const profile = open(
    key,
    context(family, user, person.id, row.version),
    row.encrypted,
  );
  const groups = new Map<string, Range[]>();
  for (const { speaker, start, end } of segments) {
    if (!speaker || end - start < 0.7) continue;
    const ranges = groups.get(speaker) ?? [];
    if (ranges.length < 24) ranges.push([start + 0.1, end - 0.1]);
    groups.set(speaker, ranges);
  }
  const entries = [...groups].filter(
    ([, ranges]) => ranges.reduce((s, [a, b]) => s + b - a, 0) >= 3,
  );
  if (!entries.length || entries.length > 12) return;
  const vectors = await embeddings(
    await audio(),
    entries.map(([, ranges]) => ranges),
  );
  const candidates = new Map<string, number[]>();
  vectors.forEach((v, i) => {
    if (v) candidates.set(entries[i][0], v);
  });
  const label = bestSpeaker(profile, candidates);
  if (label)
    return {
      label,
      personId: person.id,
      name: person.name,
      version: String(row.version),
      user,
    };
}

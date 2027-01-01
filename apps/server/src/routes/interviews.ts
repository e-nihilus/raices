import type { Express, RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { transcribe } from "../ai.ts";
import { saveAudio } from "../audio.ts";
import { addParticipants, participants } from "../conversation-review.ts";
import type { Sql } from "../db.ts";
import {
  keepOriginals,
  removeOriginals,
  turnCache,
  uploadOriginals,
} from "../interview-originals.ts";
import {
  combineInterviewAudio,
  interviewConfigured,
  nextInterviewQuestion,
  speakInterviewQuestion,
} from "../interview.ts";
import { connectInterview, liveConfigured } from "../live-interview.ts";
import { registerPiece } from "../media.ts";
import { liveQuota, quotaError } from "../quota.ts";
import { json } from "../store.ts";
import { safeEquals, type Signature } from "./signed-media.ts";

const uuid = z.uuid();

const interviewTurnUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 1, fields: 3 },
});
const interviewFinishUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 20, fields: 4 },
});
const preparedQuestion = z.string().trim().min(8).max(240);
const interviewHistory = z
  .array(
    z.object({
      question: z.string().max(240),
      answer: z.string().max(2000),
    }),
  )
  .max(20);

// Register the signed playback URL before authentication. Its cache is local to this app.
export function interviewSpeechRoute(app: Express, signature: Signature) {
  const spokenQuestions = new Map<string, { audio: Buffer; expires: number }>();
  app.get("/interview/speech/:id", (req, res) => {
    const id = req.params.id as string;
    const expires = String(req.query.expires || "");
    const sig = String(req.query.sig || "");
    const entry = spokenQuestions.get(id);
    if (
      !entry ||
      !/^\d+$/.test(expires) ||
      entry.expires !== Number(expires) ||
      Date.now() >= entry.expires ||
      !safeEquals(sig, signature(`interview:${id}`, expires))
    )
      return res.sendStatus(403);
    res.setHeader("Cache-Control", "private, no-store");
    res.type("audio/mpeg").send(entry.audio);
  });
  const renderQuestion = async (question: string, tree = false) => {
    const audio = await speakInterviewQuestion(question, tree);
    for (const [key, value] of spokenQuestions)
      if (value.expires < Date.now()) spokenQuestions.delete(key);
    while (spokenQuestions.size >= 100)
      spokenQuestions.delete(spokenQuestions.keys().next().value!);
    const id = randomUUID();
    const expires = Date.now() + 10 * 60_000;
    spokenQuestions.set(id, { audio, expires });
    return {
      question,
      speechUrl: `/interview/speech/${id}?expires=${expires}&sig=${signature(`interview:${id}`, String(expires))}`,
    };
  };
  return renderQuestion;
}

export function interviewRoutes(
  app: Express,
  db: Sql,
  signature: Signature,
  renderQuestion: ReturnType<typeof interviewSpeechRoute>,
  resumeQuota: RequestHandler,
) {
  app.post(
    "/interview/live",
    rateLimit({ windowMs: 60_000, limit: 6 }),
    async (req, res) => {
      if (!liveConfigured())
        return res.status(503).json({
          error: "Falta configurar OpenAI para la entrevista en directo.",
        });
      const { sdp, questions } = z
        .object({
          questions: z.array(preparedQuestion).max(10).optional(),
          sdp: z
            .string()
            .max(65536)
            .startsWith("v=0")
            .regex(/^m=audio /m)
            .refine((value) => !/^m=video /m.test(value)),
        })
        .strict()
        .parse(req.body);
      try {
        res.set("Cache-Control", "no-store").json({
          sdp: await liveQuota("interview-session", () =>
            connectInterview(sdp, questions),
          ),
        });
      } catch (error) {
        if (quotaError(error)) throw error;
        console.warn(
          "Entrevista en directo",
          error instanceof Error && /^Realtime HTTP [0-9]+$/.test(error.message)
            ? error.message
            : "Error de conexión",
        );
        res.status(502).json({
          error:
            "OpenAI no pudo iniciar la conversación. Reintenta o usa la entrevista por turnos.",
        });
      }
    },
  );
  const turnResults = turnCache();
  const voiceLimits = rateLimit({ windowMs: 60_000, limit: 30 });
  app.post(
    "/archive/voice/question",
    voiceLimits,
    multer({
      limits: { fields: 3, files: 0, fieldSize: 2 * 1024 * 1024 },
    }).none(),
    resumeQuota,
    async (req, res) => {
      const { audio, mime, context } = z
        .object({
          audio: z.string().min(8).base64(),
          mime: z.enum(["audio/webm", "audio/mp4", "audio/wav"]),
          context: z.literal("session").optional(),
        })
        .parse(req.body);
      if (!process.env.ELEVENLABS_API_KEY)
        return res
          .status(503)
          .json({ error: "La transcripción de voz no está configurada." });
      const segments = await transcribe(
        Buffer.from(audio, "base64"),
        mime,
        "turn",
      );
      res.set("Cache-Control", "no-store").json(
        context
          ? {
              segments: segments.map(({ text, start, end }) => ({
                text,
                start,
                end,
              })),
            }
          : {
              text: segments
                .map((s) => s.text)
                .join(" ")
                .trim()
                .slice(0, 300),
            },
      );
    },
  );
  app.post("/archive/voice/read", voiceLimits, async (req, res) => {
    const { text } = z
      .object({ text: z.string().trim().min(1).max(500) })
      .strict()
      .parse(req.body);
    if (!process.env.ELEVENLABS_API_KEY)
      return res
        .status(503)
        .json({ error: "La lectura de voz no está configurada." });
    const { speechUrl } = await renderQuestion(text);
    res.set("Cache-Control", "no-store").json({ speechUrl });
  });
  const spokenQuestion = async (history: z.infer<typeof interviewHistory>) => {
    if (!interviewConfigured())
      throw new Error("La entrevista con voz no está configurada");
    return renderQuestion(await nextInterviewQuestion(history));
  };
  app.post(
    "/family/voice/speech",
    rateLimit({ windowMs: 60_000, limit: 10 }),
    async (req, res) => {
      const { question, expires, sig } = z
        .object({
          question: z.string().min(1).max(300),
          expires: z.string().regex(/^\d+$/),
          sig: z.string(),
        })
        .parse(req.body);
      if (
        Number(expires) <= Date.now() ||
        !safeEquals(
          sig,
          signature(`tree:${res.locals.userId}:${question}`, expires),
        )
      )
        return res.status(403).json({
          error:
            "La lectura ha caducado. Puedes responder a la pregunta escrita.",
        });
      res.json(await renderQuestion(question, true));
    },
  );
  app.post(
    "/interview/question",
    rateLimit({ windowMs: 60_000, limit: 20 }),
    async (req, res) => {
      if (!interviewConfigured())
        return res
          .status(503)
          .json({ error: "Configura OpenAI y ElevenLabs en el servidor" });
      const { history, prepared } = z
        .object({
          history: interviewHistory,
          prepared: preparedQuestion.optional(),
        })
        .parse(req.body);
      res.json(
        await (prepared ? renderQuestion(prepared) : spokenQuestion(history)),
      );
    },
  );
  app.post(
    "/interview/turn",
    rateLimit({ windowMs: 60_000, limit: 20 }),
    interviewTurnUpload.single("audio"),
    resumeQuota,
    async (req, res) => {
      if (!interviewConfigured())
        return res
          .status(503)
          .json({ error: "La entrevista con voz no está configurada" });
      if (!req.file)
        return res.status(400).json({ error: "Falta la respuesta grabada" });
      const mime = req.file.mimetype.split(";")[0];
      if (!["audio/webm", "audio/mp4", "audio/m4a"].includes(mime))
        return res
          .status(400)
          .json({ error: "Formato de audio no compatible" });
      const history = interviewHistory.parse(
        JSON.parse(req.body.history || "[]"),
      );
      const question = preparedQuestion.parse(req.body.question);
      const prepared = preparedQuestion.optional().parse(req.body.prepared);
      const segments =
        turnResults.get(res.locals.familyId, req.file.buffer) ??
        (await transcribe(req.file.buffer, mime, "turn"));
      turnResults.put(res.locals.familyId, req.file.buffer, segments);
      const answer = segments
        .map((segment) => segment.text)
        .join(" ")
        .slice(0, 2000);
      const next = prepared
        ? await renderQuestion(prepared)
        : await spokenQuestion([...history, { question, answer }].slice(-20));
      res.json({ answer, ...next });
    },
  );
  app.post(
    "/interview/finish",
    rateLimit({ windowMs: 60_000, limit: 10 }),
    interviewFinishUpload.array("audio", 20),
    async (req, res) => {
      const files = req.files as Express.Multer.File[] | undefined;
      if (!files?.length)
        return res
          .status(400)
          .json({ error: "Faltan las respuestas grabadas" });
      if (
        files.some(
          (file) =>
            !["audio/webm", "audio/mp4", "audio/m4a"].includes(
              file.mimetype.split(";")[0],
            ),
        )
      )
        return res
          .status(400)
          .json({ error: "Formato de audio no compatible" });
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
      const duration = z.coerce
        .number()
        .min(0)
        .max(14400)
        .parse(req.body.duration);
      const bookmarks = z
        .array(z.number().nonnegative())
        .max(100)
        .parse(JSON.parse(req.body.bookmarks || "[]"));
      const audio = await combineInterviewAudio(
        files.map((file) => ({
          buffer: file.buffer,
          mime: file.mimetype.split(";")[0],
        })),
      );
      const path = `${family}/${randomUUID()}`;
      await saveAudio(path, audio, "audio/mpeg");
      const saved = [path];
      try {
        const originals = await uploadOriginals(
          family,
          files,
          turnResults,
          saved,
        );
        await db.transaction(async (tx) => {
          await tx.all(
            "INSERT INTO conversations(id,family_id,title,created_at,duration,status,audio_path,mime_type,bookmarks) VALUES(?,?,?,?,?,?,?,?,?)",
            [
              id,
              family,
              "Una entrevista familiar",
              new Date().toISOString(),
              duration,
              "queued",
              path,
              "audio/mpeg",
              json(bookmarks),
            ],
          );
          await keepOriginals(tx, id, originals);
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
        await removeOriginals(saved);
        throw error;
      }
      for (const file of files) turnResults.forget(family, file.buffer);
      res.status(201).json({ id, status: "queued" });
    },
  );
}

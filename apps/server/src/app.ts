import {
  requiresAiConsent,
  statusRequest,
  syncRequest,
  voiceHistory,
} from "@raices/shared";
import cors from "cors";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { accountSettings } from "./account-settings.ts";
import { aiConfigured } from "./ai.ts";
import { cloud } from "./audio.ts";
import {
  createSession,
  publicUser,
  revokeSession,
  revokeWithProof,
  sessionUser,
  usernameKey,
  verifyPassword,
} from "./auth.ts";
import { hasAiConsent } from "./consent.ts";
import { type Sql } from "./db.ts";
import { identityRoutes, linkRoutes } from "./identity.ts";
import { interviewConfigured } from "./interview.ts";
import { legacyRoutes } from "./legacy.ts";
import { createLibrarySync } from "./library-sync.ts";
import { liveConfigured } from "./live-interview.ts";
import { mediaRoutes } from "./media.ts";
import {
  processingStatuses,
  withProcessingRevisions,
} from "./processing-status.ts";
import { liveQuota, quotaError, requestId, withQuota } from "./quota.ts";
import { audioRoute, conversationRoutes } from "./routes/conversations.ts";
import { documentFileRoute, documentRoutes } from "./routes/documents.ts";
import { exportRoutes } from "./routes/exports.ts";
import { interviewRoutes, interviewSpeechRoute } from "./routes/interviews.ts";
import {
  peopleRoutes,
  personResolutionRoutes,
  personSourceRoutes,
} from "./routes/people.ts";
import { relationshipRoutes } from "./routes/relationships.ts";
import { reviewRoutes } from "./routes/reviews.ts";
import { createSignature } from "./routes/signed-media.ts";
import { securityRoutes } from "./security.ts";
import { sharedTree } from "./shared-tree.ts";
import { storageRoutes } from "./storage.ts";
import {
  ensureFamily,
  FamilyConflict,
  library,
  recordedRelations,
  visibleTreePeople,
} from "./store.ts";
import { rebuildRoutes } from "./tree-rebuild.ts";
import { voiceConfigured, voiceRoutes } from "./voice-profiles.ts";
import {
  applyVoiceTree,
  liveVoiceToken,
  proposeVoiceTree,
  undoVoiceTree,
} from "./voice-tree.ts";
const uuid = z.uuid();
const credentials = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[\p{L}\p{N}_.-]+$/u),
  password: z.string().min(8).max(200),
});

export function createApp(db: Sql) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  const origins = (
    process.env.ALLOWED_ORIGINS || "http://localhost:8081"
  ).split(",");
  app.use(cors({ origin: origins }));
  // Account responses can contain media capabilities, session data or private records.
  app.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.use(express.json({ limit: "100kb" }));
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 120,
      skip: (req) =>
        req.method === "GET" && req.path.startsWith("/export/file/"),
    }),
  );
  app.use(
    "/export/file",
    rateLimit({ windowMs: 60_000, limit: 120, skipSuccessfulRequests: true }),
  );
  // Signed media must be playable without an Authorization header.
  const signature = createSignature();
  const renderQuestion = interviewSpeechRoute(app, signature);
  app.get("/health", (_req, res) =>
    res.json({
      ok: true,
      release:
        process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 12) ||
        "sources-speakers-v1",
      aiConfigured: aiConfigured(),
      voiceConfigured: voiceConfigured(),
      interviewConfigured: interviewConfigured(),
      liveInterviewConfigured: liveConfigured(),
      storage: cloud ? "supabase" : "local",
    }),
  );
  audioRoute(app, db, signature);
  documentFileRoute(app, db, signature);
  const authLimit = rateLimit({ windowMs: 60_000, limit: 10 });
  identityRoutes(app, db);
  app.post(
    "/auth/revoke",
    rateLimit({ windowMs: 60000, limit: 30 }),
    async (req, res) => {
      res.set("Cache-Control", "no-store");
      const { proof } = z
        .object({ proof: z.string().regex(/^[a-f0-9]{64}$/) })
        .strict()
        .parse(req.body);
      await revokeWithProof(db, proof);
      res.json({ ok: true });
    },
  );
  app.post(
    "/auth/deletion-status",
    rateLimit({ windowMs: 60000, limit: 30 }),
    async (req, res) => {
      res.set("Cache-Control", "no-store");
      const { receipt } = z
        .object({ receipt: z.string().uuid() })
        .parse(req.body);
      const [deleted] = await db.all(
        "SELECT 1 FROM deletion_receipts WHERE receipt=? AND user_id IS NULL",
        [receipt],
      );
      res.json({ deleted: Boolean(deleted) });
    },
  );
  app.get("/auth/username-available", authLimit, async (req, res) => {
    const result = credentials.shape.username.safeParse(req.query.username);
    if (!result.success)
      return res.status(400).json({
        error:
          "El nombre debe tener entre 3 y 40 caracteres y usar letras, números, puntos, guiones o guion bajo",
      });
    const [existing] = await db.all(
      "SELECT id FROM app_users WHERE username_key=?",
      [usernameKey(result.data)],
    );
    res.json({ available: !existing });
  });
  app.post("/auth/login", authLimit, async (req, res) => {
    const result = credentials
      .extend({ username: z.string().trim().min(3).max(254) })
      .safeParse(req.body);
    if (!result.success)
      return res
        .status(400)
        .json({ error: "Correo, usuario o contraseña incorrectos" });
    const [user] = await db.all(
      result.data.username.includes("@")
        ? "SELECT u.* FROM app_users u JOIN account_identities i ON i.user_id=u.id WHERE i.email=?"
        : "SELECT * FROM app_users WHERE username_key=?",
      [usernameKey(result.data.username)],
    );
    if (
      !user ||
      !(await verifyPassword(result.data.password, user.password_hash))
    )
      return res
        .status(401)
        .json({ error: "Correo, usuario o contraseña incorrectos" });
    const token = await createSession(
      db,
      user.id,
      req.get("user-agent"),
      user.password_hash,
    );
    res.json({ user: publicUser(user), token });
  });
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    const token = req.headers.authorization?.replace(/^Bearer /, "") || "";
    const account = await sessionUser(db, token, req.get("user-agent"));
    if (account) {
      res.locals.userId = account.id;
      res.locals.account = account;
    } else if (cloud && token.split(".").length === 3) {
      const { data, error } = await cloud.auth.getUser(token);
      if (!error && data.user) res.locals.userId = data.user.id;
    }
    if (!res.locals.userId)
      return res
        .status(401)
        .json({ error: "Inicia sesión para acceder a tus recuerdos" });
    res.locals.familyId = await ensureFamily(
      db,
      res.locals.userId,
      res.locals.account ? "app" : "legacy",
    );
    withQuota(
      db,
      res.locals.userId,
      requestId(req.get("idempotency-key")),
      next,
    );
  });
  // Multipart middleware may finish on the request stream's async context.
  const resumeQuota = (req: Request, res: Response, next: NextFunction) =>
    withQuota(
      db,
      res.locals.userId,
      requestId(req.get("idempotency-key")),
      next,
    );
  app.use(async (req, res, next) => {
    if (
      !requiresAiConsent(req.method, req.path) ||
      (await hasAiConsent(db, res.locals.userId))
    )
      return next();
    res.status(403).json({
      code: "AI_CONSENT",
      error:
        "Autoriza el uso de IA en Ajustes → Privacidad y permisos antes de continuar.",
    });
  });
  mediaRoutes(app, db);
  legacyRoutes(app, db);
  app.get("/auth/me", (_req, res) => {
    if (!res.locals.account) return res.sendStatus(401);
    res.json({ user: res.locals.account });
  });
  app.post("/auth/logout", async (req, res) => {
    await revokeSession(
      db,
      req.headers.authorization?.replace(/^Bearer /, "") || "",
    );
    res.json({ ok: true });
  });
  securityRoutes(app, db);
  linkRoutes(app, db);
  accountSettings(app, db);
  voiceRoutes(app, db);
  storageRoutes(app, db);
  // Profiles and invitations use app accounts only; no library is shared by a request.
  app.get("/profile", async (_req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const [p] = await db.all("SELECT * FROM account_profiles WHERE user_id=?", [
      res.locals.userId,
    ]);
    res.json({
      profile: p
        ? {
            firstName: p.first_name,
            surname1: p.surname1,
            surname2: p.surname2,
            discoverable: Boolean(p.discoverable),
          }
        : null,
    });
  });
  app.put("/profile", async (req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const name = z.string().trim().min(1).max(80);
    const p = z
      .object({
        firstName: name,
        surname1: name,
        surname2: z.string().trim().max(80).default(""),
        discoverable: z.boolean().optional(),
      })
      .parse(req.body);
    const [saved] = await db.all(
      "INSERT INTO account_profiles(user_id,first_name,surname1,surname2,discoverable) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET first_name=excluded.first_name,surname1=excluded.surname1,surname2=excluded.surname2" +
        (p.discoverable === undefined
          ? ""
          : ",discoverable=excluded.discoverable") +
        " RETURNING discoverable",
      [
        res.locals.userId,
        p.firstName,
        p.surname1,
        p.surname2,
        p.discoverable ? 1 : 0,
      ],
    );
    res.json({ profile: { ...p, discoverable: Boolean(saved.discoverable) } });
  });
  app.get(
    "/account-search",
    rateLimit({ windowMs: 60_000, limit: 20 }),
    async (req, res) => {
      if (!res.locals.account) return res.sendStatus(403);
      const [own] = await db.all(
        "SELECT user_id FROM account_profiles WHERE user_id=?",
        [res.locals.userId],
      );
      if (!own)
        return res
          .status(403)
          .json({ error: "Completa tu perfil antes de buscar familiares" });
      const query = z
        .string()
        .trim()
        .min(3)
        .max(120)
        .parse(req.query.q)
        .toLocaleLowerCase("es");
      // Match complete names or exact usernames. A name is never an identity match.
      const rows = await db.all(
        "SELECT u.id,u.username,p.first_name,p.surname1,p.surname2 FROM app_users u JOIN account_profiles p ON p.user_id=u.id WHERE p.discoverable=1 AND u.id<>?",
        [res.locals.userId],
      );
      const matches = rows
        .filter(
          (r) =>
            r.username.toLocaleLowerCase("es") === query ||
            `${r.first_name} ${r.surname1} ${r.surname2}`
              .trim()
              .toLocaleLowerCase("es") === query,
        )
        .slice(0, 20)
        .map((r) => ({
          id: r.id,
          username: r.username,
          name: `${r.first_name} ${r.surname1} ${r.surname2}`.trim(),
        }));
      res.json({ matches });
    },
  );
  app.get("/family-links", async (_req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const rows = await db.all(
      "SELECT r.*,s.username AS sender_username,t.username AS recipient_username,p.name AS person_name FROM family_link_requests r JOIN app_users s ON s.id=r.sender_id JOIN app_users t ON t.id=r.recipient_id JOIN people p ON p.id=r.person_id WHERE r.sender_id=? OR r.recipient_id=? ORDER BY r.created_at DESC",
      [res.locals.userId, res.locals.userId],
    );
    res.json({
      requests: rows.map((r) => ({
        id: r.id,
        senderId: r.sender_id,
        senderUsername: r.sender_username,
        recipientUsername: r.recipient_username,
        personName: r.person_name,
        relationship: r.relationship,
        status: r.status,
        incoming: r.recipient_id === res.locals.userId,
      })),
    });
  });
  app.post("/family-links", async (req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const input = z
      .object({
        recipientId: uuid,
        personId: uuid,
        relationship: z.string().trim().min(1).max(80),
      })
      .parse(req.body);
    if (input.recipientId === res.locals.userId) return res.sendStatus(400);
    const [profile] = await db.all(
      "SELECT user_id FROM account_profiles WHERE user_id=?",
      [res.locals.userId],
    );
    const [target] = await db.all(
      "SELECT user_id FROM account_profiles WHERE user_id=? AND discoverable=1",
      [input.recipientId],
    );
    const [person] = await db.all(
      "SELECT id FROM people WHERE id=? AND family_id=?",
      [input.personId, res.locals.familyId],
    );
    if (!profile || !target || !person)
      return res
        .status(404)
        .json({ error: "No se encuentra el perfil o la persona seleccionada" });
    const [existing] = await db.all(
      "SELECT id FROM family_link_requests WHERE ((sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?)) AND status IN ('pending','accepted')",
      [
        res.locals.userId,
        input.recipientId,
        input.recipientId,
        res.locals.userId,
      ],
    );
    if (existing)
      return res.status(409).json({
        error: "Ya existe una solicitud o vinculación con esa cuenta",
      });
    await db.all(
      "INSERT INTO family_link_requests(id,sender_id,recipient_id,person_id,relationship,status,created_at) VALUES(?,?,?,?,?,'pending',?)",
      [
        randomUUID(),
        res.locals.userId,
        input.recipientId,
        input.personId,
        input.relationship,
        new Date().toISOString(),
      ],
    );
    res.status(201).json({ ok: true });
  });
  app.post("/family-links/:id/respond", async (req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const { decision } = z
      .object({ decision: z.enum(["accepted", "rejected"]) })
      .parse(req.body);
    const changed = await db.all(
      "UPDATE family_link_requests SET status=? WHERE id=? AND recipient_id=? AND status='pending' RETURNING id",
      [decision, uuid.parse(req.params.id), res.locals.userId],
    );
    if (!changed.length) return res.sendStatus(404);
    res.json({ ok: true });
  });
  app.get("/shared-tree", async (_req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    res.json(await sharedTree(db, res.locals.userId));
  });
  app.get("/shared-tree/mine", async (_req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const rows = await db.all(
      "SELECT person_id FROM shared_tree_people WHERE user_id=?",
      [res.locals.userId],
    );
    res.json({ personIds: rows.map((row) => row.person_id) });
  });
  app.put("/shared-tree/people/:id", async (req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const personId = uuid.parse(req.params.id);
    const { shared } = z.object({ shared: z.boolean() }).parse(req.body);
    const [person] = await db.all(
      "SELECT id FROM people WHERE id=? AND family_id=?",
      [personId, res.locals.familyId],
    );
    if (
      !person ||
      !(await library(db, res.locals.familyId)).people.some(
        (item) => item.id === personId,
      )
    )
      return res.sendStatus(404);
    if (shared)
      await db.all(
        "INSERT INTO shared_tree_people(user_id,person_id) VALUES(?,?) ON CONFLICT(user_id,person_id) DO NOTHING",
        [res.locals.userId, personId],
      );
    else
      await db.all(
        "DELETE FROM shared_tree_people WHERE user_id=? AND person_id=?",
        [res.locals.userId, personId],
      );
    res.json({ ok: true });
  });
  rebuildRoutes(app, db);
  const syncLibrary = createLibrarySync();
  app.post("/library/sync", async (req, res) => {
    const input = syncRequest.parse(req.body);
    const { familyId, userId } = res.locals;
    const data = withProcessingRevisions(await library(db, familyId, userId));
    const reply = syncLibrary(familyId, userId, data, input);
    res.status(reply.type === "expired" ? 409 : 200).json(reply);
  });
  app.post("/library/status", async (req, res) =>
    res.json(
      await processingStatuses(
        db,
        res.locals.familyId,
        statusRequest.parse(req.body),
      ),
    ),
  );
  app.get("/library", async (_req, res) =>
    res.json(
      withProcessingRevisions(
        await library(db, res.locals.familyId, res.locals.userId),
      ),
    ),
  );
  app.post(
    "/family/voice/live-token",
    rateLimit({ windowMs: 60_000, limit: 5 }),
    async (_req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      try {
        res.json(await liveQuota("tree-session", liveVoiceToken));
      } catch (error) {
        if (quotaError(error)) throw error;
        res.status(503).json({
          error:
            "No se pudo iniciar la voz en directo. Prueba el dictado por grabación.",
        });
      }
    },
  );
  app.post(
    "/family/voice/preview",
    rateLimit({ windowMs: 60_000, limit: 30 }),
    async (req, res) => {
      const { text, speaker, history, live } = z
        .object({
          live: z.boolean().default(false),
          text: z.string().trim().min(1).max(12000),
          speaker: z.uuid(),
          history: voiceHistory.default([]),
        })
        .parse(req.body);
      const family = res.locals.familyId;
      const people = await visibleTreePeople(db, family);
      if (!people.some((p) => p.id === speaker))
        return res
          .status(409)
          .json({ error: "Selecciona la ficha de quien está hablando." });
      if (!process.env.OPENAI_API_KEY)
        return res
          .status(503)
          .json({ error: "Falta configurar OpenAI en el servidor." });
      const relations = await recordedRelations(db, family);
      try {
        const draft = await proposeVoiceTree(
          text,
          people,
          relations,
          speaker,
          history,
          live,
        );
        if (draft.question && process.env.ELEVENLABS_API_KEY) {
          const expires = String(Date.now() + 10 * 60_000);
          draft.speech = {
            expires,
            sig: signature(
              `tree:${res.locals.userId}:${draft.question}`,
              expires,
            ),
          };
        }
        res.json(draft);
      } catch (error) {
        if (quotaError(error)) throw error;
        res.status(502).json({
          error:
            "No se pudo interpretar el dictado. Puedes corregir el texto y volver a intentarlo.",
        });
      }
    },
  );
  app.post("/family/voice/apply", async (req, res) => {
    res.json(
      await applyVoiceTree(
        db,
        res.locals.familyId,
        res.locals.userId,
        req.body,
      ),
    );
  });
  app.get("/family/voice/latest", async (_req, res) => {
    const [session] = await db.all(
      "SELECT id,created_at,changes FROM voice_tree_sessions WHERE family_id=? AND user_id=? AND undone=0 ORDER BY created_at DESC LIMIT 1",
      [res.locals.familyId, res.locals.userId],
    );
    res.json(
      session
        ? {
            id: session.id,
            createdAt: session.created_at,
            count: JSON.parse(session.changes).links.length,
          }
        : null,
    );
  });
  app.post("/family/voice/:id/undo", async (req, res) => {
    res.json(
      await undoVoiceTree(
        db,
        res.locals.familyId,
        res.locals.userId,
        uuid.parse(req.params.id),
      ),
    );
  });

  // Preserve the registration order of the authenticated routes.
  peopleRoutes(app, db);
  relationshipRoutes(app, db);
  interviewRoutes(app, db, signature, renderQuestion, resumeQuota);
  documentRoutes(app, db, signature);
  exportRoutes(app, db);
  conversationRoutes(app, db, signature);
  personSourceRoutes(app, db);
  reviewRoutes(app, db, resumeQuota);
  personResolutionRoutes(app, db);

  app.use(
    (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
      const denied = quotaError(error);
      if (denied) {
        res.set(
          "Retry-After",
          String(Math.max(1, Math.ceil((denied.retryAt - Date.now()) / 1000))),
        );
        return res.status(denied.duplicate ? 409 : 429).json({
          code: denied.duplicate ? "AI_DUPLICATE" : "AI_QUOTA",
          error: denied.message,
          retryAt: new Date(denied.retryAt).toISOString(),
        });
      }
      if (
        _req.path === "/library" ||
        (_req.path === "/library/sync" &&
          !(error instanceof z.ZodError || error instanceof SyntaxError))
      ) {
        const code =
          error instanceof Error && "code" in error ? String(error.code) : "";
        const schema = code === "42P01" || code === "42703";
        console.error(
          _req.method + " " + _req.path,
          schema ? code : "INTERNAL",
        );
        if (schema)
          return res.status(503).json({
            code: "SCHEMA_MISSING",
            error:
              "El servidor necesita una actualización de la base de datos.",
          });
        return res
          .status(500)
          .json({ error: "No se pudo cargar la biblioteca." });
      }
      if (error instanceof FamilyConflict)
        return res.status(409).json({ error: error.message });
      if (error instanceof z.ZodError || error instanceof SyntaxError)
        return res
          .status(400)
          .json({ error: "Los datos enviados no son válidos" });
      if (error instanceof multer.MulterError)
        return res.status(413).json({
          error:
            "Archivo demasiado grande o demasiados archivos (documentos: 20 MB; audio: 100 MB)",
        });
      if (
        error instanceof Error &&
        /^ElevenLabs rechazó la voz \(\d{3}\)$/.test(error.message)
      )
        return res.status(502).json({
          error: `${error.message}. Comprueba el permiso Text to Speech, la voz y los créditos.`,
        });
      console.error("Error interno del API (detalles privados omitidos).");
      res.status(500).json({ error: "No se pudo completar la operación" });
    },
  );
  return app;
}

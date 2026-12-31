import { createLibrarySync } from "./library-sync.ts";
import { processingStatuses, withProcessingRevisions } from "./processing-status.ts";
import { syncRequest, statusRequest, documentFileError, documentMime, maxDocumentBytes, requiresAiConsent } from "@raices/shared";
import { hasAiConsent } from "./consent.ts";
import {withQuota,requestId,quotaError,liveQuota} from "./quota.ts";
import {readMarks,writeMarks} from "@raices/shared";
import {storageRoutes} from "./storage.ts";
import { identityRoutes, linkRoutes } from "./identity.ts";
import { securityRoutes } from "./security.ts";
import { voiceConfigured, voiceRoutes } from "./voice-profiles.ts";
import { accountSettings } from "./account-settings.ts";
import {legacyRoutes} from "./legacy.ts";
import {mediaRoutes,registerPiece,archiveExport} from "./media.ts";
import {savePassages} from "./document-passages.ts";
import {turnCache,uploadOriginals,keepOriginals,removeOriginals} from "./interview-originals.ts";
import {researchRoutes,researchResults} from "./research.ts";
import { correctionRoutes, journal, redactHistory } from "./corrections.ts";
import { addParticipants, participants, conversationReview } from "./conversation-review.ts";
import { liveVoiceToken, proposeVoiceTree, applyVoiceTree, undoVoiceTree } from "./voice-tree.ts";
import { preserveOtherCitations } from "./audio-links.ts";
import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import cors from "cors";
import helmet from "helmet";
import { rebuildRoutes,forgetTreeSource } from "./tree-rebuild.ts";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { z } from "zod";
import { randomUUID, createHash, timingSafeEqual, createHmac } from "node:crypto";
import { genderOptions, validBirthday, coupleTypes, personCouples, relativeTypes, familyVariant, voiceHistory, certaintySchema, normalizeName, parentChildEdge, directKind, familyLinkError, relationshipIdentityKey, manualRelativeRestrictions, familyGraph, type Person, type Relationship } from "@raices/shared";
import { type Sql } from "./db.ts";
import { sharedTree } from "./shared-tree.ts";
import { ensureFamily, library, visibleTreePeople, lockFamily, recordedRelations, FamilyConflict, mergePeople, json, personFrom } from "./store.ts";
import { cloud, saveAudio, deleteAudio, readAudio } from "./audio.ts";
import { aiConfigured, reviewClaim, searchSources, transcribe } from "./ai.ts";
import { connectInterview, liveConfigured } from "./live-interview.ts";
import { combineInterviewAudio, interviewConfigured, nextInterviewQuestion, speakInterviewQuestion } from "./interview.ts";
import {
  reviewImport,confirmDocumentClaim,
  linkDocumentPerson,
  deleteDocumentFile,
  readDocumentFile,
  saveDocumentFile,
  validDocumentFile,
} from "./documents.ts";
import {
  createSession,
  publicUser,
  revokeSession,
  sessionUser,
  revokeWithProof,
  usernameKey,
  verifyPassword,
} from "./auth.ts";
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
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024, files: 1, fields: 6 },
});
const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxDocumentBytes, files: 1, fields: 6 },
});
const interviewTurnUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 1, fields: 2 },
});
const interviewFinishUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 20, fields: 4 },
});
const interviewHistory = z.array(z.object({
  question: z.string().max(240),
  answer: z.string().max(2000),
})).max(20);
const safeEquals = (a: string, b: string) =>
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
async function manualGraph(db: Sql, familyId: string): Promise<{ people: Person[]; relationships: Relationship[] }> {
  const people = (await db.all("SELECT * FROM people WHERE family_id=? AND id NOT IN (SELECT person_id FROM conversation_pending_people)", [familyId])).map(personFrom);
  return { people, relationships: await recordedRelations(db, familyId) };
}
function sharedChildrenError(state: { people: Person[]; relationships: Relationship[] }, anchor: string, partner: string, children: string[], type: string): string | null {
  if (!children.length) return null;
  const graph = familyGraph(state.people, state.relationships);
  const known = [...state.relationships, { fromId: partner, toId: anchor, type: "pareja" }];
  for (const child of new Set(children)) {
    const parents = graph.parentsByChild.get(child);
    if (!parents?.has(anchor) || child === partner) return "Uno de los hijos seleccionados ya no está vinculado a esta persona.";
    if (parents.size >= 2 && !parents.has(partner)) return "Uno de los hijos ya tiene dos padres registrados. Revisa su ficha antes de añadir otro.";
    const link = { fromId: partner, toId: child, type };
    const error = familyLinkError(known, link);
    if (error) return error;
    known.push(link);
  }
  return null;
}
function siblingParentLinks(state: { people: Person[]; relationships: Relationship[] }, anchor: string, sibling: string, type: string, selected?: string[]) {
  const links: { fromId: string; toId: string; type: string }[] = [];
  if (!selected) return links; // Older clients only assert the sibling relationship.
  if(familyVariant(type)==="half" && selected.length!==1)throw new FamilyConflict("Indica un único progenitor en común.");
  if (directKind(type)!=="sibling" || !selected.length)
    throw new FamilyConflict("Selecciona al menos un padre o una madre en común para añadir un hermano.");
  const graph = familyGraph(state.people, state.relationships);
  for (const id of new Set(selected)) {
    if (!graph.parentsByChild.get(anchor)?.has(id)) throw new FamilyConflict("Ese padre o madre ya no figura en la ficha de origen.");
    const records = state.relationships.filter((r) => r.fromId === id && r.toId === anchor);
    const role = records.map((r) => directKind(r.type)).find((k) => k === "mother" || k === "father");
    const link = { fromId: id, toId: sibling, type: role === "mother" ? "madre" : role === "father" ? "padre" : "progenitor" };
    const error = familyLinkError([...state.relationships, { fromId: sibling, toId: anchor, type }, ...links], link);
    if (error) throw new FamilyConflict(error);
    if (!state.relationships.some((r) => relationshipIdentityKey(r) === relationshipIdentityKey(link))) links.push(link);
  }
  return links;
}

async function saveSiblingParents(tx: Sql, family: string, links: ReturnType<typeof siblingParentLinks>) {
  for (const link of links)
    await tx.all("INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,?)", [randomUUID(), family, link.fromId, link.toId, link.type]);
}

async function saveSharedChildren(tx: Sql, familyId: string, state: { relationships: Relationship[] }, partner: string, children: string[], type: string) {
  for (const child of new Set(children)) {
    if (state.relationships.some((r) => { const edge = parentChildEdge(r.fromId, r.toId, r.type); return edge?.[0] === partner && edge[1] === child; })) continue;
    await tx.all("INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,?)", [randomUUID(), familyId, partner, child, type]);
  }
}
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
  app.use(rateLimit({ windowMs: 60_000, limit: 120, skip:req=>req.method==="GET"&&req.path.startsWith("/export/file/") }));
  app.use("/export/file",rateLimit({windowMs:60_000,limit:120,skipSuccessfulRequests:true}));
  const signingSecret = randomUUID();
  const signature = (id: string, expires: string) =>
    createHmac("sha256", signingSecret)
      .update(`${id}:${expires}`)
      .digest("hex");
  const spokenQuestions = new Map<string, { audio: Buffer; expires: number }>();
  app.get("/interview/speech/:id", (req, res) => {
    const id = req.params.id as string;
    const expires = String(req.query.expires || "");
    const sig = String(req.query.sig || "");
    const entry = spokenQuestions.get(id);
    if (
      !entry || !/^\d+$/.test(expires) ||
      entry.expires !== Number(expires) || Date.now() >= entry.expires ||
      !safeEquals(sig, signature(`interview:${id}`, expires))
    )
      return res.sendStatus(403);
    res.setHeader("Cache-Control", "private, no-store");
    res.type("audio/mpeg").send(entry.audio);
  });
  app.get("/health", (_req, res) =>
    res.json({
      ok: true,
      release: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 12) || "sources-speakers-v1",
      aiConfigured: aiConfigured(),
      voiceConfigured: voiceConfigured(),
      interviewConfigured: interviewConfigured(),
      liveInterviewConfigured: liveConfigured(),
      storage: cloud ? "supabase" : "local",
    }),
  );
  // Short-lived bearer capability for audio players that cannot set Authorization headers.
  app.get("/audio/:id", async (req, res) => {
    const position=req.query.position;
    if(position!==undefined&&(typeof position!=="string"||!/^([1-9]|1[0-9]|20)$/.test(position)))return res.sendStatus(403);
    const { expires, sig } = req.query;
    if (
      typeof expires !== "string" ||
      typeof sig !== "string" ||
      !/^\d+$/.test(expires) ||
      Number(expires) <= Date.now() ||
      !safeEquals(sig, signature(position?"answer:"+req.params.id+":"+position:req.params.id as string, expires))
    )
      return res.sendStatus(403);
    if(position){
      const [file]=await db.all("SELECT i.audio_path,i.mime_type FROM interview_originals i JOIN conversations c ON c.id=i.conversation_id WHERE c.keep_audio=1 AND i.conversation_id=? AND i.position=?",[req.params.id,Number(position)]);
      if(!file)return res.sendStatus(404);
      res.setHeader("Cache-Control","private, no-store");
      return res.type(file.mime_type).send(await readAudio(file.audio_path));
    }
    const [c] = await db.all("SELECT * FROM conversations WHERE id=?", [
      req.params.id,
    ]);
    if (!c?.keep_audio) return res.sendStatus(404);
    res.setHeader("Cache-Control", "private, no-store");
    const audio = await readAudio(c.audio_path);
    res.type(c.mime_type).set("Accept-Ranges", "bytes");
    const range = req.range(audio.length);
    if (range === -1) return res.status(416).set("Content-Range", "bytes */" + audio.length).end();
    if (Array.isArray(range) && range.type === "bytes" && range.length === 1) {
      const { start, end } = range[0];
      return res.status(206).set("Content-Range", `bytes ${start}-${end}/${audio.length}`)
        .send(audio.subarray(start, end + 1));
    }
    res.send(audio);
  });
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
  const authLimit = rateLimit({ windowMs: 60_000, limit: 10 });
  identityRoutes(app,db);
  app.post("/auth/revoke",rateLimit({windowMs:60000,limit:30}),async(req,res)=>{
    res.set("Cache-Control","no-store");
    const {proof}=z.object({proof:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(req.body);
    await revokeWithProof(db,proof);
    res.json({ok:true});
  });
  app.post("/auth/deletion-status", rateLimit({ windowMs: 60000, limit: 30 }), async (req, res) => {
    res.set("Cache-Control", "no-store");
    const { receipt } = z.object({ receipt: z.string().uuid() }).parse(req.body);
    const [deleted] = await db.all(
      "SELECT 1 FROM deletion_receipts WHERE receipt=? AND user_id IS NULL",
      [receipt],
    );
    res.json({ deleted: Boolean(deleted) });
  });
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
    const result = credentials.extend({username:z.string().trim().min(3).max(254)}).safeParse(req.body);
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
    const token = await createSession(db, user.id,req.get("user-agent"),user.password_hash);
    res.json({ user: publicUser(user), token });
  });
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    const token = req.headers.authorization?.replace(/^Bearer /, "") || "";
    const account = await sessionUser(db, token,req.get("user-agent"));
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
    withQuota(db,res.locals.userId,requestId(req.get("idempotency-key")),next);
  });
  // Multipart middleware may finish on the request stream's async context.
  const resumeQuota=(req:Request,res:Response,next:NextFunction)=>withQuota(db,res.locals.userId,requestId(req.get("idempotency-key")),next);
  app.use(async (req,res,next)=>{
    if (!requiresAiConsent(req.method, req.path) || await hasAiConsent(db,res.locals.userId)) return next();
    res.status(403).json({code:"AI_CONSENT",error:"Autoriza el uso de IA en Ajustes → Privacidad y permisos antes de continuar."});
  });
  mediaRoutes(app,db);
  legacyRoutes(app,db);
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
  securityRoutes(app,db);
  linkRoutes(app,db);
  accountSettings(app,db);
  voiceRoutes(app,db);
  storageRoutes(app,db);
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
      "INSERT INTO account_profiles(user_id,first_name,surname1,surname2,discoverable) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET first_name=excluded.first_name,surname1=excluded.surname1,surname2=excluded.surname2" + (p.discoverable===undefined ? "" : ",discoverable=excluded.discoverable") + " RETURNING discoverable",
      [
        res.locals.userId,
        p.firstName,
        p.surname1,
        p.surname2,
        p.discoverable ? 1 : 0,
      ],
    );
    res.json({ profile: {...p,discoverable:Boolean(saved.discoverable)} });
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
            `${r.first_name} ${r.surname1} ${r.surname2}`.trim().toLocaleLowerCase(
              "es",
            ) === query,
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
      [res.locals.userId, input.recipientId,input.recipientId,res.locals.userId],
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
    if (!person || !(await library(db, res.locals.familyId)).people.some((item) => item.id === personId)) return res.sendStatus(404);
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
  rebuildRoutes(app,db);
  const syncLibrary = createLibrarySync();
  app.post("/library/sync", async (req, res) => {
    const input = syncRequest.parse(req.body);
    const {familyId, userId} = res.locals;
    const data = withProcessingRevisions(await library(db, familyId, userId));
    const reply = syncLibrary(familyId, userId, data, input);
    res.status(reply.type === "expired" ? 409 : 200).json(reply);
  });
  app.post("/library/status", async (req, res) =>
    res.json(await processingStatuses(db, res.locals.familyId, statusRequest.parse(req.body))),
  );
  app.get("/library", async (_req, res) =>
    res.json(withProcessingRevisions(await library(db, res.locals.familyId, res.locals.userId))),
  );
  app.post("/family/voice/live-token", rateLimit({windowMs:60_000,limit:5}), async (_req,res)=>{
    res.setHeader("Cache-Control","private, no-store");
    try {
      res.json(await liveQuota("tree-session",liveVoiceToken));
    } catch(error) {
      if(quotaError(error))throw error;
      res.status(503).json({error:"No se pudo iniciar la voz en directo. Prueba el dictado por grabación."});
    }
  });
  app.post("/family/voice/preview", rateLimit({ windowMs: 60_000, limit: 30 }), async (req, res) => {
    const { text, speaker, history, live } = z.object({
      live: z.boolean().default(false),
      text: z.string().trim().min(1).max(12000),
      speaker: z.uuid(),
      history: voiceHistory.default([]),
    }).parse(req.body);
    const family = res.locals.familyId;
    const people = await visibleTreePeople(db, family);
    if (!people.some(p => p.id === speaker)) return res.status(409).json({ error: "Selecciona la ficha de quien está hablando." });
    if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: "Falta configurar OpenAI en el servidor." });
    const relations = await recordedRelations(db, family);
    try {
      const draft = await proposeVoiceTree(text, people, relations, speaker, history, live);
      if (draft.question && process.env.ELEVENLABS_API_KEY) {
        const expires = String(Date.now() + 10 * 60_000);
        draft.speech = { expires, sig: signature(`tree:${res.locals.userId}:${draft.question}`, expires) };
      }
      res.json(draft);
    } catch(error) {
      if(quotaError(error))throw error;
      res.status(502).json({ error: "No se pudo interpretar el dictado. Puedes corregir el texto y volver a intentarlo." });
    }
  });
  app.post("/family/voice/apply", async (req, res) => {
    res.json(await applyVoiceTree(db, res.locals.familyId, res.locals.userId, req.body));
  });
  app.get("/family/voice/latest", async (_req, res) => {
    const [session] = await db.all("SELECT id,created_at,changes FROM voice_tree_sessions WHERE family_id=? AND user_id=? AND undone=0 ORDER BY created_at DESC LIMIT 1", [res.locals.familyId, res.locals.userId]);
    res.json(session ? { id: session.id, createdAt: session.created_at, count: JSON.parse(session.changes).links.length } : null);
  });
  app.post("/family/voice/:id/undo", async (req, res) => {
    res.json(await undoVoiceTree(db, res.locals.familyId, res.locals.userId, uuid.parse(req.params.id)));
  });
  app.post("/people", async (req, res) => {
    const input = z.object({ name: z.string().trim().min(1).max(180), aliases: z.array(z.string().trim().min(1).max(100)).max(10).default([]), allowDuplicate: z.boolean().default(false) }).parse(req.body);

    const id = randomUUID();
    const created = await db.transaction(async (tx) => {
      await lockFamily(tx, res.locals.familyId);
      if ((await visibleTreePeople(tx, res.locals.familyId)).length) return false;
      await tx.all("INSERT INTO people(id,family_id,name,aliases,candidate_ids) VALUES(?,?,?,?,?)", [id, res.locals.familyId, input.name, json(input.aliases), "[]"]);
      await tx.all("INSERT INTO family_reference_people(family_id,user_id,person_id) VALUES(?,?,?) ON CONFLICT(family_id,user_id) DO UPDATE SET person_id=excluded.person_id", [res.locals.familyId, res.locals.userId, id]);
      return true;
    });
    if (!created) return res.status(409).json({ error: "Añade familiares desde una ficha existente." });
    res.status(201).json({ id });
  });
  app.put("/people/:id/gender", async (req, res) => {
    const personId = uuid.parse(req.params.id);
    const family = res.locals.familyId;
    const choice = z.enum(genderOptions).nullable();
    const { gender, previous } = z.object({ gender: choice, previous: choice }).parse(req.body);
    const found = await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      if (!(await visibleTreePeople(tx, family)).some(p => p.id === personId)) return false;
      const [row] = await tx.all("SELECT gender FROM person_genders WHERE person_id=?", [personId]);
      const current = row?.gender ?? null;
      if (current === gender) return true;
      if (current !== previous)
        throw new FamilyConflict("El género cambió en otra sesión. Actualiza la ficha antes de editarlo.");
      if (gender === null)
        await tx.all("DELETE FROM person_genders WHERE person_id=?", [personId]);
      else
        await tx.all("INSERT INTO person_genders(person_id,gender) VALUES(?,?) ON CONFLICT(person_id) DO UPDATE SET gender=excluded.gender", [personId,gender]);
      return true;
    });
    if (!found) return res.status(404).json({ error: "No se encontró la ficha en tu árbol." });
    res.json({ gender });
  });
  app.put("/people/:id/birthday", async (req, res) => {
    const personId = uuid.parse(req.params.id);
    const family = res.locals.familyId;
    const { date, previous } = z.object({
      date: z.string().nullable(),
      previous: z.string().nullable(),
    }).parse(req.body);
    if (date !== null && !validBirthday(date))
      return res.status(400).json({ error: "Indica una fecha de nacimiento válida que no sea futura." });
    const found = await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      if (!(await visibleTreePeople(tx, family)).some(p => p.id === personId)) return false;
      const [row] = await tx.all("SELECT CAST(birth_date AS TEXT) AS date FROM person_birthdays WHERE person_id=?", [personId]);
      const current = row?.date ?? null;
      if (current === date) return true;
      if (current !== previous)
        throw new FamilyConflict("La fecha cambió en otra sesión. Actualiza la ficha antes de editarla.");
      if (date === null)
        await tx.all("DELETE FROM person_birthdays WHERE person_id=?", [personId]);
      else
        await tx.all("INSERT INTO person_birthdays(person_id,birth_date) VALUES(?,?) ON CONFLICT(person_id) DO UPDATE SET birth_date=excluded.birth_date", [personId,date]);
      return true;
    });
    if (!found) return res.status(404).json({ error: "No se encontró la ficha en tu árbol." });
    res.json({ date });
  });
  app.patch("/people/:id/name", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const input = z.object({ originalName: z.string().trim().min(1).max(180), name: z.string().trim().min(1).max(180) }).parse(req.body);
    const result = await db.transaction(async (tx) => journal(tx, res.locals.familyId, res.locals.userId, "rename", "Cambio del nombre de la ficha", async () => {
      const [person] = await tx.all("SELECT * FROM people WHERE id=? AND family_id=?", [id, res.locals.familyId]);
      if (!person) return "missing";
      if (person.name !== input.originalName) return "changed";
      const others = await tx.all("SELECT name FROM people WHERE family_id=? AND id<>?", [res.locals.familyId, id]);
      if (others.some((other) => normalizeName(other.name) === normalizeName(input.name))) return "duplicate";
      const aliases = [...new Set([...JSON.parse(person.aliases), person.name])];
      await tx.all("UPDATE people SET name=?,aliases=? WHERE id=? AND family_id=?", [input.name, json(aliases), id, res.locals.familyId]);
      return "ok";
    }));
    if (result === "missing") return res.sendStatus(404);
    if (result === "changed") return res.status(409).json({ error: "El nombre ha cambiado. Actualiza la ficha antes de confirmar." });
    if (result === "duplicate") return res.status(409).json({ error: "Ya existe una persona con ese nombre. Revisa si corresponde a la misma ficha." });
    res.json({ ok: true });
  });
  const directRelativeType = z.enum(relativeTypes);
  const sharedChildrenFields = { sharedParents: z.array(z.uuid()).min(1).max(2).optional(), sharedChildren: z.array(z.uuid()).max(50).default([]), sharedParentType: z.enum(["padre", "madre", "progenitor"]).default("progenitor") };
  app.post("/people/:id/relatives", async (req, res) => {
    const anchorId = uuid.parse(req.params.id);
    const input = z.object({ name: z.string().trim().min(1).max(180), aliases: z.array(z.string().trim().min(1).max(100)).max(10).default([]), allowDuplicate: z.boolean().default(false), type: directRelativeType, ...sharedChildrenFields }).parse(req.body);
    if (directKind(input.type) !== "partner" && input.sharedChildren.length) return res.status(400).json({ error: "Los hijos compartidos solo se pueden indicar para una pareja." });
    const visible = new Set((await library(db, res.locals.familyId)).people.map((p) => p.id));
    if (!visible.has(anchorId)) return res.sendStatus(404);
    const id = randomUUID();
    const error = await db.transaction(async (tx) => {
      await lockFamily(tx, res.locals.familyId);
      const state = await manualGraph(tx, res.locals.familyId);
      if (!state.people.some((p) => p.id === anchorId)) return "missing";
      if (!input.allowDuplicate) {
        const matches = state.people.filter((p) => normalizeName(p.name) === normalizeName(input.name));
        const pending = new Set((await tx.all("SELECT d.person_id FROM document_pending_people d JOIN people p ON p.id=d.person_id WHERE p.family_id=?", [res.locals.familyId])).map((p) => p.person_id));
        if (matches.some((p) => visible.has(p.id) || !pending.has(p.id))) return "Ya existe una persona con ese nombre. Puedes vincular su ficha o indicar que es otra persona.";
      }
      const reason = manualRelativeRestrictions(state.people, state.relationships, anchorId)[input.type as "padre" | "madre" | "hermano" | "hermana"];
      if (reason) return reason;
      const conflict = familyLinkError(state.relationships, { fromId: id, toId: anchorId, type: input.type });
      if (conflict) return conflict;
      const childError = sharedChildrenError(state, anchorId, id, input.sharedChildren, input.sharedParentType);
      if (childError) return childError;
      const parentLinks = siblingParentLinks(state, anchorId, id, input.type, input.sharedParents);
      await tx.all("INSERT INTO people(id,family_id,name,aliases,candidate_ids) VALUES(?,?,?,?,?)", [id, res.locals.familyId, input.name, json(input.aliases), "[]"]);
      await tx.all("INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,?)", [randomUUID(), res.locals.familyId, id, anchorId, input.type]);
      await saveSiblingParents(tx, res.locals.familyId, parentLinks);
      await saveSharedChildren(tx, res.locals.familyId, state, id, input.sharedChildren, input.sharedParentType);
      return null;
    });
    if (error === "missing") return res.sendStatus(404);
    if (error) return res.status(409).json({ error });
    res.status(201).json({ id });
  });
  app.put("/family/reference-person", async (req, res) => {
    const { personId } = z.object({ personId: z.uuid() }).parse(req.body);
    const visible = (await library(db, res.locals.familyId)).people;
    if (!visible.some((person) => person.id === personId)) return res.sendStatus(404);
    await db.all("INSERT INTO family_reference_people(family_id,user_id,person_id) VALUES(?,?,?) ON CONFLICT(family_id,user_id) DO UPDATE SET person_id=excluded.person_id", [res.locals.familyId, res.locals.userId, personId]);
    res.json({ ok: true });
  });
  app.put("/family/relationships/status", async (req, res) => {
    const input = z.object({ fromId: z.uuid(), toId: z.uuid(), type: z.enum(coupleTypes) }).parse(req.body);
    const { fromId, toId, type } = input;
    if (fromId === toId) return res.status(400).json({ error: "Selecciona dos personas distintas." });
    const family = res.locals.familyId;
    const result = await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      const visible = new Set((await visibleTreePeople(tx, family)).map(p => p.id));
      if (!visible.has(fromId) || !visible.has(toId)) return "missing";
      const links = (await recordedRelations(tx, family)).filter(r => visible.has(r.fromId) && visible.has(r.toId));
      if (!personCouples(fromId, links).has(toId)) return "Elige una pareja o dos personas con hijos en común.";
      const conflict = familyLinkError(links, input);
      if (conflict) return conflict;
      const manual = links.filter(r => !r.claimId && directKind(r.type) === "partner" &&
        ((r.fromId === fromId && r.toId === toId) || (r.fromId === toId && r.toId === fromId)));
      const id = manual[0]?.id ?? randomUUID();
      if (!manual.length) {
        await tx.all("INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,?)",
          [id, family, fromId, toId, type]);
      }
      for (const row of manual) {
        await tx.all("UPDATE manual_relationships SET type=? WHERE family_id=? AND id=?", [type, family, row.id]);
      }
      return { id, fromId: manual[0]?.fromId ?? fromId, toId: manual[0]?.toId ?? toId, type, claimId: "" };
    });
    if (result === "missing") return res.sendStatus(404);
    if (typeof result === "string") return res.status(409).json({ error: result });
    res.json({ ok: true, relationship: result });
  });
  app.post("/family/relationships", async (req, res) => {
    const input = z.object({ fromId: z.uuid(), toId: z.uuid(), type: directRelativeType, ...sharedChildrenFields }).parse(req.body);
    if (directKind(input.type) !== "partner" && input.sharedChildren.length) return res.status(400).json({ error: "Los hijos compartidos solo se pueden indicar para una pareja." });
    if (input.fromId === input.toId) return res.status(400).json({ error: "Selecciona dos personas distintas." });
    const visible = new Set((await library(db, res.locals.familyId)).people.map((person) => person.id));
    if (!visible.has(input.fromId) || !visible.has(input.toId)) return res.sendStatus(404);
    const result = await db.transaction(async (tx) => {
      await lockFamily(tx, res.locals.familyId);
      const state = await manualGraph(tx, res.locals.familyId);
      const key = relationshipIdentityKey(input);
      const existing = state.relationships.some((r) => relationshipIdentityKey(r) === key);
      const conflict = familyLinkError(state.relationships, input);
      if (conflict) return { error: conflict };
      const parentLinks = siblingParentLinks(state, input.toId, input.fromId, input.type, input.sharedParents);
      if (existing && directKind(input.type) !== "partner" && !parentLinks.length) return { existing: true };
      const restrictions = manualRelativeRestrictions(state.people, state.relationships, input.toId);
      const reason = restrictions[input.type as keyof typeof restrictions];
      if (reason) return { error: reason };
      const graph = familyGraph(state.people, state.relationships);
      const childError = sharedChildrenError(state, input.toId, input.fromId, input.sharedChildren, input.sharedParentType);
      if (childError) return { error: childError };
      if (directKind(input.type)==="sibling") {
        const anchorParents = graph.parentsByChild.get(input.toId) || new Set<string>();
        const candidateParents = graph.parentsByChild.get(input.fromId) || new Set<string>();
        if (!input.sharedParents && candidateParents.size && ![...candidateParents].some((id) => anchorParents.has(id))) return { error: "Las dos personas ya tienen progenitores distintos. Revisa sus fichas antes de unirlas como hermanos." };
      }
      const wanted = parentChildEdge(input.fromId, input.toId, input.type);
      if (wanted && wanted[1] === input.fromId) {
        const childRestrictions = manualRelativeRestrictions(state.people, state.relationships, input.fromId);
        if (childRestrictions.progenitor) return { error: childRestrictions.progenitor };
      }

      if (!existing) await tx.all("INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,?)", [randomUUID(),res.locals.familyId,input.fromId,input.toId,input.type]);
      await saveSiblingParents(tx, res.locals.familyId, parentLinks);
      await saveSharedChildren(tx, res.locals.familyId, state, input.fromId, input.sharedChildren, input.sharedParentType);
      return { existing };
    });
    if (result.error) return res.status(409).json({ error: result.error });
    if (result.existing) return res.json({ ok: true, existing: true });
    res.status(201).json({ ok: true });
  });
  app.post("/interview/live", rateLimit({ windowMs: 60_000, limit: 6 }), async (req, res) => {
    if (!liveConfigured()) return res.status(503).json({ error: "Falta configurar OpenAI para la entrevista en directo." });
    const { sdp } = z.object({
      sdp: z.string().max(65536).startsWith("v=0").regex(/^m=audio /m).refine(value => !/^m=video /m.test(value)),
    }).strict().parse(req.body);
    try {
      res.set("Cache-Control", "no-store").json({ sdp: await liveQuota("interview-session",()=>connectInterview(sdp)) });
    } catch (error) {
      if(quotaError(error))throw error;
      console.warn("Entrevista en directo", error instanceof Error && /^Realtime HTTP [0-9]+$/.test(error.message) ? error.message : "Error de conexión");
      res.status(502).json({ error: "OpenAI no pudo iniciar la conversación. Reintenta o usa la entrevista por turnos." });
    }
  });
  const turnResults=turnCache();
  const renderQuestion = async (question: string,tree=false) => {
    const audio = await speakInterviewQuestion(question,tree);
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
  const voiceLimits = rateLimit({ windowMs: 60_000, limit: 30 });
  app.post("/archive/voice/question", voiceLimits,
    multer({limits:{fields:3,files:0,fieldSize:2*1024*1024}}).none(),resumeQuota,async(req,res)=>{
      const {audio,mime,context}=z.object({audio:z.string().min(8).base64(),mime:z.enum(["audio/webm","audio/mp4","audio/wav"]),context:z.literal("session").optional()}).parse(req.body);
      if(!process.env.ELEVENLABS_API_KEY)return res.status(503).json({error:"La transcripción de voz no está configurada."});
      const segments=await transcribe(Buffer.from(audio,"base64"),mime,"turn");
      res.set("Cache-Control","no-store").json(context
        ? {segments:segments.map(({text,start,end})=>({text,start,end}))}
        : {text:segments.map(s=>s.text).join(" ").trim().slice(0,300)});
    });
  app.post("/archive/voice/read",voiceLimits,async(req,res)=>{
    const {text}=z.object({text:z.string().trim().min(1).max(500)}).strict().parse(req.body);
    if(!process.env.ELEVENLABS_API_KEY)return res.status(503).json({error:"La lectura de voz no está configurada."});
    const {speechUrl}=await renderQuestion(text);
    res.set("Cache-Control","no-store").json({speechUrl});
  });
  const spokenQuestion = async (history: z.infer<typeof interviewHistory>) => {
    if (!interviewConfigured()) throw new Error("La entrevista con voz no está configurada");
    return renderQuestion(await nextInterviewQuestion(history));
  };
  app.post("/family/voice/speech", rateLimit({ windowMs: 60_000, limit: 10 }), async (req, res) => {
    const { question, expires, sig } = z.object({
      question: z.string().min(1).max(300),
      expires: z.string().regex(/^\d+$/),
      sig: z.string(),
    }).parse(req.body);
    if (Number(expires) <= Date.now() || !safeEquals(sig, signature(`tree:${res.locals.userId}:${question}`, expires)))
      return res.status(403).json({ error: "La lectura ha caducado. Puedes responder a la pregunta escrita." });
    res.json(await renderQuestion(question,true));
  });
  app.post(
    "/interview/question",
    rateLimit({ windowMs: 60_000, limit: 20 }),
    async (req, res) => {
      if (!interviewConfigured())
        return res.status(503).json({ error: "Configura OpenAI y ElevenLabs en el servidor" });
      const { history } = z.object({ history: interviewHistory }).parse(req.body);
      res.json(await spokenQuestion(history));
    },
  );
  app.post(
    "/interview/turn",
    rateLimit({ windowMs: 60_000, limit: 20 }),
    interviewTurnUpload.single("audio"),resumeQuota,
    async (req, res) => {
      if (!interviewConfigured())
        return res.status(503).json({ error: "La entrevista con voz no está configurada" });
      if (!req.file)
        return res.status(400).json({ error: "Falta la respuesta grabada" });
      const mime = req.file.mimetype.split(";")[0];
      if (!["audio/webm", "audio/mp4", "audio/m4a"].includes(mime))
        return res.status(400).json({ error: "Formato de audio no compatible" });
      const history = interviewHistory.parse(JSON.parse(req.body.history || "[]"));
      const question = z.string().trim().min(8).max(240).parse(req.body.question);
      const segments = turnResults.get(res.locals.familyId,req.file.buffer) ?? await transcribe(req.file.buffer, mime, "turn");
      turnResults.put(res.locals.familyId,req.file.buffer,segments);
      const answer = segments.map((segment) => segment.text).join(" ").slice(0, 2000);
      const next = await spokenQuestion([...history, { question, answer }].slice(-20));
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
        return res.status(400).json({ error: "Faltan las respuestas grabadas" });
      if (files.some((file) => !["audio/webm", "audio/mp4", "audio/m4a"].includes(file.mimetype.split(";")[0])))
        return res.status(400).json({ error: "Formato de audio no compatible" });
      const id = uuid.parse(req.body.id);
      const family = res.locals.familyId;
      const [existing] = await db.all("SELECT * FROM conversations WHERE id=?", [id]);
      if (existing) {
        if (existing.family_id !== family) return res.sendStatus(404);
        return res.json({ id, status: existing.status });
      }
      const duration = z.coerce.number().min(0).max(14400).parse(req.body.duration);
      const bookmarks = z.array(z.number().nonnegative()).max(100).parse(JSON.parse(req.body.bookmarks || "[]"));
      const audio = await combineInterviewAudio(files.map((file) => ({ buffer: file.buffer, mime: file.mimetype.split(";")[0] })));
      const path = `${family}/${randomUUID()}`;
      await saveAudio(path, audio, "audio/mpeg");
      const saved=[path];
      try {
        const originals=await uploadOriginals(family,files,turnResults,saved);
        await db.transaction(async (tx) => {
          await tx.all(
            "INSERT INTO conversations(id,family_id,title,created_at,duration,status,audio_path,mime_type,bookmarks) VALUES(?,?,?,?,?,?,?,?,?)",
            [id, family, "Una entrevista familiar", new Date().toISOString(), duration, "queued", path, "audio/mpeg", json(bookmarks)],
          );
          await keepOriginals(tx,id,originals);
          await tx.all("UPDATE conversations SET keep_audio=COALESCE((SELECT keep_audio FROM account_preferences WHERE CAST(user_id AS TEXT)=?),1) WHERE id=?", [res.locals.userId,id]);
          await registerPiece(tx,"audio",id,res.locals.userId);
          await addParticipants(tx,family,id,participants.parse(JSON.parse(req.body.participantIds || "[]")));
          await tx.all(
            "INSERT INTO processing_jobs(id,conversation_id,available_at) VALUES(?,?,?)",
            [randomUUID(), id, new Date().toISOString()],
          );
        });
      } catch (error) {
        await removeOriginals(saved);
        throw error;
      }
      for(const file of files)turnResults.forget(family,file.buffer);
      res.status(201).json({ id, status: "queued" });
    },
  );
  app.post(
    "/documents",
    rateLimit({ windowMs: 60_000, limit: 10 }),
    documentUpload.single("file"),
    async (req, res) => {
      if (!req.file)
        return res
          .status(400)
          .json({ error: "Selecciona un archivo" });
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
          error: "Revisa el formato. Para TXT, Markdown y GEDCOM usa UTF-8 y hasta 300 000 caracteres.",
        });
      const id = randomUUID();
      const family = res.locals.familyId;
      const path = `${family}/${id}`;
      const author=z.string().trim().max(180).parse(req.body.author??"");
      const perspective=req.body.perspective?uuid.parse(req.body.perspective):null;
      const digest=createHash("sha256").update(req.file.buffer).digest("hex");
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
          await lockFamily(tx,family);
          if(perspective&&!(await visibleTreePeople(tx,family)).some(p=>p.id===perspective))throw new FamilyConflict("Revisa la persona de referencia.");
          const [same]=await tx.all("SELECT d.id FROM document_fingerprints f JOIN documents d ON d.id=f.document_id WHERE d.family_id=? AND f.digest=? AND d.kind=?",[family,digest,kind]);
          if(same&&req.body.preventDuplicate==="true")throw new FamilyConflict("Este archivo ya está en la biblioteca con la misma categoría.");
          await tx.all("INSERT INTO document_context(document_id,author,perspective_id) VALUES(?,?,?)",[id,author,perspective]);
          await registerPiece(tx,"document",id,res.locals.userId);
          await tx.all("INSERT INTO document_fingerprints(document_id,digest) VALUES(?,?)",
            [id,digest]);
          await tx.all(
            "INSERT INTO document_processing_jobs(id,document_id,available_at) VALUES(?,?,?)",
            [randomUUID(), id, new Date().toISOString()],
          );
        });
      } catch (error) {
        await deleteDocumentFile(path);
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
  app.post("/documents/:id/claims/:claimId/passages",async (req,res)=>{
    const status=await savePassages(db,res.locals.familyId,uuid.parse(req.params.id),uuid.parse(req.params.claimId),req.body);
    if(status===200)return res.json({ok:true});
    res.status(status).json({error:status===422?"Comprueba la página, el texto literal y los pasajes repetidos.":status===409?"El documento ha cambiado. Actualiza la biblioteca y revisa los pasajes.":"Cita no disponible."});
  });
  app.post("/documents/:id/review",async(req,res)=>{
    const input=z.object({undo:z.boolean(),items:z.array(z.object({id:uuid,reviewedIds:z.array(uuid)})).min(1),distinct:z.array(uuid)}).parse(req.body);
    if(!input.undo&&input.items.length>30)throw new FamilyConflict("Revisa hasta 30 propuestas por grupo.");
    await reviewImport(db,res.locals.familyId,uuid.parse(req.params.id),input.items,input.distinct,input.undo);
    res.json({ok:true});
  });
  app.post("/documents/:id/claims/:claimId/confirm", async (req, res) => {
    const doc = await document(req.params.id as string, res.locals.familyId);
    if (!doc) return res.sendStatus(404);
    if (doc.status !== "ready") return res.status(409).json({ error: "Espera a que termine el análisis" });
    const input = z.object({
      newPersonIds: z.array(uuid).default([]),
      reviewedIds: z.array(uuid).optional(),
    }).parse(req.body ?? {});
    const found = await confirmDocumentClaim(db, res.locals.familyId, doc.id, uuid.parse(req.params.claimId), input.newPersonIds, input.reviewedIds);
    if (!found) return res.sendStatus(404);
    res.json({ ok: true });
  });
  app.post("/documents/:id/people/:personId/confirm", async (req, res) => {
    const { targetId } = z.object({ targetId: uuid.optional() }).parse(req.body ?? {});
    if (!targetId) return res.status(409).json({ error: "Vincula la persona a una ficha o confirma el dato que la conecta con tu árbol." });
    const found = await linkDocumentPerson(db, res.locals.familyId, uuid.parse(req.params.id), uuid.parse(req.params.personId), targetId);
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
      await redactHistory(tx,res.locals.familyId,doc.id);
      await tx.all("DELETE FROM documents WHERE id=?", [doc.id]);
    });
    res.json({ ok: true });
  });
  app.get("/export", async (_req, res) => {
    res.attachment("origins-recuerdos.json");
    res.json({
      ...archiveExport(await library(db, res.locals.familyId,res.locals.userId)),
      exportedAt: new Date().toISOString(),
    });
  });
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
          await tx.all("UPDATE conversations SET keep_audio=COALESCE((SELECT keep_audio FROM account_preferences WHERE CAST(user_id AS TEXT)=?),1) WHERE id=?", [res.locals.userId,id]);
          await registerPiece(tx,"audio",id,res.locals.userId);
          await addParticipants(tx,family,id,participants.parse(JSON.parse(req.body.participantIds || "[]")));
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
  conversationReview(app,db);
  app.put("/conversations/:id/speaker", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const family = res.locals.familyId;
    const { label, personId, revision } = z.object({
      label: z.string().min(1).max(120),
      personId: uuid.nullable(),
      revision: z.number().int().nonnegative(),
    }).parse(req.body);
    const status = await db.transaction(async tx => {
      await lockFamily(tx, family);
      const [voice] = await tx.all(
        `SELECT c.id FROM conversations c JOIN segments s ON s.conversation_id=c.id
         WHERE c.id=? AND c.family_id=? AND c.status='ready' AND s.speaker=? LIMIT 1`,
        [id, family, label],
      );
      if (!voice) return 404;
      if (personId && !(await visibleTreePeople(tx, family)).some(p => p.id === personId)) return 404;
      const params = [personId, res.locals.userId, id, label];
      const saved = revision === 0
        ? await tx.all(`INSERT INTO conversation_speakers(person_id,changed_by,conversation_id,speaker,revision)
            VALUES(?,?,?,?,1) ON CONFLICT DO NOTHING RETURNING revision`, params)
        : await tx.all(`UPDATE conversation_speakers SET person_id=?,changed_by=?,revision=revision+1
            WHERE conversation_id=? AND speaker=? AND revision=? RETURNING revision`, [...params, revision]);
      return saved.length ? 200 : 409;
    });
    if (status === 404) return res.status(404).json({ error: "Voz o persona no disponible." });
    if (status === 409) return res.status(409).json({ error: "Esta voz ha cambiado. Actualiza la biblioteca y revisa la asignación." });
    res.json({ ok: true });
  });
  app.patch("/conversations/:id", async (req, res) => {
    const c = await conversation(req.params.id as string, res.locals.familyId);
    if (!c) return res.sendStatus(404);
    const title = z.string().trim().min(1).max(180).parse(req.body.title);
    await db.transaction(tx=>journal(tx,res.locals.familyId,res.locals.userId,"rename","Cambio del título del recuerdo",()=>tx.all("UPDATE conversations SET title=? WHERE id=? AND family_id=?", [title, c.id,res.locals.familyId])));
    res.json({ ok: true });
  });
  app.post("/conversations/:id/retry", async (req, res) => {
    const c = await conversation(req.params.id as string, res.locals.familyId);
    if (!c) return res.sendStatus(404);
    if (!c.keep_audio && c.status==="failed" && !(await db.all("SELECT 1 FROM audio_progress WHERE conversation_id=?", [c.id])).length)
      return res.status(409).json({error:"El audio temporal ya se eliminó. Vuelve a enviar la grabación."});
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
    if(req.query.position!==undefined){
      const position=z.coerce.number().int().min(1).max(20).parse(req.query.position);
      const [original]=await db.all("SELECT position FROM interview_originals WHERE conversation_id=? AND position=?",[c.id,position]);
      if(!original)return res.sendStatus(404);
      const expires=String(Date.now()+600000);
      const sig=signature("answer:"+c.id+":"+position,expires);
      return res.json({url:`/audio/${c.id}?position=${position}&expires=${expires}&sig=${sig}`});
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
    const originals=await db.all("SELECT audio_path FROM interview_originals WHERE conversation_id=?",[c.id]);
    await removeOriginals(originals.map(o=>o.audio_path));
    await deleteAudio(c.audio_path);
    await db.transaction(async (tx) => {
      await lockFamily(tx, res.locals.familyId);
      await forgetTreeSource(tx,res.locals.familyId,c.id);
      await preserveOtherCitations(tx, res.locals.familyId, c.id, "audio");
      await tx.all("DELETE FROM people WHERE family_id=? AND id IN (SELECT person_id FROM conversation_pending_people WHERE conversation_id=?)", [res.locals.familyId, c.id]);
      await redactHistory(tx,res.locals.familyId,c.id);
      await tx.all("DELETE FROM conversations WHERE id=?", [c.id]);
    });
    res.json({ ok: true });
  });
  app.get("/people/:id/sources", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const family = res.locals.familyId;
    const [person] = await db.all(
      "SELECT id FROM people WHERE id=? AND family_id=?",
      [id, family],
    );
    if (!person) return res.sendStatus(404);
    const rows = await db.all(
      "SELECT id,query,result,created_at FROM person_source_searches WHERE person_id=? AND family_id=? ORDER BY created_at DESC LIMIT 20",
      [id, family],
    );
    res.json(await researchResults(db,family,id,rows));
  });
  researchRoutes(app,db);
  app.post(
    "/people/:id/sources",
    rateLimit({
      windowMs: 60 * 60_000,
      limit: 10,
      keyGenerator: (_req, res) => res.locals.familyId,
      message: {
        error:
          "Has alcanzado el límite de búsquedas por hora. Vuelve a intentarlo más tarde.",
      },
    }),
    async (req, res) => {
      const id = uuid.parse(req.params.id);
      const family = res.locals.familyId;
      const { query } = z
        .object({ query: z.string().trim().min(5).max(500) })
        .parse(req.body);
      const [person] = await db.all(
        "SELECT id FROM people WHERE id=? AND family_id=?",
        [id, family],
      );
      if (!person) return res.sendStatus(404);
      if (!process.env.OPENAI_API_KEY)
        return res
          .status(503)
          .json({ error: "La búsqueda de fuentes no está configurada" });
      const result = await searchSources(query);
      const search = {
        id: randomUUID(),
        query,
        createdAt: new Date().toISOString(),
        ...result,
      };
      await db.all(
        "INSERT INTO person_source_searches(id,family_id,person_id,query,result,created_at) VALUES(?,?,?,?,?,?)",
        [
          search.id,
          family,
          id,
          query,
          JSON.stringify(result),
          search.createdAt,
        ],
      );
      res.status(201).json(search);
    },
  );
  correctionRoutes(app,db);
  // Older clients cannot preview the scope and would edit the whole library.
  app.post("/conversations/:id/correct", (_req,res) => {
    res.status(409).json({error:"Actualiza la aplicación para revisar el alcance antes de corregir."});
  });
  app.post(
    "/review/transcribe",
    multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    }).single("audio"),resumeQuota,
    async (req, res) => {
      if (!req.file)
        return res.status(400).json({ error: "Falta la grabación" });
      if (!["audio/webm", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/ogg"].includes(req.file.mimetype))
        return res
          .status(400)
          .json({ error: "Formato de audio no compatible" });
      const segments = await transcribe(req.file.buffer, req.file.mimetype);
      res.json({ text: segments.map((segment) => segment.text).join(" ") });
    },
  );
  app.post("/claims/:id/review", async (req, res) => {
    const input = z
      .object({
        answer: z.string().trim().min(1).max(2000),
        history: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              text: z.string().max(2000),
            }),
          )
          .max(12),
      })
      .parse(req.body);
    const [claim] = await db.all(
      "SELECT cl.* FROM claims cl JOIN conversations c ON c.id=cl.conversation_id WHERE cl.id=? AND c.family_id=?",
      [uuid.parse(req.params.id), res.locals.familyId],
    );
    if (!claim) return res.sendStatus(404);
    const relations = await db.all(
      "SELECT id,type FROM audio_relationship_assertions WHERE family_id=? AND claim_id=?",
      [res.locals.familyId, claim.id],
    );
    const relation = relations.length === 1 ? relations[0] : null;
    const result = await reviewClaim({
      statement: claim.statement,
      quote: claim.quote,
      relationshipType: relation?.type || null,
      ...input,
    });
    res.json({
      ...result,
      relationshipId: relation?.id || null,
      originalStatement: claim.statement,
    });
  });
  app.post("/claims/:id/review/apply", async (req, res) => {
    const input = z
      .object({
        originalStatement: z.string().min(1).max(2000),
        statement: z.string().trim().min(1).max(2000),
        relationshipId: z.string().uuid().nullable(),
        relationshipType: z.string().trim().min(1).max(100).nullable(),
      })
      .parse(req.body);
    const claimId = uuid.parse(req.params.id);
    const family = res.locals.familyId;
    const result = await db.transaction(async (tx) => journal(tx, res.locals.familyId, res.locals.userId, "review", "Revisión de la afirmación y sus vínculos", async () => {
      const [claim] = await tx.all(
        "SELECT cl.* FROM claims cl JOIN conversations c ON c.id=cl.conversation_id WHERE cl.id=? AND c.family_id=?",
        [claimId, family],
      );
      if (!claim) return "missing";
      if (
        claim.statement !== input.originalStatement ||
        claim.certainty === "confirmed"
      )
        return "changed";
      if (input.relationshipType) {
        if (!input.relationshipId) return "changed";
        const relations = await tx.all(
          "SELECT id,anchor_id,person_a,person_b FROM audio_relationship_assertions WHERE id=? AND claim_id=? AND family_id=?",
          [input.relationshipId, claimId, family],
        );
        if (relations.length !== 1) return "changed";
        const known = (await recordedRelations(tx, family)).filter((r) => r.id !== input.relationshipId);
        const reason = familyLinkError(known, { fromId: relations[0].person_a, toId: relations[0].person_b, type: input.relationshipType });
        if (reason) return { reason };
        const table = relations[0].id === relations[0].anchor_id ? "relationships" : "audio_relationship_citations";
        await tx.all(`UPDATE ${table} SET type=? WHERE id=? AND claim_id=?`,
          [input.relationshipType, input.relationshipId, claimId]);
      }
      await tx.all(
        "UPDATE claims SET statement=?,certainty='confirmed' WHERE id=?",
        [input.statement, claimId],
      );
      return "ok";
    }));
    if (typeof result === "object") return res.status(409).json({ error: result.reason });
    if (result === "missing") return res.sendStatus(404);
    if (result === "changed")
      return res
        .status(409)
        .json({ error: "El dato cambió. Actualízalo antes de continuar." });
    res.json({ ok: true });
  });
  app.patch("/claims/:id", async (req, res) => {
    const input = z
      .object({
        certainty: certaintySchema.optional(),
        statement: z.string().trim().min(1).max(2000).optional(),
        quote: z.string().trim().min(1).max(2000).optional(),
        originalQuote: z.string().min(1).max(2000).optional(),
        originalStatement: z.string().min(1).max(2000).optional(),
        replaceThroughout: z
          .object({
            from: z.string().min(1).max(200),
            to: z.string().min(1).max(200),
          })
          .optional(),
      })
      .refine(
        (value) =>
          value.certainty !== undefined ||
          value.statement !== undefined ||
          value.quote !== undefined,
      )
      .parse(req.body);
    const result = await db.transaction(async (tx) => journal(tx, res.locals.familyId, res.locals.userId, "claim", "Edición o confirmación de una afirmación", async () => {
      const [claim] = await tx.all(
        "SELECT cl.* FROM claims cl JOIN conversations c ON c.id=cl.conversation_id WHERE cl.id=? AND c.family_id=?",
        [req.params.id, res.locals.familyId],
      );
      if (!claim) return "missing";
      if (
        (input.originalQuote !== undefined &&
          claim.quote !== input.originalQuote) ||
        (input.originalStatement !== undefined &&
          claim.statement !== input.originalStatement)
      )
        return "changed";
      if (input.replaceThroughout) return "previewRequired";
      const quoteChanged =
        input.quote !== undefined && input.quote !== claim.quote;
      const statementChanged =
        input.statement !== undefined && input.statement !== claim.statement;
      if (quoteChanged) {
        const [segment] = await tx.all(
          "SELECT text FROM segments WHERE id=? AND conversation_id=?",
          [claim.segment_id, claim.conversation_id],
        );
        if (!segment) return "missing";
        const start = segment.text.indexOf(claim.quote);
        if (start < 0 || segment.text.indexOf(claim.quote, start + 1) !== -1)
          return "ambiguous";
        const updatedText =
          segment.text.slice(0, start) +
          input.quote +
          segment.text.slice(start + claim.quote.length);
        const related = await tx.all(
          "SELECT id,quote FROM claims WHERE segment_id=? AND id<>?",
          [claim.segment_id, claim.id],
        );
        // Keep every other quotation grounded in its segment; identical citations
        // refer to the same passage and are updated together.
        if (
          related.some(
            (other) =>
              other.quote !== claim.quote && !updatedText.includes(other.quote),
          )
        )
          return "overlap";
        await tx.all("UPDATE segments SET text=? WHERE id=?", [
          updatedText,
          claim.segment_id,
        ]);
        await tx.all(
          "UPDATE claims SET quote=?,certainty='pending' WHERE segment_id=? AND quote=?",
          [input.quote, claim.segment_id, claim.quote],
        );
      }
      await tx.all(
        "UPDATE claims SET certainty=?,statement=?,quote=? WHERE id=?",
        [
          input.certainty ??
            (quoteChanged || statementChanged ? "pending" : claim.certainty),
          input.statement ?? claim.statement,
          input.quote ?? claim.quote,
          claim.id,
        ],
      );
      return "ok";
    }));
    if (result === "missing") return res.sendStatus(404);
    if (result === "changed")
      return res.status(409).json({
        error: "El texto ha cambiado. Actualiza la página antes de guardarlo.",
      });
    if (result === "previewRequired")
      return res.status(409).json({error:"Actualiza la aplicación para revisar el alcance antes de corregir."});
    if (result === "ambiguous")
      return res.status(409).json({
        error:
          "No se puede identificar la cita de forma única en la transcripción.",
      });
    if (result === "overlap")
      return res.status(409).json({
        error:
          "Esta cita se solapa con otra cita. Corrige primero la transcripción desde el recuerdo.",
      });
    res.json({ ok: true });
  });
  app.post("/people/:id/merge", async (req, res) => {
    await mergePeople(
      db,
      res.locals.familyId,
      uuid.parse(req.params.id),
      uuid.parse(req.body.targetId),
    );
    res.json({ ok: true });
  });
  app.post("/conversations/:id/pending-people/:personId/resolve", async (req, res) => {
    const conversationId = uuid.parse(req.params.id);
    const personId = uuid.parse(req.params.personId);
    const input = z.discriminatedUnion("action", [z.object({ action: z.literal("existing"), targetId: z.uuid() }), z.object({ action: z.literal("new") })]).parse(req.body);
    const [pending] = await db.all("SELECT p.id FROM conversation_pending_people cpp JOIN people p ON p.id=cpp.person_id JOIN conversations c ON c.id=cpp.conversation_id WHERE cpp.person_id=? AND cpp.conversation_id=? AND c.family_id=? AND p.family_id=?", [personId, conversationId, res.locals.familyId, res.locals.familyId]);
    if (!pending) return res.sendStatus(404);
    if (input.action === "new") {
      await db.transaction(async (tx) => {
        await lockFamily(tx, res.locals.familyId);
        const known = await recordedRelations(tx, res.locals.familyId);
        for (const link of await recordedRelations(tx, res.locals.familyId, true)) {
          if (link.fromId !== personId && link.toId !== personId) continue;
          const reason = familyLinkError(known, link);
          if (reason) throw new FamilyConflict(reason);
          known.push(link);
        }
        await tx.all("UPDATE people SET candidate_ids='[]' WHERE id=? AND family_id=?", [personId, res.locals.familyId]);
        await tx.all("DELETE FROM conversation_pending_people WHERE person_id=? AND conversation_id=?", [personId, conversationId]);
      });
    } else {
      const target = (await library(db, res.locals.familyId)).people.find((person) => person.id === input.targetId);
      if (!target || target.id === personId) return res.sendStatus(404);
      try { await mergePeople(db, res.locals.familyId, personId, input.targetId); }
      catch (error) { if (error instanceof FamilyConflict) return res.status(409).json({ error: error.message }); throw error; }
    }
    res.json({ ok: true });
  });
  app.post("/people/:id/distinct", async (req, res) => {
    const result = await db.all(
      "UPDATE people SET candidate_ids='[]' WHERE id=? AND family_id=? RETURNING id",
      [uuid.parse(req.params.id), res.locals.familyId],
    );
    if (!result.length) return res.sendStatus(404);
    res.json({ ok: true });
  });
  app.use(
    (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
      const denied=quotaError(error);
      if(denied){
        res.set("Retry-After",String(Math.max(1,Math.ceil((denied.retryAt-Date.now())/1000))));
        return res.status(denied.duplicate?409:429).json({code:denied.duplicate?"AI_DUPLICATE":"AI_QUOTA",error:denied.message,retryAt:new Date(denied.retryAt).toISOString()});
      }
      if (_req.path === "/library" || (_req.path === "/library/sync" && !(error instanceof z.ZodError || error instanceof SyntaxError))) {
        const code = error instanceof Error && "code" in error ? String(error.code) : "";
        const schema = code === "42P01" || code === "42703";
        console.error(_req.method + " " + _req.path, schema ? code : "INTERNAL");
        if (schema) return res.status(503).json({
          code: "SCHEMA_MISSING",
          error: "El servidor necesita una actualización de la base de datos.",
        });
        return res.status(500).json({ error: "No se pudo cargar la biblioteca." });
      }
      if (error instanceof FamilyConflict) return res.status(409).json({ error: error.message });
      if (error instanceof z.ZodError || error instanceof SyntaxError)
        return res
          .status(400)
          .json({ error: "Los datos enviados no son válidos" });
      if (error instanceof multer.MulterError)
        return res.status(413).json({
          error:
            "Archivo demasiado grande o demasiados archivos (documentos: 20 MB; audio: 100 MB)",
        });
      if (error instanceof Error && /^ElevenLabs rechazó la voz \(\d{3}\)$/.test(error.message))
        return res.status(502).json({ error: `${error.message}. Comprueba el permiso Text to Speech, la voz y los créditos.` });
      console.error("Error interno del API (detalles privados omitidos).");
      res.status(500).json({ error: "No se pudo completar la operación" });
    },
  );
  return app;
}

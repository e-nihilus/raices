import { randomBytes, randomInt } from "node:crypto";
import type { Express, Response, Request } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { Sql } from "./db.ts";
import {
  createAccount,
  createSession,
  hashPassword,
  hashToken,
  publicUser,
  verifyPassword,
} from "./auth.ts";

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8).max(200);
const code = z.string().regex(/^\d{8}$/);
const ttl = 600000;
const limit = () =>
  rateLimit({
    windowMs: 60000,
    limit: 10,
    message: { error: "Demasiados intentos. Espera un minuto." },
  });
type Purpose = "register" | "recover" | "link";
const key = (purpose: Purpose, address: string, id?: string) =>
  hashToken([purpose, address, id ?? ""].join(":"));
const invalid = (res: Response) =>
  res.status(400).json({
    error: "Código incorrecto o caducado. Solicita otro si lo necesitas.",
  });
const conflict = (res: Response) =>
  res.status(409).json({
    error:
      "No se puede asociar esta dirección. Si ya tienes cuenta, inicia sesión con tu correo.",
  });

async function send(address: string, purpose: Purpose, otp: string) {
  const subject = {
    register: "Confirma tu correo para crear tu cuenta",
    recover: "Restablece tu contraseña",
    link: "Vincula tu correo",
  }[purpose];
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.AUTH_EMAIL_FROM,
      to: [address],
      subject: "Origins · " + subject,
      text:
        subject +
        " en Origins con este código de un solo uso: " +
        otp +
        ". Caduca en 10 minutos. No lo compartas con nadie. Si no lo has pedido, ignora el mensaje.",
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error("mail");
}
async function issue(
  db: Sql,
  res: Response,
  address: string,
  purpose: Purpose,
  owner?: string,
) {
  if (!process.env.RESEND_API_KEY || !process.env.AUTH_EMAIL_FROM)
    return res
      .status(503)
      .json({ error: "El envío de correo todavía no está configurado." });
  const [existing] = await db.all(
    "SELECT user_id FROM account_identities WHERE email=?",
    [address],
  );
  const id = owner ?? (purpose === "recover" ? existing?.user_id : undefined);
  const challenge = key(purpose, address, id);
  const now = Date.now(),
    otp = String(randomInt(100000000)).padStart(8, "0");
  const digest = await hashPassword(otp);
  await db.all("DELETE FROM email_challenges WHERE issued_at<?", [now - ttl]);
  const canSend = purpose === "recover" ? !!existing : !existing;
  const inserted =
    canSend &&
    (await db.all(
      "INSERT INTO email_challenges(challenge,user_id,digest,issued_at) VALUES(?,?,?,?) ON CONFLICT(challenge) DO UPDATE SET digest=excluded.digest,issued_at=excluded.issued_at,attempts=0 WHERE email_challenges.issued_at<? RETURNING challenge",
      [challenge, id ?? null, digest, now, now - 60000],
    ));
  if (inserted && inserted.length) {
    const delivery = send(address, purpose, otp).catch(async () => {
      console.error("No se pudo entregar el correo de Origins");
      await db.all(
        "DELETE FROM email_challenges WHERE challenge=? AND digest=?",
        [challenge, digest],
      );
      return false;
    });
    // Do not expose membership via the response or the provider's latency.
    if (purpose === "recover") void delivery.catch(() => {});
    else if ((await delivery) === false)
      return res
        .status(502)
        .json({ error: "No se pudo enviar el correo. Inténtalo más tarde." });
  }
  return res.json({ ok: true });
}
async function consume(tx: Sql, challenge: string, otp: string) {
  const [row] = await tx.all(
    "UPDATE email_challenges SET attempts=attempts+1 WHERE challenge=? AND attempts<5 AND issued_at>? RETURNING digest",
    [challenge, Date.now() - ttl],
  );
  if (!row || !(await verifyPassword(otp, row.digest))) return false;
  await tx.all("DELETE FROM email_challenges WHERE challenge=?", [challenge]);
  return true;
}
async function signup(
  db: Sql,
  res: Response,
  req: Request,
  address: string,
  secret: string,
  google?: string,
) {
  // Alias is public in family invitations. Never derive it from a private email.
  const name = "origins_" + randomBytes(6).toString("hex");
  try {
    const user = await createAccount(db, name, secret, {
      email: address,
      google,
    });
    if (!user) return conflict(res);
    const token = await createSession(db, user.id, req.get("user-agent"));
    return res.status(201).json({ user, token });
  } catch (e) {
    if (
      e instanceof Error &&
      (("code" in e && e.code === "23505") ||
        e.message.includes("UNIQUE constraint"))
    )
      return conflict(res);
    throw e;
  }
}
export const googleReady = () =>
  process.env.GOOGLE_AUTH_ENABLED === "true" &&
  !!(
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_REDIRECT_URI
  );
const state = z.string().regex(/^(web|native)-[a-f0-9-]{36}$/);
const googleInput = z.object({
  code: z.string().min(1).max(2048),
  verifier: z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),
});
async function googleIdentity(body: unknown) {
  const input = googleInput.parse(body);
  if (!googleReady()) return null;
  try {
    const token = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: process.env.GOOGLE_REDIRECT_URI!,
        grant_type: "authorization_code",
        code: input.code,
        code_verifier: input.verifier,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!token.ok) return null;
    const { access_token } = await token.json();
    if (!access_token) return null;
    const info = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { authorization: "Bearer " + access_token },
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!info.ok) return null;
    return z
      .object({
        email,
        sub: z.string().min(1).max(255),
        email_verified: z.literal(true),
      })
      .parse(await info.json());
  } catch {
    return null;
  }
}
const badGoogle = (res: Response) =>
  res.status(400).json({
    error: "No se pudo verificar tu cuenta de Google. Vuelve a intentarlo.",
  });
export function identityRoutes(app: Express, db: Sql) {
  app.get("/auth/options", (_, res) => res.json({ google: googleReady() }));
  app.post("/auth/email", limit(), async (req, res) => {
    const input = z
      .object({ email, purpose: z.enum(["register", "recover"]) })
      .parse(req.body);
    return issue(db, res, input.email, input.purpose);
  });
  app.post("/auth/register", limit(), async (req, res) => {
    const input = z.object({ email, password, code }).parse(req.body);
    if (
      !(await db.transaction((tx) =>
        consume(tx, key("register", input.email), input.code),
      ))
    )
      return invalid(res);
    return signup(db, res, req, input.email, input.password);
  });
  app.post("/auth/recover", limit(), async (req, res) => {
    const input = z
      .object({ email, newPassword: password, code })
      .parse(req.body);
    const ok = await db.transaction(async (tx) => {
      const [row] = await tx.all(
        "SELECT u.id FROM app_users u JOIN account_identities i ON i.user_id=u.id WHERE i.email=?" +
          (process.env.DATABASE_URL ? " FOR UPDATE OF u" : ""),
        [input.email],
      );
      if (
        !row ||
        !(await consume(tx, key("recover", input.email, row.id), input.code))
      )
        return false;
      await tx.all("UPDATE app_users SET password_hash=? WHERE id=?", [
        await hashPassword(input.newPassword),
        row.id,
      ]);
      await tx.all("DELETE FROM app_sessions WHERE user_id=?", [row.id]);
      await tx.all("DELETE FROM account_recovery WHERE user_id=?", [row.id]);
      return true;
    });
    return ok ? res.json({ ok: true }) : invalid(res);
  });
  app.use("/auth/google", (_req, res, next) => {
    if (!googleReady()) return res.sendStatus(404);
    next();
  });
  app.get("/auth/google/start", limit(), (req, res) => {
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      redirect_uri: process.env.GOOGLE_REDIRECT_URI!,
      scope: "openid email",
      response_type: "code",
      prompt: "select_account",
      state: state.parse(req.query.state),
      code_challenge: z
        .string()
        .regex(/^[A-Za-z0-9_-]{43}$/)
        .parse(req.query.challenge),
      code_challenge_method: "S256",
    });
    res.redirect("https://accounts.google.com/o/oauth2/v2/auth?" + params);
  });
  app.get("/auth/google/callback", (req, res) => {
    const value = state.parse(req.query.state);
    const redirect = value.startsWith("native-")
      ? "raices://oauth"
      : new URL(
          (process.env.ALLOWED_ORIGINS || "http://localhost:8081").split(
            ",",
          )[0],
        ).origin + "/";
    const params = new URLSearchParams({
      state: value,
      code: typeof req.query.code === "string" ? req.query.code : "",
    });
    res.set("Cache-Control", "no-store").redirect(redirect + "#" + params);
  });
  app.post("/auth/google", limit(), async (req, res) => {
    const identity = await googleIdentity(req.body);
    if (!identity) return badGoogle(res);
    const [user] = await db.all(
      "SELECT u.*,i.email FROM app_users u JOIN account_identities i ON i.user_id=u.id WHERE i.google_sub=?",
      [identity.sub],
    );
    if (!user) return signup(db, res, req, identity.email, "", identity.sub);
    if (user.email !== identity.email) return conflict(res);
    const token = await createSession(
      db,
      user.id,
      req.get("user-agent"),
      user.password_hash,
    );
    res.json({ user: publicUser(user), token });
  });
}
export function linkRoutes(app: Express, db: Sql) {
  app.post("/security/link", limit(), async (req, res) => {
    if (req.body?.action === "google" && !googleReady())
      return res.sendStatus(404);
    const id = res.locals.userId;
    const input = z
      .discriminatedUnion("action", [
        z.object({ action: z.literal("send"), email, password }),
        z.object({ action: z.literal("verify"), email, password, code }),
        googleInput.extend({ action: z.literal("google"), password }),
      ])
      .parse(req.body);
    const [account] = await db.all(
      "SELECT password_hash FROM app_users WHERE id=?",
      [id],
    );
    if (
      !account ||
      !(await verifyPassword(input.password, account.password_hash))
    )
      return res.status(400).json({ error: "Comprueba tu contraseña actual." });
    if (input.action === "send") return issue(db, res, input.email, "link", id);
    const google =
      input.action === "google" ? await googleIdentity(input) : null;
    if (input.action === "google" && !google) return badGoogle(res);
    const result = await db
      .transaction(async (tx) => {
        const [active] = await tx.all(
          "SELECT u.id FROM app_users u JOIN app_sessions s ON s.user_id=u.id WHERE u.id=? AND u.password_hash=? AND s.token_hash=? AND s.expires_at>?" +
            (process.env.DATABASE_URL ? " FOR UPDATE OF u" : ""),
          [
            id,
            account.password_hash,
            hashToken(req.get("authorization")!.slice(7)),
            new Date().toISOString(),
          ],
        );
        if (!active) return false;
        if (input.action === "verify") {
          if (!(await consume(tx, key("link", input.email, id), input.code)))
            return false;
          const rows = await tx.all(
            "INSERT INTO account_identities(user_id,email) VALUES(?,?) ON CONFLICT DO NOTHING RETURNING user_id",
            [id, input.email],
          );
          return !!rows.length;
        }
        const rows = await tx.all(
          "UPDATE account_identities SET google_sub=? WHERE user_id=? AND email=? AND google_sub IS NULL RETURNING user_id",
          [google!.sub, id, google!.email],
        );
        return !!rows.length;
      })
      .catch((e) => {
        if (e.code === "23505" || e.message.includes("UNIQUE constraint"))
          return false;
        throw e;
      });
    if (!result) return google ? conflict(res) : invalid(res);
    res.json({ ok: true });
  });
}

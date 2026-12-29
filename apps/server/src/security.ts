import { randomUUID } from "node:crypto";
import { googleReady } from "./identity.ts";
import type { Express, Request } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { Sql } from "./db.ts";
import { hashPassword, hashToken, verifyPassword } from "./auth.ts";
import { eraseAccount } from "./account-deletion.ts";

const password = z.string().min(8).max(200);
const sessionId = (hash: string) => hashToken("session:" + hash);
const currentHash = (req: Request) =>
  hashToken(req.get("authorization")?.replace(/^Bearer /, "") ?? "");
async function lockAccount(tx: Sql, id: string) {
  const [row] = await tx.all(
    "SELECT username,password_hash FROM app_users WHERE id=?" +
      (process.env.DATABASE_URL ? " FOR UPDATE" : ""),
    [id],
  );
  return row;
}
const limited = () =>
  rateLimit({
    windowMs: 60000,
    limit: 8,
    message: { error: "Demasiados intentos. Espera un minuto." },
  });
export function securityRoutes(app: Express, db: Sql) {
  app.use("/security", (_req, res, next) => {
    if (!res.locals.account) return res.sendStatus(403);
    res.set("Cache-Control", "no-store");
    next();
  });
  app.post("/security/deletion-receipt", async (_req, res) => {
    const user = res.locals.userId;
    const [row] = await db.all(
      `INSERT INTO deletion_receipts(receipt,user_id) VALUES(?,?)
       ON CONFLICT(user_id) DO UPDATE SET user_id=excluded.user_id RETURNING receipt`,
      [randomUUID(), user],
    );
    res.json({ user, receipt: row.receipt });
  });
  app.get("/security", async (req, res) => {
    const id = res.locals.userId;
    const rows = await db.all(
      `SELECT s.token_hash,s.expires_at,a.device,a.last_seen FROM app_sessions s LEFT JOIN session_activity a ON a.token_hash=s.token_hash
  WHERE s.user_id=? AND s.expires_at>? ORDER BY s.expires_at DESC`,
      [id, new Date().toISOString()],
    );
    const [identity] = await db.all(
      "SELECT i.email,i.google_sub,u.password_hash FROM app_users u LEFT JOIN account_identities i ON u.id=i.user_id WHERE u.id=?",
      [id],
    );
    res.json({
      email: identity?.email ?? null,
      google: googleReady() && Boolean(identity?.google_sub),
      googleReady: googleReady(),
      hasPassword: identity?.password_hash !== "google",
      sessions: rows.map((r) => ({
        id: sessionId(r.token_hash),
        current: r.token_hash === currentHash(req),
        device: r.device ?? "Dispositivo anterior",
        lastSeen: r.last_seen ?? null,
        expires: r.expires_at,
      })),
    });
  });
  app.post("/security/sessions/revoke", async (req, res) => {
    const { id } = z
      .object({
        id: z.union([z.literal("all"), z.string().regex(/^[a-f0-9]{64}$/)]),
      })
      .parse(req.body);
    const user = res.locals.userId;
    if (id === "all") {
      await db.all("DELETE FROM app_sessions WHERE user_id=?", [user]);
    } else {
      const rows = await db.all(
        "SELECT token_hash FROM app_sessions WHERE user_id=?",
        [user],
      );
      const target = rows.find(
        (r) =>
          sessionId(r.token_hash) === id && r.token_hash !== currentHash(req),
      );
      if (!target) return res.sendStatus(404);
      await db.all(
        "DELETE FROM app_sessions WHERE user_id=? AND token_hash=?",
        [user, target.token_hash],
      );
    }
    res.json({ ok: true });
  });
  const input = z.discriminatedUnion("action", [
    z.object({
      action: z.literal("password"),
      password,
      newPassword: password,
    }),
    z.object({
      action: z.literal("delete"),
      password,
      confirmation: z.literal("ELIMINAR"),
      username: z.string().trim().min(3).max(40),
    }),
  ]);
  app.post("/security/change", limited(), async (req, res) => {
    const change = input.parse(req.body);
    const id = res.locals.userId;
    const result = await db.transaction(async (tx) => {
      const account = await lockAccount(tx, id);
      const [active] = await tx.all(
        "SELECT 1 FROM app_sessions WHERE user_id=? AND token_hash=? AND expires_at>?",
        [id, currentHash(req), new Date().toISOString()],
      );
      if (
        !account ||
        !active ||
        !(await verifyPassword(change.password, account.password_hash))
      )
        return { error: "Comprueba tu contraseña actual." };
      if (change.action === "delete") {
        if (change.username !== account.username)
          return { error: "Escribe tu nombre de usuario exacto." };
        await eraseAccount(tx, id);
      } else if (change.action === "password") {
        if (change.newPassword === change.password)
          return { error: "Elige una contraseña distinta." };
        await tx.all("UPDATE app_users SET password_hash=? WHERE id=?", [
          await hashPassword(change.newPassword),
          id,
        ]);
        await tx.all("DELETE FROM app_sessions WHERE user_id=?", [id]);
        await tx.all("DELETE FROM account_recovery WHERE user_id=?", [id]);
        await tx.all("DELETE FROM email_challenges WHERE user_id=?", [id]);
      }
      return { ok: true };
    });
    res.status("error" in result ? 400 : 200).json(result);
  });
}

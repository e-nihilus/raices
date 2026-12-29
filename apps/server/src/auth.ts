import {
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import type { Sql } from "./db.ts";

const scrypt = promisify(scryptCallback);
const SESSION_DAYS = 30;
export const usernameKey = (username: string) =>
  username.trim().normalize("NFKC").toLowerCase();
export const publicUser = (user: Record<string, unknown>) => ({
  id: String(user.id),
  username: String(user.username),
});
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt:${salt}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [algorithm, salt, expectedHex] = stored.split(":");
  if (algorithm !== "scrypt" || !salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, "hex");
  if (expected.length !== 64) return false;
  const actual = (await scrypt(password, salt, 64)) as Buffer;
  return timingSafeEqual(actual, expected);
}

export async function createAccount(
  db: Sql,
  username: string,
  password: string,
  identity?: { email: string; google?: string },
) {
  const id = randomUUID();
  const familyId = randomUUID();
  const passwordHash = identity?.google
    ? "google"
    : await hashPassword(password);
  const createdAt = new Date().toISOString();
  return db.transaction(async (tx) => {
    const inserted = await tx.all(
      "INSERT INTO app_users(id,username,username_key,password_hash,created_at) VALUES(?,?,?,?,?) ON CONFLICT(username_key) DO NOTHING RETURNING id",
      [id, username.trim(), usernameKey(username), passwordHash, createdAt],
    );
    if (!inserted.length) return null;
    if (identity)
      await tx.all(
        "INSERT INTO account_identities(user_id,email,google_sub) VALUES(?,?,?)",
        [id, identity.email, identity.google ?? null],
      );
    await tx.all("INSERT INTO families(id,name,created_at) VALUES(?,?,?)", [
      familyId,
      "Mi familia",
      createdAt,
    ]);
    await tx.all(
      "INSERT INTO app_family_members(family_id,user_id) VALUES(?,?)",
      [familyId, id],
    );
    return { id, username: username.trim() };
  });
}

export function deviceName(agent = "") {
  const os = /Android/i.test(agent)
    ? "Android"
    : /iPhone|iPad/i.test(agent)
      ? "iOS"
      : /Windows/i.test(agent)
        ? "Windows"
        : /Macintosh/i.test(agent)
          ? "macOS"
          : /Linux/i.test(agent)
            ? "Linux"
            : "";
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Firefox|FxiOS/.test(agent)
      ? "Firefox"
      : /Chrome|CriOS/.test(agent)
        ? "Chrome"
        : /Safari/.test(agent)
          ? "Safari"
          : "Origins";
  return [browser, os].filter(Boolean).join(" · ");
}

// The client can derive this one-purpose credential offline.
export const revocationProof = (token: string) => hashToken("origins-logout-v1:" + token);
async function registerRevocation(db:Sql,token:string){
  await db.all(`INSERT INTO session_revocations(token_hash,proof_hash)
    SELECT token_hash,? FROM app_sessions WHERE token_hash=? ON CONFLICT(token_hash) DO NOTHING`,
    [hashToken(revocationProof(token)),hashToken(token)]);
}
export async function revokeWithProof(db: Sql, proof: string) {
  await db.all("DELETE FROM app_sessions WHERE token_hash=(SELECT token_hash FROM session_revocations WHERE proof_hash=?)",[hashToken(proof)]);
}

export async function createSession(
  db: Sql,
  userId: string,
  agent?: string,
  expectedHash?: string,
) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(
    Date.now() + SESSION_DAYS * 86400_000,
  ).toISOString();
  return db.transaction(async (tx) => {
    const [account] = await tx.all(
      "SELECT password_hash FROM app_users WHERE id=?" +
        (process.env.DATABASE_URL ? " FOR UPDATE" : ""),
      [userId],
    );
    if (!account || (expectedHash && account.password_hash !== expectedHash))
      throw new Error("Credenciales modificadas");
    const now = new Date().toISOString();
    await tx.all("DELETE FROM app_sessions WHERE user_id=? AND expires_at<=?", [
      userId,
      now,
    ]);
    await tx.all(
      "INSERT INTO app_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)",
      [hashToken(token), userId, expiresAt],
    );
    await tx.all(
      "INSERT INTO session_activity(token_hash,device,last_seen) VALUES(?,?,?)",
      [hashToken(token), deviceName(agent), now],
    );
    await registerRevocation(tx,token);
    return token;
  });
}

export async function sessionUser(db: Sql, token: string, agent?: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const digest = hashToken(token),
    now = new Date().toISOString();
  const [user] = await db.all(
    "SELECT u.id,u.username,a.last_seen,r.token_hash AS registered FROM app_sessions s LEFT JOIN session_revocations r ON r.token_hash=s.token_hash JOIN app_users u ON u.id=s.user_id LEFT JOIN session_activity a ON a.token_hash=s.token_hash WHERE s.token_hash=? AND s.expires_at>?",
    [digest, now],
  );
  if (
    user &&
    (!user.last_seen || Date.now() - Date.parse(user.last_seen) > 60000)
  ) {
    await db.all(
      "INSERT INTO session_activity(token_hash,device,last_seen) SELECT token_hash,?,? FROM app_sessions WHERE token_hash=? ON CONFLICT(token_hash) DO UPDATE SET last_seen=excluded.last_seen",
      [deviceName(agent), now, digest],
    );
  }
  if(user && !user.registered)await registerRevocation(db,token);
  return user ? publicUser(user) : null;
}

export async function revokeSession(db: Sql, token: string) {
  if (/^[A-Za-z0-9_-]{43}$/.test(token))
    await db.all("DELETE FROM app_sessions WHERE token_hash=?", [
      hashToken(token),
    ]);
}

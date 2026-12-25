import {preferenceRoutes} from "./preferences.ts";
import type { Express } from "express";
import multer from "multer";
import sharp from "sharp";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import type { Sql } from "./db.ts";
import { connectedAccounts } from "./shared-tree.ts";

const photo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 0 },
});
export function accountSettings(app: Express, db: Sql) {
  preferenceRoutes(app,db);
  app.get("/profile/avatar", async (_req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const [row] = await db.all(
      "SELECT jpeg FROM account_avatars WHERE user_id=?",
      [res.locals.userId],
    );
    res
      .set("Cache-Control", "private, no-store")
      .json({ jpeg: row?.jpeg ?? null });
  });
  app.put(
    "/profile/avatar",
    rateLimit({ windowMs: 60000, limit: 10 }),
    photo.single("photo"),
    async (req, res) => {
      if (!res.locals.account) return res.sendStatus(403);
      const bytes = req.file?.buffer;
      if (
        !bytes ||
        !(
          bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ||
          bytes
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        )
      )
        return res.status(400).json({ error: "Elige una imagen JPG o PNG." });
      let jpeg: string;
      try {
        jpeg = (
          await sharp(bytes, { limitInputPixels: 50000000 })
            .rotate()
            .resize(320, 320, { fit: "cover" })
            .jpeg({ quality: 82 })
            .toBuffer()
        ).toString("base64");
      } catch {
        return res
          .status(400)
          .json({
            error:
              "No se pudo leer la imagen. Prueba otra foto de hasta 50 megapíxeles.",
          });
      }
      await db.all(
        "INSERT INTO account_avatars(user_id,jpeg) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET jpeg=excluded.jpeg",
        [res.locals.userId, jpeg],
      );
      res.json({ jpeg });
    },
  );
  app.delete("/profile/avatar", async (_req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    await db.all("DELETE FROM account_avatars WHERE user_id=?", [
      res.locals.userId,
    ]);
    res.json({ jpeg: null });
  });
  app.patch("/profile/visibility", async (req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const { discoverable } = z
      .object({ discoverable: z.boolean() })
      .parse(req.body);
    const rows = await db.all(
      "UPDATE account_profiles SET discoverable=? WHERE user_id=? RETURNING user_id",
      [Number(discoverable), res.locals.userId],
    );
    if (!rows.length)
      return res
        .status(409)
        .json({ error: "Completa tu perfil antes de activar la búsqueda." });
    res.json({ discoverable });
  });
  app.get("/family-links/network", async (_req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const me = res.locals.userId;
    const ids = await connectedAccounts(db, me);
    ids.delete(me);
    const accounts: string[] = [];
    const list = [...ids];
    for (let i = 0; i < list.length; i += 400) {
      const chunk = list.slice(i, i + 400);
      const rows = await db.all(
        "SELECT username FROM app_users WHERE id IN (" +
          chunk.map(() => "?").join(",") +
          ")",
        chunk,
      );
      accounts.push(...rows.map((r) => r.username));
    }
    res.json({ accounts: accounts.sort() });
  });
  app.post("/family-links/:id/revoke", async (req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const id = z.uuid().parse(req.params.id),
      me = res.locals.userId;
    const { status } = z
      .object({ status: z.enum(["accepted", "pending"]) })
      .parse(req.body);
    const rows = await db.all(
      "UPDATE family_link_requests SET status='revoked' WHERE id=? AND status=? AND (sender_id=? OR (recipient_id=? AND status='accepted')) RETURNING id",
      [id, status, me, me],
    );
    if (!rows.length)
      return res
        .status(409)
        .json({
          error: "La conexión ya no está disponible. Actualiza la lista.",
        });
    res.json({ ok: true });
  });
}

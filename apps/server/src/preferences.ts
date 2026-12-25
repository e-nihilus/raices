import type { Express } from "express";
import {
  defaultPreferences,
  preferencesSchema,
  type Preferences,
} from "@raices/shared";
import type { Sql, Row } from "./db.ts";
const columns: Record<keyof Preferences, string> = {
  recordingMode: "recording_mode",
  silenceSeconds: "silence_seconds",
  autoSend: "auto_send",
  summaryStyle: "summary_style",
  treeView: "tree_view",
  inferredNames: "inferred_names",
  kinshipLabels: "kinship_labels",
};
export function decodePreferences(row?: Row): Preferences {
  if (!row) return defaultPreferences;
  return preferencesSchema.parse({
    recordingMode: row.recording_mode,
    silenceSeconds: row.silence_seconds,
    autoSend: !!row.auto_send,
    summaryStyle: row.summary_style,
    treeView: row.tree_view,
    inferredNames: !!row.inferred_names,
    kinshipLabels: !!row.kinship_labels,
  });
}
export function preferenceRoutes(app: Express, db: Sql) {
  app.use("/preferences", (_req, res, next) => {
    if (!res.locals.account) return res.sendStatus(403);
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.get("/preferences", async (_req, res) => {
    const [row] = await db.all(
      "SELECT * FROM account_preferences WHERE user_id=?",
      [res.locals.userId],
    );
    res.json(decodePreferences(row));
  });
  app.patch("/preferences", async (req, res) => {
    const patch = preferencesSchema.partial().parse(req.body);
    const keys = Object.keys(patch) as (keyof Preferences)[];
    if (!keys.length)
      return res.status(400).json({ error: "Elige una preferencia." });
    // Update only edited fields so devices cannot overwrite unrelated preferences.
    const names = keys.map((k) => columns[k]);
    const values = keys.map((k) =>
      typeof patch[k] === "boolean" ? Number(patch[k]) : patch[k],
    );
    const [row] = await db.all(
      `INSERT INTO account_preferences(user_id,${names.join(",")}) VALUES(?,${names.map(() => "?").join(",")}) ON CONFLICT(user_id) DO UPDATE SET ${names.map((n) => n + "=excluded." + n).join(",")} RETURNING *`,
      [res.locals.userId, ...values],
    );
    res.json(decodePreferences(row));
  });
}

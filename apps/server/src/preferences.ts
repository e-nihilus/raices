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
  keepAudio: "keep_audio",
  aiConsent: "ai_consent",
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
    keepAudio: row.keep_audio !== 0,
    aiConsent: row.ai_consent === "v1" ? "v1" : "off",
    autoSend: row.ai_consent === "v1" && !!row.auto_send,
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
    if (patch.aiConsent !== undefined) {
      if (patch.autoSend)
        return res
          .status(400)
          .json({ error: "Activa el envío automático por separado." });
      patch.autoSend = false;
    }
    const keys = Object.keys(patch) as (keyof Preferences)[];
    if (!keys.length)
      return res.status(400).json({ error: "Elige una preferencia." });
    // Update only edited fields so devices cannot overwrite unrelated preferences.
    const names = keys.map((k) => columns[k]);
    const values: unknown[] = keys.map((k) =>
      typeof patch[k] === "boolean" ? Number(patch[k]) : patch[k],
    );
    if (patch.aiConsent !== undefined) {
      names.push("ai_consent_at");
      values.push(new Date().toISOString());
    }
    const row = await db.transaction(async (tx) => {
      await tx.all(
        "INSERT INTO account_preferences(user_id,auto_send) VALUES(?,0) ON CONFLICT(user_id) DO NOTHING",
        [res.locals.userId],
      );
      const guard = patch.autoSend ? " AND ai_consent='v1'" : "";
      const [saved] = await tx.all(
        "UPDATE account_preferences SET " +
          names.map((n) => n + "=?").join(",") +
          " WHERE user_id=?" +
          guard +
          " RETURNING *",
        [...values, res.locals.userId],
      );
      return saved;
    });
    if (!row)
      return res
        .status(403)
        .json({
          code: "AI_CONSENT",
          error: "Autoriza primero el análisis con IA.",
        });
    res.json(decodePreferences(row));
  });
}

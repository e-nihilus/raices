import type { Express } from "express";
import type { Sql } from "../db.ts";
import { archiveExport } from "../media.ts";
import { library } from "../store.ts";

export function exportRoutes(app: Express, db: Sql) {
  app.get("/export", async (_req, res) => {
    res.attachment("origins-recuerdos.json");
    res.json({
      ...archiveExport(
        await library(db, res.locals.familyId, res.locals.userId),
      ),
      exportedAt: new Date().toISOString(),
    });
  });
}

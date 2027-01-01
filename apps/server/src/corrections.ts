import { correctionSchema } from "@raices/shared";
import type { Express } from "express";
import { z } from "zod";
import type { Sql } from "./db.ts";

import { applyCorrection } from "./correction-apply.ts";
import { correctionHistory } from "./correction-history.ts";
import { prepareCorrection } from "./correction-plan.ts";
export { journal, redactHistory } from "./correction-history.ts";

export function correctionRoutes(app: Express, db: Sql) {
  app.post("/corrections/preview", async (req, res) => {
    const input = correctionSchema.parse(req.body);
    res.json(
      await db.transaction((tx) =>
        prepareCorrection(
          tx,
          res.locals.familyId,
          input,
          res.locals.userId,
          false,
        ),
      ),
    );
  });
  app.post("/corrections/apply", async (req, res) => {
    const { input, token, reason } = z
      .object({
        input: correctionSchema,
        token: z.string().length(64),
        reason: z.string().trim().min(1).max(400),
      })
      .parse(req.body);
    const { familyId: family, userId: author } = res.locals;
    await applyCorrection(db, family, author, input, token, reason);
    res.json({ ok: true });
  });
  app.get("/corrections/history", async (_req, res) => {
    res.json(await correctionHistory(db, res.locals.familyId));
  });
}

import type { Express } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { extract } from "./ai.ts";
import type { Sql } from "./db.ts";
import { connect, type Reasoner } from "./global-tree.ts";
import { quotaError } from "./quota.ts";
import { lockFamily } from "./store.ts";
import { analyzeFamily, type Analyzer } from "./tree-analysis.ts";
import { claimFamily, publishRebuild, queueRebuild } from "./tree-jobs.ts";
import { reviewTree } from "./tree-review.ts";
export { forgetTreeSource, queueRebuild } from "./tree-jobs.ts";
export { reviewTree } from "./tree-review.ts";

export async function processRebuild(
  db: Sql,
  analyze: Analyzer = (segments, people, links) =>
    extract(segments, people, links, "standard", undefined, true),
  reason?: Reasoner,
  verify?: Parameters<typeof connect>[4],
) {
  const run = await claimFamily(db);
  if (!run) return false;
  const { token } = run;
  const current = async () =>
    !!(
      await db.all("SELECT 1 FROM tree_rebuilds WHERE token=? LIMIT 1", [token])
    ).length;
  const heartbeat = setInterval(
    () =>
      void db
        .all(
          "UPDATE tree_rebuilds SET lease_until=? WHERE token=? AND status='running'",
          [new Date(Date.now() + 1800000).toISOString(), token],
        )
        .catch(() => {}),
    60000,
  );
  try {
    const outputs = await analyzeFamily(
      db,
      run,
      current,
      analyze,
      reason,
      verify,
    );
    if (outputs) await publishRebuild(db, run, outputs);
  } catch (error) {
    const denied = quotaError(error);
    if (denied) {
      await db.all(
        "UPDATE tree_rebuilds SET lease_until=? WHERE token=? AND status='running'",
        [new Date(denied.retryAt).toISOString(), token],
      );
      return true;
    }
    await db.all(
      "UPDATE tree_rebuilds SET status='failed',lease_until=NULL WHERE token=? AND status='running'",
      [token],
    );
  } finally {
    clearInterval(heartbeat);
  }
  return true;
}

export function rebuildRoutes(app: Express, db: Sql) {
  app.use("/tree/rebuild", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.get("/tree/rebuild", async (_req, res) => {
    res.json(await reviewTree(db, res.locals.familyId));
  });
  app.post(
    "/tree/rebuild",
    rateLimit({ windowMs: 60000, limit: 3 }),
    async (_req, res) => {
      if (!process.env.OPENAI_API_KEY)
        return res
          .status(503)
          .json({ error: "Falta configurar la IA para reconstruir el árbol." });
      await queueRebuild(db, res.locals.familyId);
      res.json(await reviewTree(db, res.locals.familyId));
    },
  );
  app.post("/tree/rebuild/review", async (req, res) => {
    const decision = z
      .strictObject({ id: z.string(), accept: z.boolean() })
      .parse(req.body);
    const family = res.locals.familyId;
    await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      await reviewTree(tx, family, decision);
    });
    res.json(await reviewTree(db, family));
  });
}

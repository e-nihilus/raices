import express from "express";
import { createApp as productionApp } from "../src/app.ts";
import type { Sql } from "../src/db.ts";
import { createAccount, createSession } from "../src/auth.ts";

// Seed pre-email accounts for integration tests without an SMTP provider.
export function createApp(db: Sql) {
  if (process.env.DATABASE_URL) throw Error("SQLite fixtures only");
  const app = express();
  app.post("/fixtures/legacy", express.json(), async (req, res) => {
    const user = await createAccount(db, req.body.username, req.body.password);
    if (!user)
      return res
        .status(409)
        .json({ error: "Ese nombre de usuario ya está seleccionado" });
    // These integration accounts exercise online features. Real accounts start opted out.
    await db.all("INSERT INTO account_preferences(user_id,ai_consent) VALUES(?,'v1')",[user.id]);
    const token = await createSession(db, user.id, req.get("user-agent"));
    res.status(201).json({ user, token });
  });
  app.use(productionApp(db));
  return app;
}

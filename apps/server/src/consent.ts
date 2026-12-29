import type { Sql } from "./db.ts";

export async function hasAiConsent(db: Sql, user: string) {
  const [row] = await db.all(
    "SELECT ai_consent FROM account_preferences WHERE user_id=?",
    [user],
  );
  return row?.ai_consent === "v1";
}

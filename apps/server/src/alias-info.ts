import { createHash } from "node:crypto";
import type { AliasInfo } from "@raices/shared";
import type { Sql } from "./db.ts";

// Key metadata by exact spelling so historical corrections cannot shift it onto another alias.
const key = (alias: string) => createHash("sha256").update(alias).digest("hex");
type Details = Record<string, AliasInfo>;
export function aliasInfo(aliases: string[], raw?: string): AliasInfo[] {
  const details: Details = JSON.parse(raw ?? "{}");
  return aliases.map((a) => details[key(a)] ?? { origin: "unknown" });
}
export async function saveAliasInfo(
  tx: Sql,
  id: string,
  aliases: string[],
  origin: AliasInfo["origin"],
  previous: string[] = [],
  confirm?: string,
  sourceId?: string,
) {
  if (!aliases.length) {
    if (previous.length)
      await tx.all("DELETE FROM person_alias_info WHERE person_id=?", [id]);
    return;
  }
  const [row] = previous.length
    ? await tx.all("SELECT details FROM person_alias_info WHERE person_id=?", [
        id,
      ])
    : [];
  const before = aliasInfo(previous, row?.details);
  const known = new Map(previous.map((a, i) => [a, before[i]]));
  const details: Details = {};
  for (const a of aliases) {
    const value = known.get(a) ?? { origin, sourceId };
    details[key(a)] = a === confirm ? { ...value, confirmed: true } : value;
  }
  await tx.all(
    "INSERT INTO person_alias_info(person_id,details) VALUES(?,?) ON CONFLICT(person_id) DO UPDATE SET details=excluded.details",
    [id, JSON.stringify(details)],
  );
}

import { hasAiConsent } from "./consent.ts";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import type { Sql } from "./db.ts";

const digest = (key: string) => createHash("sha256").update(key).digest("hex");
type Budget = { usd: number; seconds?: number };
type Context = {
  db: Sql;
  user: string;
  additionalOwners: string[];
  owner: string;
  operation: string;
  index: number;
  denied?: QuotaError;
};
const scope = new AsyncLocalStorage<Context>();
export function withQuota<T>(
  db: Sql,
  user: string,
  operation: string,
  work: () => T,
  additionalOwners: string[] = [],
) {
  return scope.run({ db, user, additionalOwners, owner: digest(user), operation, index: 0 }, work);
}
export function quotaContext() {
  return scope.getStore();
}
export class QuotaError extends Error {
  constructor(
    readonly retryAt: number,
    readonly duplicate = false,
  ) {
    super(
      duplicate
        ? "Este trabajo ya se ha enviado. Actualiza para comprobar el resultado."
        : "Límite de IA alcanzado. Vuelve a intentarlo a partir de " +
            new Date(retryAt).toISOString().slice(0, 19).replace("T", " ") +
            " UTC.",
    );
  }
}
export function quotaError(error: unknown): QuotaError | undefined {
  for (let i = 0; i < 8 && error instanceof Error; i++, error = error.cause)
    if (error instanceof QuotaError) return error;
  return scope.getStore()?.denied;
}
function number(name: string, fallback: number) {
  const n = Number(process.env["AI_" + name] ?? fallback);
  if (!Number.isFinite(n) || n <= 0) throw Error("Revisa AI_" + name);
  return n;
}
export function limits() {
  const config = {
    period: Math.round(number("PERIOD_HOURS", 24) * 3600000),
    calls: number("ACCOUNT_CALLS", 300),
    globalCalls: number("GLOBAL_CALLS", 10000),
    seconds: number("ACCOUNT_MINUTES", 180) * 60,
    parallel: number("ACCOUNT_CONCURRENCY", 4),
    globalParallel: number("GLOBAL_CONCURRENCY", 32),
    micros: Math.round(number("ACCOUNT_USD", 3) * 1e6),
    globalMicros: Math.round(number("GLOBAL_USD", 100) * 1e6),
    text: number("TEXT_RESERVE_USD", 0.05),
    live: number("LIVE_RESERVE_USD", 1),
    liveSeconds: Math.ceil(number("LIVE_RESERVE_MINUTES", 60) * 60),
  };
  for (const [key, value] of Object.entries(config)) {
    if (key === "text" || key === "live") {
      if (!Number.isSafeInteger(Math.ceil(value * 1e6)))
        throw Error("Reserva de IA inválida para " + key);
      continue;
    }
    if (!Number.isSafeInteger(value) || value < 1)
      throw Error("Límite de IA inválido para " + key);
  }
  return config;
}
const amount = (b: Budget) => [
  Math.ceil(b.usd * 1e6),
  Math.ceil(b.seconds ?? 0),
];
async function reserve(ctx: Context, operation: string, budget: Budget) {
  const { db, owner } = ctx;
  const [cost, seconds] = amount(budget);
  const l = limits();
  await db.transaction(async (tx) => {
    // SQLite takes BEGIN IMMEDIATE. Postgres serializes only the short reservation
    // transaction, never a provider call, across all API and worker replicas.
    if (process.env.DATABASE_URL)
      await tx.all("SELECT pg_advisory_xact_lock(70610308)");
    const now = Date.now(),
      period = Math.floor(now / l.period) * l.period,
      reset = period + l.period;
    await tx.all("DELETE FROM ai_reservations WHERE period<? AND lease<=?", [
      period - l.period,
      now,
    ]);
    const [existing] = await tx.all(
      "SELECT lease FROM ai_reservations WHERE operation=?",
      [operation],
    );
    if (existing) throw new QuotaError(Number(existing.lease) || reset, true);
    const [row] = await tx.all(
      `SELECT
      COUNT(*) FILTER(WHERE period=?) AS calls,
      COUNT(*) FILTER(WHERE period=? AND owner=?) AS own_calls,
      SUM(micros) FILTER(WHERE period=?) AS cost,
      SUM(micros) FILTER(WHERE period=? AND owner=?) AS own_cost,
      SUM(seconds) FILTER(WHERE period=? AND owner=?) AS own_seconds,
      COUNT(*) FILTER(WHERE lease>?) AS busy,
      COUNT(*) FILTER(WHERE lease>? AND owner=?) AS own_busy
      FROM ai_reservations WHERE period=? OR lease>?`,
      [
        period,
        period,
        owner,
        period,
        period,
        owner,
        period,
        owner,
        now,
        now,
        owner,
        period,
        now,
      ],
    );
    if (
      Number(row.busy) >= l.globalParallel ||
      Number(row.own_busy) >= l.parallel
    )
      throw new QuotaError(now + 60000);
    if (
      Number(row.calls) >= l.globalCalls ||
      Number(row.own_calls) >= l.calls ||
      Number(row.own_seconds) + seconds > l.seconds ||
      Number(row.cost) + cost > l.globalMicros ||
      Number(row.own_cost) + cost > l.micros
    )
      throw new QuotaError(reset);
    if (
      Number(row.cost) < l.globalMicros * 0.8 &&
      Number(row.cost) + cost >= l.globalMicros * 0.8
    )
      console.warn(
        "Origins: reserva de IA alcanza el 80 % del presupuesto global.",
      );
    await tx.all(
      "INSERT INTO ai_reservations(operation,owner,period,lease,micros,seconds) VALUES(?,?,?,?,?,?)",
      [operation, owner, period, now + 65 * 60000, cost, seconds],
    );
  });
}
export async function budgeted<T>(
  task: string,
  budget: Budget,
  work: () => Promise<T>,
  actual: (result: T) => Budget | null = () => budget,
) {
  const ctx = scope.getStore();
  if (!ctx) {
    if (process.env.NODE_ENV === "production")
      throw Error("Falta la cuenta para aplicar la cuota de IA.");
    const result = await work();
    actual(result);
    return result;
  }
  if (ctx.denied) throw ctx.denied;
  const operation = digest(
    JSON.stringify([ctx.owner, ctx.operation, task, ctx.index++]),
  );
  try {
    await reserve(ctx, operation, budget);
  } catch (error) {
    if (error instanceof QuotaError) ctx.denied = error;
    throw error;
  }
  let charged: Budget | null = null;
  try {
    for (const owner of [ctx.user, ...ctx.additionalOwners]) {
      if (!(await hasAiConsent(ctx.db, owner)))
        throw Error("Falta autorización para el análisis con IA.");
    }
    const result = await work();
    charged = budget;
    charged = actual(result);
    return result;
  } finally {
    if (charged)
      await ctx.db.all(
        "UPDATE ai_reservations SET lease=0,micros=?,seconds=? WHERE operation=?",
        [...amount(charged), operation],
      );
    else
      await ctx.db.all("DELETE FROM ai_reservations WHERE operation=?", [
        operation,
      ]);
  }
}
export function liveQuota<T>(task: string, work: () => Promise<T>) {
  const l = limits();
  return budgeted(task, { usd: l.live, seconds: l.liveSeconds }, work);
}
export function requestId(key: string | undefined) {
  return key && /^[a-zA-Z0-9_-]{12,100}$/.test(key)
    ? "request:" + key
    : "request:" + randomUUID();
}

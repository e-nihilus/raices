// Feed raw server logs (JSON lines) on stdin. Never echo unrelated lines.
import { createInterface } from "node:readline";
const month = process.argv[2];
if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? ""))
  throw Error("Indica el mes UTC como AAAA-MM");
const totals = new Map();
for await (const line of createInterface({ input: process.stdin })) {
  let r;
  try {
    r = JSON.parse(line);
  } catch {
    continue;
  }
  if (
    r?.kind !== "origins-usage-v1" ||
    typeof r.at !== "string" ||
    !r.at.startsWith(month + "-") ||
    !/^[-a-z]+$/.test(r.task) ||
    !/^[-a-z0-9._]+$/i.test(r.model)
  )
    continue;
  const key = r.task + " " + r.model;
  const row = totals.get(key) ?? {
    task: r.task,
    model: r.model,
    calls: 0,
    failures: 0,
    onRetry: 0,
    seconds: 0,
    characters: 0,
    input: 0,
    cached: 0,
    output: 0,
    searches: 0,
    ms: 0,
    knownUSD: 0,
    unpriced: 0,
  };
  row.calls++;
  if (!r.ok) row.failures++;
  if (r.attempt > 1 || r.retry > 0) row.onRetry++;
  for (const name of [
    "seconds",
    "characters",
    "input",
    "cached",
    "output",
    "searches",
    "ms",
  ])
    if (Number.isFinite(r[name])) row[name] += r[name];
  if (Number.isFinite(r.usd)) row.knownUSD += r.usd;
  else row.unpriced++;
  totals.set(key, row);
}
if (!totals.size)
  throw Error("No hay métricas reconocidas para el mes indicado");
const tasks = Array.from(totals.values());
console.log(
  JSON.stringify(
    {
      month,
      knownUSD: tasks.reduce((sum, row) => sum + row.knownUSD, 0),
      unpriced: tasks.reduce((sum, row) => sum + row.unpriced, 0),
      tasks,
    },
    null,
    2,
  ),
);

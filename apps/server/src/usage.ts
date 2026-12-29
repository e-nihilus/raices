import { budgeted, limits } from "./quota.ts";
import { AsyncLocalStorage } from "node:async_hooks";

const attempt = new AsyncLocalStorage<number>();
export const inAttempt = <T>(number: number, run: () => Promise<T>) =>
  attempt.run(number, run);
type Task =
  | "extraction"
  | "summary"
  | "verification"
  | "photo-tags"
  | "document-read"
  | "document-extract"
  | "interview"
  | "search"
  | "review"
  | "tree-live"
  | "tree-final"
  | "conversation"
  | "turn"
  | "dictation"
  | "interview-voice"
  | "tree-voice"
  | "mix";
const count = (n: unknown) =>
  typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : 0;
// Reference prices in docs/AUDITORIA-IA-ORIGINS.md. No text, URLs, IDs or provider errors.
export function estimate(
  model: string,
  input: number,
  output: number,
  searches: number,
  cached = 0,
) {
  if (!/^gpt-6-luna(?:-\d{4}-\d\d-\d\d)?$/.test(model)) return null;
  const long = input > 272000;
  return (
    ((input - Math.min(input, cached) * 0.9) * (long ? 0.2 : 0.1) +
      output * (long ? 0.75 : 0.5)) /
      1e6 +
    searches * 0.01
  );
}
function emit(
  task: Task,
  model: string,
  start: number,
  ok: boolean,
  usd: number | null,
  units: Record<string, number>,
) {
  console.info(
    JSON.stringify({
      kind: "origins-usage-v1",
      at: new Date().toISOString(),
      task,
      model: /^[a-z0-9._-]{1,80}$/i.test(model) ? model : "unknown",
      attempt: attempt.getStore() ?? 1,
      ms: Date.now() - start,
      ok,
      usd,
      ...units,
    }),
  );
}
// One record per HTTP attempt, including retries made inside the SDK.
export function meteredFetch(task: Task): typeof fetch {
  return async (url, options) => {
    const start = Date.now();
    let model = "unknown",
      actual = task,
      input = 0,
      output = 0,
      cached = 0,
      searches = 0,
      usd: number | null = null,
      ok = false,
      retry = 0;
    try {
      try {
        const req = JSON.parse(String(options?.body));
        if (typeof req.model === "string") model = req.model;
        if (req.text?.format?.name === "family_link_review")
          actual = "verification";
        retry = count(
          Number(new Headers(options?.headers).get("x-stainless-retry-count")),
        );
      } catch {
        /* Monitoring must never prevent the request. */
      }
      const reserved = { usd: limits().text };
      return await budgeted(
        actual,
        reserved,
        async () => {
          const response = await fetch(url, options);
          if (response.ok)
            try {
              const data = await response.clone().json();
              ok = data.status === "completed";
              if (typeof data.model === "string") model = data.model;
              input = count(data.usage?.input_tokens);
              output = count(data.usage?.output_tokens);
              cached = count(data.usage?.input_tokens_details?.cached_tokens);
              searches = Array.isArray(data.output)
                ? data.output.filter(
                    (item: { type: string }) => item.type === "web_search_call",
                  ).length
                : 0;
              if (input || output)
                usd = estimate(model, input, output, searches, cached);
            } catch {
              /* Unavailable accounting remains null. */
            }
          return response;
        },
        (response) => (response.ok ? { usd: usd ?? reserved.usd } : null),
      );
    } finally {
      emit(actual, model, start, ok, usd, {
        input,
        output,
        cached,
        searches,
        retry,
      });
    }
  };
}
export async function speechUsage<T>(
  task: Task,
  work: () => Promise<T>,
  units: (result: T) => number,
  voice = false,
  expected = 0,
) {
  const start = Date.now();
  let ok = false,
    n = 0;
  try {
    const cost = (value: number) => ({
      usd: value * (voice ? 0.08 / 1000 : 0.2 / 3600),
      seconds: voice ? 0 : value,
    });
    const result = await budgeted(task, cost(expected), work, (result) => {
      n = count(units(result));
      return cost(n || expected);
    });
    ok = true;
    return result;
  } finally {
    emit(
      task,
      voice ? "eleven_multilingual_v2" : "scribe_v2",
      start,
      ok,
      n ? n * (voice ? 0.08 / 1000 : 0.2 / 3600) : null,
      voice ? { characters: n } : { seconds: n },
    );
  }
}

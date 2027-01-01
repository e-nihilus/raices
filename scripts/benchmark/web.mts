import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

// Use the same isolated Expo export and Playwright installation as check-shared-browser.
export async function measureWeb(
  base: string,
  token: string,
  user: string,
  count: number,
  expected: number,
  journey?: string,
) {
  const { chromium } = createRequire(
    resolve(process.env.M0_TOOLS || ".", "package.json"),
  )("playwright-core");
  const browser = await chromium.launch(
    journey === "interactions"
      ? {
          args: [
            "--use-fake-device-for-media-stream",
            "--use-fake-ui-for-media-stream",
            "--enable-precise-memory-info",
          ],
        }
      : {},
  );
  try {
    const origin = "https://origins.test";
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      serviceWorkers: "block",
    });
    const errors: string[] = [];
    page.on("pageerror", (e: Error) => errors.push(e.name));
    await page.route("**/*", async (route: any) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const path = url.pathname.startsWith("/api/")
        ? url.pathname.slice(4)
        : "/web" + url.pathname;
      const response = await route.fetch({
        url: base + path + url.search,
        maxRedirects: 0,
      });
      await route.fulfill({ response });
    });
    await page.addInitScript(
      (session: string) =>
        localStorage.setItem("raices-account-session-v1", session),
      JSON.stringify({ user: { id: user, username: "prueba" }, token }),
    );
    async function run() {
      const start = performance.now();
      await page.goto(origin + "/memories", { waitUntil: "domcontentloaded" });
      await page
        .getByRole("button", { name: "Ordenar y filtrar", exact: true })
        .click();
      await page.getByRole("button", { name: "Audios", exact: true }).click();
      await page
        .getByText("Todos los estados · " + count, { exact: true })
        .waitFor();
      await page
        .getByRole("button", { name: "Cerrar opciones", exact: true })
        .click();
      const input = page.getByLabel("Buscar recuerdos", { exact: true });
      await input.waitFor();
      const readyMs = Math.round(performance.now() - start);
      const key = "raices-library-" + user + "-v1";
      await page.waitForFunction(
        ([k, n]: [string, number]) =>
          JSON.parse(localStorage.getItem(k) || "null")?.conversations
            .length === n,
        [key, count],
      );
      const search = performance.now();
      await input.fill("ferrocarril");
      await page.waitForFunction((n: number) => {
        const cards = document.querySelectorAll(
          '[aria-label^="Abrir Recuerdo "]',
        );
        return (
          cards[0]
            ?.getAttribute("aria-label")
            ?.startsWith("Abrir Recuerdo " + (n - 1) * 5 + ". Listo.") &&
          (cards.length === n ||
            document.body.innerText.includes(n + " resultados"))
        );
      }, expected);
      const searchMs = Math.round(performance.now() - search);
      // Verify every result in display order, outside the time to first paint.
      const cards = await page.evaluate(async (n: number) => {
        const seen = new Set<string>();
        const deadline = performance.now() + 10000;
        while (performance.now() < deadline) {
          const batch = document.querySelectorAll(
            '[aria-label^="Abrir Recuerdo "]',
          );
          for (const card of batch) seen.add(card.getAttribute("aria-label")!);
          if (seen.size >= n) break;
          batch[batch.length - 1]?.scrollIntoView({ block: "start" });
          await new Promise(requestAnimationFrame);
        }
        return [...seen];
      }, expected);
      const ordered = Array.from(
        { length: expected },
        (_, i) => "Abrir Recuerdo " + (expected - 1 - i) * 5 + ". Listo",
      );
      assert(
        cards.length === ordered.length &&
          ordered.every((label, i) => cards[i]?.startsWith(label + ".")),
        "Resultados de búsqueda web diferentes",
      );
      assert.deepEqual(errors, []);
      return { readyMs, searchMs };
    }
    if (journey) {
      const journeys = await import("./journeys.mts");
      const runJourney = journeys[journey as keyof typeof journeys];
      const measurement = await runJourney(page, origin);
      assert.deepEqual(errors, []);
      return { chromium: browser.version(), journey, measurement };
    }
    const cold = await run();
    const warm = await run();
    return { chromium: browser.version(), cold, warm };
  } finally {
    await browser.close();
  }
}

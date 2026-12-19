// Manual integration check. Only synthetic data, no database or audio access.
import { extract } from "./src/ai.ts";
import { extractDocumentFacts } from "./src/document-ai.ts";

const text =
  "Elena Robles es madre de Pablo Sol. Pablo Sol es hermano de Inés Sol. Elena Robles no es esposa de Jorge Luna.";
const segments = [{ id: "s1", speaker: "Hablante 1", start: 0, end: 9, text }];
const send = globalThis.fetch;
if (!process.env.OPENAI_API_KEY) throw new Error("Falta OPENAI_API_KEY");
process.env.OPENAI_BASE_URL = "https://api.openai.com/v1";
for (const model of ["gpt-4.1-mini-2025-04-14", "gpt-6-luna"]) {
  for (const task of ["EXTRACTION", "DOCUMENT", "SUMMARY", "VERIFICATION"])
    process.env[task + "_MODEL"] = model;
  for (const kind of ["audio", "document"]) {
    let input = 0,
      output = 0;
    const start = Date.now();
    globalThis.fetch = async (url, init) => {
      const response = await send(url, init);
      const data = await response.clone().json();
      input += data.usage?.input_tokens || 0;
      output += data.usage?.output_tokens || 0;
      console.log(
        model,
        kind,
        response.status,
        data.error?.code || data.status,
      );
      return response;
    };
    try {
      const result =
        kind === "audio"
          ? await extract(segments, [], [])
          : await extractDocumentFacts(text, [], []);
      const names = new Map(result.people.map((p) => [p.key, p.name]));
      const links = result.relationships.map((r) => [
        names.get(r.fromKey),
        r.type,
        names.get(r.toKey),
      ]);
      const cost =
        model === "gpt-6-luna"
          ? input * 0.1 + output * 0.5
          : input * 0.4 + output * 1.6;
      console.log({
        model,
        kind,
        links,
        input,
        output,
        usd: cost / 1e6,
        ms: Date.now() - start,
      });
    } catch (error) {
      console.error(error instanceof Error ? error.name : "Error");
      process.exitCode = 1;
    } finally {
      globalThis.fetch = send;
    }
  }
}

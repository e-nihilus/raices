import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import type { Library } from "@raices/shared";
import {
  reviewQuotes,
  verifiedQuotes,
} from "../../mobile/src/lib/review-quotes.ts";
import { createDatabase } from "../src/db.ts";
import { createApp } from "./legacy-fixture.ts";

const original = "Nació en Toledo";
const corrected = "Nací en Toledo";

test("una cita intacta aparece una sola vez aunque la API omita el texto duplicado", () => {
  for (const originalQuote of [undefined, original]) {
    assert.deepEqual(
      reviewQuotes({ quote: original, originalQuote, quoteOrigin: "capture" }),
      [{ label: "Cita original", text: original }],
    );
  }
});

test("una copia migrada se identifica sin atribuirla a la captura inicial", () => {
  const baseline = {
    label: "Cita conservada al migrar el archivo",
    text: original,
  };
  assert.deepEqual(reviewQuotes({ quote: original, quoteOrigin: "baseline" }), [
    baseline,
  ]);
  assert.deepEqual(
    reviewQuotes({
      quote: corrected,
      originalQuote: original,
      quoteOrigin: "baseline",
    }),
    [baseline, { label: "Cita corregida", text: corrected }],
  );
});

test("sin procedencia, una biblioteca antigua distingue la cita disponible de una versión anterior", () => {
  assert.deepEqual(reviewQuotes({ quote: corrected }), [
    { label: "Solo se dispone de la cita actual", text: corrected },
  ]);
  assert.deepEqual(
    reviewQuotes({ quote: corrected, originalQuote: original }),
    [
      { label: "Cita conservada", text: original },
      { label: "Cita corregida", text: corrected },
    ],
  );
});

test("una interpretación sin fuente literal nunca se publica como cita", () => {
  const claim = { quote: "Conclusión", statement: "Conclusión" };
  for (const source of [undefined, { text: "Otro relato" }, { text: "" }]) {
    const result = verifiedQuotes(claim, source);
    assert.deepEqual(result.quotes, []);
    assert.ok(result.warning);
  }
  assert.deepEqual(verifiedQuotes({ quote: "  " }, { text: "  " }).quotes, []);
});
test("cada versión de la cita se contrasta con su propio texto", () => {
  const claim = {
    quote: corrected,
    originalQuote: original,
    quoteOrigin: "capture" as const,
  };
  const source = { text: corrected, originalText: original };
  assert.deepEqual(verifiedQuotes(claim, source).quotes, reviewQuotes(claim));
  const partial = verifiedQuotes(claim, { ...source, text: original });
  assert.deepEqual(partial.quotes, [
    { label: "Cita original", text: original },
  ]);
  assert.ok(partial.warning);
  assert.deepEqual(
    verifiedQuotes(claim, { text: original, originalText: corrected }).quotes,
    [],
  );
});
test("una cita documental migrada conserva su procedencia sin duplicarla", () => {
  const result = verifiedQuotes(
    { quote: original },
    { text: "Acta. " + original, origin: "baseline" },
  );
  assert.deepEqual(result.quotes, [
    { label: "Cita conservada al migrar el archivo", text: original },
  ]);
  assert.equal(result.warning, undefined);
});

test("la API de revisión cambia la afirmación sin sobrescribir las dos citas ni la transcripción", async () => {
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}`;
    const account = await fetch(base + "/fixtures/legacy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "citas", password: "password-123" }),
    });
    assert.equal(account.status, 201);
    const { user, token } = await account.json();
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };
    const [family] = await db.all(
      "SELECT family_id FROM app_family_members WHERE user_id=?",
      [user.id],
    );
    const conversation = randomUUID(),
      segment = randomUUID(),
      claim = randomUUID();
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Prueba',?,'ready','audio','audio/mp4')",
      [conversation, family.family_id, new Date().toISOString()],
    );
    await db.all(
      "INSERT INTO segments(id,conversation_id,start_time,end_time,text) VALUES(?,?,0,1,?)",
      [segment, conversation, original],
    );
    await db.all(
      "INSERT INTO claims(id,conversation_id,segment_id,quote,statement,certainty) VALUES(?,?,?,?,?,'pending')",
      [claim, conversation, segment, original, original],
    );
    async function read() {
      const response = await fetch(base + "/library", { headers });
      assert.equal(response.status, 200);
      const data: Library = await response.json();
      return data.conversations[0];
    }
    const intact = (await read()).claims[0];
    assert.equal(intact.quoteOrigin, "capture");
    assert.equal(intact.originalQuote, undefined);
    const url = base + "/claims/" + claim;
    const edit = await fetch(url, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        originalQuote: original,
        quote: corrected,
        originalStatement: original,
        statement: corrected,
      }),
    });
    assert.equal(edit.status, 200);
    const before = await read();
    const quotes = [
      { label: "Cita original", text: original },
      { label: "Cita corregida", text: corrected },
    ];
    assert.deepEqual(reviewQuotes(before.claims[0]), quotes);
    const statement = "La narradora nació en Toledo";
    const apply = await fetch(url + "/review/apply", {
      method: "POST",
      headers,
      body: JSON.stringify({
        originalStatement: corrected,
        statement,
        relationshipType: null,
        relationshipId: null,
      }),
    });
    assert.equal(apply.status, 200);
    const after = await read();
    assert.equal(after.claims[0].certainty, "confirmed");
    assert.equal(after.claims[0].statement, statement);
    assert.deepEqual(reviewQuotes(after.claims[0]), quotes);
    assert.deepEqual(after.segments, before.segments);
    assert.equal(after.segments[0].originalText, original);
    assert.equal(after.segments[0].text, corrected);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  }
});

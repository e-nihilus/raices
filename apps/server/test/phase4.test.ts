import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID as uuid } from "node:crypto";
import { createDatabase } from "../src/db.ts";
import { createApp } from "./legacy-fixture.ts";
import { answerArchive } from "../../mobile/src/lib/archive-answer.ts";
import { library } from "../src/store.ts";
import type { Preview, HistoryEntry } from "@raices/shared";

test("Correcciones por alcance, versiones concurrentes y procedencia por familia", async () => {
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error();
    const call = (path: string, token: string, body?: object) =>
      fetch("http://127.0.0.1:" + addr.port + path, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(body),
      });
    const register = async (username: string) =>
      (
        await call("/fixtures/legacy", "", { username, password: "password-123" })
      ).json();
    const a = await register("primera"),
      b = await register("segunda"),
      peer = await register("tercera");
    const family = async (user: string) =>
      (
        await db.all(
          "SELECT family_id FROM app_family_members WHERE user_id=?",
          [user],
        )
      )[0].family_id;
    const f = await family(a.user.id);
    await db.all("UPDATE app_family_members SET family_id=? WHERE user_id=?", [
      f,
      peer.user.id,
    ]);
    const quote = "Ivo nació en Lugo.";
    async function seed(family: string) {
      const p = uuid(),
        doc = uuid(),
        dc = uuid();
      await db.all(
        "INSERT INTO people(id,name,family_id) VALUES(?,'Ivo',?),(?,'Luis',?)",
        [p, family, uuid(), family],
      );
      const memories = [];
      for (let i = 0; i < 3; i++) {
        const c = uuid(),
          s = uuid(),
          cl = uuid();
        await db.all(
          "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type,summary) VALUES (?,?,?,?,'ready','local','audio/mpeg',?)",
          [c, family, "Relato " + i, new Date().toISOString(), quote],
        );
        await db.all("INSERT INTO segments VALUES (?,?,0,5,?,NULL)", [
          s,
          c,
          quote,
        ]);
        await db.all("INSERT INTO segments VALUES (?,?,6,9,?,NULL)", [
          uuid(),
          c,
          "Ivo e Ivonne",
        ]);
        await db.all("INSERT INTO claims VALUES (?,?,?,?,?,?,'confirmed')", [
          cl,
          c,
          i === 0 ? p : null,
          s,
          quote,
          quote,
        ]);
        memories.push({ c, s, cl });
      }
      const text = "Consta el nacimiento de Ivo en Lugo.";
      await db.all(
        "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status,extracted_text) VALUES (?,?,'Acta','other','a','text/plain','a',?,'ready',?)",
        [doc, family, new Date().toISOString(), text],
      );
      await db.all(
        "INSERT INTO document_claims VALUES (?,?,NULL,?,?,'confirmed')",
        [dc, doc, text, quote],
      );
      return { p, doc, dc, memories };
    }
    const first = await seed(f),
      second = await seed(await family(b.user.id));
    // Identical words across families must still resolve to disjoint source IDs.
    for (const [account, expected] of [
      [a, first],
      [peer, first],
      [b, second],
    ] as const) {
      const response = await call("/library", account.token);
      assert.equal(response.status, 200);
      const answer = answerArchive(
        await response.json(),
        "Lugar de nacimiento de Ivo",
      );
      assert.match(answer.text, /Lugo/);
      assert.deepEqual(
        answer.sources.map((s) => s.id).sort(),
        expected.memories.map((m) => m.c).sort(),
      );
    }
    const originals = () =>
      Promise.all(
        [
          "source_segments",
          "source_claims",
          "source_documents",
          "source_document_claims",
        ].map((t) => db.all("SELECT * FROM " + t + " ORDER BY id")),
      );
    const before = await originals();
    const preview = async (
      input: object,
      token = a.token,
    ): Promise<Preview> => {
      const res = await call("/corrections/preview", token, input);
      assert.equal(res.status, 200);
      return res.json();
    };
    const apply = async (input: object, plan: Preview, token = a.token) =>
      (
        await call("/corrections/apply", token, {
          input,
          token: plan.token,
          reason: "Control",
        })
      ).status;
    const commit = async (input: object, token = a.token) => {
      const plan = await preview(input, token);
      assert.deepEqual(plan.conflicts, []);
      assert.equal(await apply(input, plan, token), 200);
      return plan.version + 1;
    };
    const replace = (target: object, from = "Ivo", to = "Iván") => ({
      action: "replace",
      target,
      from,
      to,
      kind: "transcription",
    });
    const history = async (token = a.token): Promise<HistoryEntry[]> =>
      (await call("/corrections/history", token)).json();
    for (const [user, group] of [
      [a, first],
      [b, second],
    ] as const) {
      const {
        p,
        doc,
        memories: [one, two, three],
      } = group;
      const fragment = { scope: "fragment", segmentId: one.s };
      for (const [target, count] of [
        [fragment, 2],
        [{ scope: "conversation", conversationId: one.c }, 4],
        [{ scope: "selection", ids: [one.c, two.c] }, 8],
        [{ scope: "person", personId: p }, 3],
        [{ scope: "library" }, 15],
      ] as const) {
        const input = replace(target);
        const plan = await preview(input, user.token);
        assert.equal(new Set(plan.changes.map((d) => d.id)).size, count);
        assert.equal(
          plan.changes.some((d) => d.sourceId === doc),
          target.scope === "library",
        );
        assert.equal(
          plan.changes.some((d) => d.sourceId === three.c),
          target.scope === "library",
        );
        assert.ok(!plan.changes.some((d) => d.after.includes("Ivánnne")));
        assert.deepEqual(await originals(), before);
        const version = await commit(input, user.token);
        await commit({ action: "undo", version }, user.token);
        assert.deepEqual(await originals(), before);
      }
      assert.equal((await history(user.token)).length, 10);
      const collision = replace(
        { scope: "person", personId: p },
        "Ivo",
        "Luis",
      );
      const conflict = await preview(collision, user.token);
      assert.ok(conflict.conflicts.length);
      assert.equal(await apply(collision, conflict, user.token), 409);
    }
    const solo = async () => {
      const data = await library(db, f);
      return answerArchive(
        {
          ...data,
          documents: [],
          conversations: data.conversations.filter(
            (c) => c.id === first.memories[0].c,
          ),
        },
        "¿Dónde nació Ivo?",
      );
    };
    assert.match((await solo()).text, /Lugo/);
    const provisional = await commit({
      action: "evidence",
      id: first.memories[0].cl,
      kind: "audio",
      note: {
        review: "pending",
        reasoning: "hypothesis",
        fact: "",
        origin: "",
      },
    });
    assert.doesNotMatch((await solo()).text, /Lugo/);
    await commit({ action: "undo", version: provisional });
    assert.match((await solo()).text, /Lugo/);
    const interpretation = await preview({
      ...replace({ scope: "library" }),
      kind: "interpretation",
    });
    assert.ok(interpretation.changes.some((c) => c.field === "statement"));
    assert.ok(
      interpretation.changes.every((c) =>
        ["summary", "statement", "certainty"].includes(c.field),
      ),
    );
    const [one, two] = first.memories;
    const target = { scope: "fragment", segmentId: one.s };
    const input = replace(target);
    assert.equal(
      (await call("/corrections/preview", b.token, input)).status,
      409,
    );
    const left = await preview(input),
      right = await preview(input, peer.token);
    assert.deepEqual(
      (
        await Promise.all([apply(input, left), apply(input, right, peer.token)])
      ).sort(),
      [200, 409],
    );
    const v = left.version + 1;
    const author = (await history())[0].author;
    assert.ok(["primera", "tercera"].includes(author));
    const other = author === "primera" ? peer.token : a.token;
    const unrelated = await commit(
      replace({ ...target, segmentId: two.s }),
      other,
    );
    await commit(replace(target, "Iván", "Juan"), other);
    const rejected = await preview({ action: "undo", version: v });
    assert.ok(rejected.conflicts.length);
    assert.equal(await apply({ action: "undo", version: v }, rejected), 409);
    await commit({ action: "undo", version: unrelated });
    assert.equal(
      (await db.all("SELECT text FROM segments WHERE id=?", [one.s]))[0].text,
      "Juan nació en Lugo.",
    );
    assert.equal((await history(b.token)).length, 10);
    const note = (
      id: string,
      origin: string,
      kind = "audio",
      reasoning = "direct",
      review = "supported",
    ) => ({
      action: "evidence",
      id,
      kind,
      note: { reasoning, review, fact: "Lugar de nacimiento", origin },
    });
    await commit(note(one.cl, "Relato"));
    await commit(note(two.cl, "Copia"));
    const info = async () =>
      (await library(db, f)).conversations
        .flatMap((c) => c.claims)
        .find((c) => c.id === one.cl)!.evidence!;
    assert.equal((await info()).independent, 1);
    await commit(note(first.dc, "Relato", "document"));
    assert.equal((await info()).independent, 1);
    await commit(note(first.dc, "Registro", "document"));
    assert.equal((await info()).independent, 2);
    for (const reason of ["hypothesis", "inferred"]) {
      await commit(note(first.dc, "Registro", "document", reason));
      assert.equal((await info()).independent, 1);
    }
    await commit(
      note(first.dc, "Registro", "document", "direct", "contradictory"),
    );
    assert.equal((await info()).independent, 1);
    await commit({
      action: "claim",
      id: one.cl,
      previousQuote: "Juan nació en Lugo.",
      previousStatement: "Juan nació en Lugo.",
      quote: "Juan nació en Lugo.",
      statement: "Lugar pendiente",
    });
    assert.ok((await info()).stale);
    assert.equal((await info()).independent, 0);
    assert.deepEqual(await originals(), before);
  } finally {
    server.close();
    await db.close();
  }
});

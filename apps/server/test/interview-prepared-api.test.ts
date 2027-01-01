import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { createDatabase } from "../src/db.ts";
import { createApp } from "./legacy-fixture.ts";

test("la API respeta la primera pregunta, el turno siguiente y el orden del guion en directo", async () => {
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Servidor no disponible");
  const url = "http://127.0.0.1:" + address.port;
  const local = globalThis.fetch;
  const keys = {
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    ELEVENLABS_API_KEY: process.env.ELEVENLABS_API_KEY,
  };
  try {
    process.env.OPENAI_API_KEY = "fixture";
    process.env.ELEVENLABS_API_KEY = "fixture";
    const session = await local(url + "/fixtures/legacy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "Preparacion", password: randomUUID() }),
    });
    const auth = { Authorization: "Bearer " + (await session.json()).token };
    const post = (path: string, body: object) =>
      local(url + "/interview/" + path, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const spoken: string[] = [];
    const first = "¿Quién vivía en la plaza?",
      second = "¿Cómo era la casa?";
    let instructions = "";
    globalThis.fetch = async (target, init) => {
      if (
        String(target).startsWith(
          "https://api.elevenlabs.io/v1/text-to-speech/",
        )
      ) {
        spoken.push(JSON.parse(String(init?.body)).text);
        return new Response(new Uint8Array([1, 2, 3]));
      }
      if (String(target) === "https://api.elevenlabs.io/v1/speech-to-text")
        return Response.json({
          words: [{ text: "María", type: "word", start: 0, end: 0.3 }],
        });
      if (String(target) === "https://api.openai.com/v1/realtime/calls") {
        instructions = JSON.parse(
          String((init?.body as FormData).get("session")),
        ).instructions;
        return new Response("v=0\r\ns=answer");
      }
      throw Error("Solicitud inesperada");
    };
    assert.equal(
      (await post("question", { history: [], prepared: " " })).status,
      400,
    );
    const question = await post("question", { history: [], prepared: first });
    assert.equal(question.status, 200);
    assert.equal((await question.json()).question, first);
    const data = new FormData();
    data.set("history", "[]");
    data.set("question", first);
    data.set("prepared", second);
    const bytes = execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=16000:cl=mono",
      "-t",
      "1",
      "-c:a",
      "libopus",
      "-f",
      "webm",
      "pipe:1",
    ]);
    data.set(
      "audio",
      new Blob([new Uint8Array(bytes)], { type: "audio/webm" }),
      "prueba.webm",
    );
    const turn = await local(url + "/interview/turn", {
      method: "POST",
      headers: auth,
      body: data,
    });
    const reply = await turn.json();
    assert.equal(turn.status, 200, JSON.stringify(reply));
    assert.equal(reply.question, second);
    assert.equal(reply.answer, "María");
    assert.deepEqual(spoken, [first, second]);
    const sdp = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
    assert.equal(
      (await post("live", { sdp, questions: Array(11).fill(first) })).status,
      400,
    );
    assert.equal(
      (await post("live", { sdp, questions: [first, second] })).status,
      200,
    );
    assert(instructions.includes(JSON.stringify([first, second])));
  } finally {
    globalThis.fetch = local;
    for (const [key, value] of Object.entries(keys))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  }
});

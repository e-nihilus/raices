import test from "node:test";
import assert from "node:assert/strict";
import { liveProjection, liveUpdates } from "../../mobile/src/lib/live-tree.ts";
import { pcmPackets } from "../../mobile/src/lib/live-scribe.ts";
import type { VoiceDraft } from "@raices/shared";

const me = { id: "me", name: "Lucía", candidateIds: [], aliases: [] };
function draft(name: string): VoiceDraft {
  return {
    people: [
      { key: "yo", name: me.name, existingId: "me" },
      { key: "father", name, existingId: null },
      { key: "grandmother", name: "Carmen", existingId: null },
    ],
    links: [
      {
        from: "grandmother",
        to: "father",
        type: "madre",
        quote: "Su madre es Carmen.",
      },
      { from: "father", to: "yo", type: "padre", quote: "Mi padre es " + name },
    ],
    warnings: [],
    question: null,
  };
}
test("el mapa provisional reconstruye ramas desordenadas y sustituye una rectificación sin modificar la biblioteca", () => {
  const people = [me];
  const first = liveProjection(people, [], draft("Juan"));
  assert.equal(first.relationships.length, 2);
  const second = liveProjection(people, [], draft("Luis"));
  assert.deepEqual(
    second.people.map((p) => p.name),
    ["Lucía", "Luis", "Carmen"],
  );
  assert.equal(second.pending, 0);
  assert.equal(people.length, 1);
  assert.equal(liveProjection(people, [], null).people.length, 1);
});
test("el directo deja fuera homónimos y ramas que dependen de ellos", () => {
  const result = liveProjection(
    [me, { ...me, id: "other", name: "Luis Pardo" }],
    [],
    draft("Luis"),
  );
  assert.equal(result.pending, 2);
  assert.equal(result.added.size, 0);
});
test("solo se procesa la última frase en espera y al terminar se ignoran respuestas tardías", async () => {
  const calls: string[] = [],
    shown: string[] = [],
    releases: (() => void)[] = [];
  const queue = liveUpdates(
    async (text) => {
      calls.push(text);
      await new Promise<void>((resolve) => releases.push(resolve));
      return text;
    },
    (text) => shown.push(text),
    () => assert.fail(),
    0,
  );
  queue.update("uno");
  queue.update("dos");
  queue.update("tres");
  assert.deepEqual(calls, ["uno"]);
  releases[0]();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["uno", "tres"]);
  queue.stop();
  releases[1]();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(shown, ["uno"]);
});
test("el micrófono mantiene la frecuencia y los paquetes entre bloques fraccionarios de web y móvil", () => {
  for (const rate of [44100, 48000, 16000]) {
    const samples: Uint8Array[] = [];
    const pcm = pcmPackets((bytes) => samples.push(bytes));
    for (let i = 0; i < rate; i += 128) {
      const n = Math.min(128, rate - i);
      if (rate === 16000) pcm.push(new Int16Array(n).fill(16384), rate);
      else pcm.push(new Float32Array(n).fill(0.5), rate);
    }
    pcm.flush();
    assert.equal(samples.length, 10);
    assert.ok(
      samples.every(
        (b) =>
          b.byteLength === 3200 &&
          new DataView(b.buffer).getInt16(0, true) === 16384,
      ),
    );
  }
});

test("una caída del directo conserva el último parcial sin concatenar sus revisiones y cierra la sesión", async () => {
  const { liveScribe } = await import("../../mobile/src/lib/live-scribe.ts");
  const original = globalThis.WebSocket;
  let socket: FakeSocket;
  class FakeSocket {
    onmessage: ((m: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    closed = false;
    constructor() {
      socket = this;
    }
    message(message_type: string, text: string) {
      this.onmessage?.({ data: JSON.stringify({ message_type, text }) });
    }
    close() {
      this.closed = true;
    }
  }
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  const results: string[] = [];
  try {
    const stream = liveScribe("test", {
      ready() {},
      text() {},
      end(text, interrupted) {
        assert.ok(interrupted);
        results.push(text);
      },
    });
    socket!.message("session_started", "");
    socket!.message("partial_transcript", "Mi padre");
    socket!.message("committed_transcript", "Mi padre es Juan.");
    socket!.message("partial_transcript", "Perdón");
    socket!.message("partial_transcript", "Perdón, es Luis");
    socket!.onclose?.();
    socket!.message("partial_transcript", "tardío");
    assert.deepEqual(results, ["Mi padre es Juan. Perdón, es Luis"]);
    assert.ok(socket!.closed);
    stream.cancel();
  } finally {
    globalThis.WebSocket = original;
  }
});

test("el directo sustituye el icono solo en la pareja indicada", () => {
  const people = [
    me,
    { ...me, id: "a", name: "Ana" },
    { ...me, id: "b", name: "Emilio" },
  ];
  const links = [
    { id: "1", fromId: "me", toId: "a", type: "pareja", claimId: "" },
    { id: "2", fromId: "me", toId: "b", type: "expareja", claimId: "" },
  ];
  const live = liveProjection(people, links, {
    people: people.map((p) => ({ key: p.id, name: p.name, existingId: p.id })),
    links: [
      { from: "a", to: "me", type: "divorcio", quote: "Me divorcié de Ana" },
      { from: "me", to: "b", type: "cónyuge", quote: "Me casé con Emilio" },
    ],
    question: null,
    warnings: [],
  });
  assert.equal(live.pending, 0);
  assert.deepEqual(
    live.relationships.map((r) => r.type),
    ["divorcio", "cónyuge"],
  );
  assert.deepEqual(
    links.map((r) => r.type),
    ["pareja", "expareja"],
  );
});

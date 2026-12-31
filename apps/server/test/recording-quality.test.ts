import test from "node:test";
import assert from "node:assert/strict";
import { createRecordingClock } from "../../mobile/src/lib/recording-clock.ts";
import {
  createRecordingQuality,
  monitorRecording,
  qualityMessages as messages,
} from "../../mobile/src/lib/recording-quality.ts";

function fixture() {
  const quality = createRecordingQuality();
  let time = 0;
  const changes: string[] = [];
  quality.subscribe(() => changes.push(quality.snapshot()));
  function feed(seconds: number, db?: number, running = true) {
    for (let i = 0; i < seconds * 4; i++) {
      quality.sample(time, running, db);
      time += 250;
    }
  }
  return { quality, feed, changes };
}

test("un silencio sostenido avisa una vez, se recupera y respeta el intervalo entre avisos", () => {
  const { feed, changes } = fixture();
  feed(15, -80);
  assert.deepEqual(changes, []);
  feed(5, -80);
  feed(1, -20);
  feed(2, -80);
  assert.deepEqual(changes, [messages.silence]);
  feed(3, -22);
  feed(48, -55);
  assert.deepEqual(changes, [messages.silence, ""]);
  feed(90, -55);
  assert.deepEqual(changes, [messages.silence, "", messages.quiet]);
});

test("no se confunden las pausas, muestras ausentes o huecos de reloj con silencio", () => {
  const { feed, quality, changes } = fixture();
  feed(14, -80);
  feed(1, undefined, false);
  feed(14, -80);
  feed(25, NaN);
  feed(25);
  feed(14, -80);
  quality.sample(200000, true, -80);
  assert.deepEqual(changes, []);
});

test("el aviso de nivel bajo exige 20 segundos y se limpia al pausar", () => {
  const { feed, changes } = fixture();
  feed(19, -55);
  feed(1, -25);
  feed(20, -55);
  assert.deepEqual(changes, []);
  feed(1, -55);
  feed(1, undefined, false);
  assert.deepEqual(changes, [messages.quiet, ""]);
});

test("el espacio tiene prioridad y no oscila cerca del límite", () => {
  const { quality, changes, feed } = fixture();
  const mb = 1024 ** 2;
  for (const n of [NaN, -1, 64, 200, 63, 0, 65, 95]) quality.space(n * mb);
  feed(20, -100);
  assert.deepEqual(changes, [messages.space]);
  quality.space(96 * mb);
  assert.deepEqual(changes, [messages.space, messages.silence]);
});

test("un cambio de ruta interrumpe el recuento y distingue disponibilidad de entrada activa", () => {
  const { quality, changes, feed } = fixture();
  feed(14, -80);
  quality.input("interno");
  quality.input("bluetooth");
  feed(9);
  quality.input("interno");
  feed(22, -20);
  quality.input("interno|bluetooth", true);
  assert.deepEqual(changes, [messages.input, "", messages.devices]);
});

test("las consultas de recursos se espacian y los errores y respuestas tardías no alteran otra sesión", async () => {
  const clock = createRecordingClock();
  const quality = createRecordingQuality();
  let reads = 0,
    inputs = 0;
  let resolve!: (bytes: number) => void;
  const pending = new Promise<number>((done) => (resolve = done));
  const stop = monitorRecording(
    clock,
    quality,
    async () => {
      if (++reads === 1) throw Error();
      return pending;
    },
    async () => {
      inputs++;
      return "one";
    },
  );
  for (let i = 0; i <= 120; i++) {
    clock.publish({
      durationMillis: i * 250,
      isRecording: true,
      metering: -10,
    });
    await new Promise((done) => setImmediate(done));
  }
  assert.equal(reads, 2);
  assert.equal(inputs, 11);
  stop();
  resolve(0);
  await new Promise((done) => setImmediate(done));
  clock.publish({ durationMillis: 60000, isRecording: true });
  assert.equal(quality.snapshot(), "");
  assert.equal(inputs, 11);
});

test("el asistente solo comunica una revisión de entrada y no requiere conocer el dispositivo", () => {
  const clock = createRecordingClock();
  const quality = createRecordingQuality();
  const stop = monitorRecording(clock, quality, async () => undefined);
  clock.publish({ durationMillis: 0, isRecording: true, inputRevision: 0 });
  clock.publish({ durationMillis: 3000, isRecording: true, inputRevision: 1 });
  assert.equal(quality.snapshot(), messages.input);
  stop();
});

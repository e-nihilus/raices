import assert from "node:assert/strict";
import test from "node:test";
import { createRecordingClock } from "../../mobile/src/lib/recording-clock.ts";

test("el nivel cambia sin adelantar el contador ni cambiar la pausa", () => {
  const clock = createRecordingClock();
  const running = { isRecording: true, durationMillis: 0, metering: -45 };
  clock.publish(running);
  let notifications = 0;
  const unsubscribe = clock.subscribe(() => notifications++);
  const first = clock.sample();
  clock.publish({ ...running });
  assert.equal(clock.sample(), first);
  assert.equal(notifications, 0);
  clock.publish({ ...running, metering: -20 });
  assert.equal(clock.sample().metering, -20);
  assert.equal(clock.running(), true);
  assert.equal(clock.seconds(), 0);
  assert.equal(notifications, 1);
  unsubscribe();
  clock.publish({ ...running, durationMillis: 1250 });
  assert.equal(notifications, 1);
  assert.equal(clock.seconds(), 1);
  assert.equal(clock.sample().durationMillis, 1250);
});

test("el reloj aísla grabadores, conserva la pausa y admite una toma nueva", () => {
  const clock = createRecordingClock();
  const other = createRecordingClock();
  clock.publish({ durationMillis: 59999, isRecording: true });
  assert.equal(clock.seconds(), 59);
  clock.publish({ durationMillis: 60001, isRecording: false });
  assert.equal(clock.running(), false);
  assert.equal(clock.seconds(), 60);
  clock.publish({ durationMillis: 60001, isRecording: true });
  assert.equal(clock.running(), true);
  assert.equal(clock.seconds(), 60);
  assert.equal(other.seconds(), 0);
  assert.equal(other.running(), false);
  clock.publish({ durationMillis: 0, isRecording: false, metering: -80 });
  assert.equal(clock.seconds(), 0);
  assert.equal(clock.running(), false);
});

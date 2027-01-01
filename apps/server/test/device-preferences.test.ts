import assert from "node:assert/strict";
import test from "node:test";
import { completion, defaults, deviceSchema, reminderDay } from "../../mobile/src/lib/device-preferences.ts";

test("los ajustes dañados conservan los campos válidos y no activan avisos", () => {
  assert.deepEqual(deviceSchema.parse({ theme: "dark", scale: 2, hour: 27, ready: "false", reminder: true }), { ...defaults, theme: "dark" });
  assert.equal(defaults.ready || defaults.failures, false);
  assert.equal(defaults.reminder, "off");
});

test("el recordatorio respeta el día y la hora locales", () => {
  const sunday = { ...defaults, reminder: "sunday" as const };
  const monday = new Date(2026, 11, 28, 17);
  assert.equal(reminderDay(defaults, monday), null);
  assert.equal(reminderDay(sunday, new Date(2026, 11, 27, 16, 59)), null);
  assert.equal(reminderDay(sunday, new Date(2026, 11, 27, 17)), "2026-12-27");
  assert.equal(reminderDay(sunday, monday), null);
  assert.equal(reminderDay({ ...defaults, reminder: "daily" }, monday), "2026-12-28");
});

test("solo avisa de transiciones nuevas con permiso para cada resultado", () => {
  const previous = new Map(["queued", "reading", "transcribing", "extracting", "ready", "failed"].map((status) => [status, status]));
  const items = [...previous.keys(), "new"].map((id, i) => ({ id, status: i % 2 ? "failed" : "ready" }));
  const enabled = { ...defaults, ready: true, failures: true };
  assert.deepEqual(completion(new Map(), items, enabled), { ready: 0, failed: 0 });
  assert.deepEqual(completion(previous, items, defaults), { ready: 0, failed: 0 });
  assert.deepEqual(completion(previous, items, enabled), { ready: 2, failed: 2 });
  assert.deepEqual(completion(previous, items, { ...enabled, ready: false }), { ready: 0, failed: 2 });
});

test("el inicio familiar es opcional, compatible con ajustes antiguos y conserva la accesibilidad", () => {
  assert.equal(defaults.familyHome, false);
  assert.equal(deviceSchema.parse({ theme: "dark" }).familyHome, false);
  assert.equal(deviceSchema.parse({ familyHome: "true" }).familyHome, false);
  const old = { ...defaults, scale: 1.3, contrast: true, simpleFont: true };
  const enabled = deviceSchema.parse({ ...old, familyHome: true });
  assert.equal(enabled.familyHome, true);
  assert.deepEqual(deviceSchema.parse({ ...enabled, familyHome: false }), old);
});

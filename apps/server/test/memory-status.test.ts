import assert from "node:assert/strict";
import test from "node:test";
import {
  memoryStatus,
  processingMessage,
} from "../../mobile/src/lib/memory-status.ts";

const memory = { id: "a", status: "local" as const, segments: [], error: null };
const idle = new Set<string>();

test("dos subidas simultáneas solo afectan a sus propios recuerdos locales", () => {
  const active = new Set(["a", "b"]);
  const other = { ...memory, id: "b" };
  const third = { ...memory, id: "c" };
  for (const c of [memory, other]) {
    assert.equal(memoryStatus(c, active).label, "Subiendo al servidor…");
    assert.equal(memoryStatus(c, active).action, undefined);
  }
  assert.deepEqual(memoryStatus(third, active), memoryStatus(third, idle));
  assert.equal(
    memoryStatus(third, active).action,
    "Enviar para procesar con IA",
  );
  active.delete("a");
  assert.equal(memoryStatus(memory, active).uploading, false);
  assert.equal(memoryStatus(other, active).uploading, true);
});

test("al recibir la respuesta del servidor prevalece el estado del análisis", () => {
  const active = new Set(["a", "b"]);
  for (const [status, label] of [
    ["queued", "En cola"],
    ["transcribing", "Transcribiendo"],
    ["extracting", "Organizando recuerdos"],
    ["ready", "Listo"],
  ] as const) {
    const result = memoryStatus({ ...memory, status }, active);
    assert.equal(result.label, label);
    assert.equal(result.uploading, false);
    assert.equal(result.action, undefined);
  }
});

test("un fallo muestra el diagnóstico y permite reintentar si el servidor lo admite", () => {
  const failed = {
    ...memory,
    status: "failed" as const,
    error: "No se pudo generar el resumen.",
  };
  assert.equal(processingMessage(failed), failed.error);
  assert.match(
    processingMessage({ ...failed, error: null }),
    /vuelve a intentarlo/,
  );
  for (const audioAvailable of [true, false]) {
    const result = memoryStatus({ ...failed, audioAvailable }, new Set(["b"]));
    assert.equal(result.label, "Requiere atención");
    assert.equal(result.action, "Reintentar procesamiento");
  }
});

test("si se perdió la transcripción y no se conserva audio, no ofrece un reintento imposible", () => {
  const failed = {
    ...memory,
    status: "failed" as const,
    audioAvailable: false,
    canRetry: false,
  };
  const result = memoryStatus(failed, idle);
  assert.equal(result.action, undefined);
  assert.equal(result.audio, "Audio no disponible");
  assert.match(processingMessage(failed), /importarlo/);
});

test("solo transcripción es compatible con un análisis terminado y sin acciones pendientes", () => {
  const ready = {
    ...memory,
    status: "ready" as const,
    audioAvailable: false,
    segments: [{ id: "s", start: 0, end: 1, text: "Hola", speaker: null }],
  };
  const result = memoryStatus(ready, new Set(["b"]));
  assert.equal(result.label, "Listo");
  assert.equal(result.audio, "Solo transcripción");
  assert.equal(result.action, undefined);
  assert.equal(processingMessage(ready), "");
});

test("la espera por cuota no se confunde con un fallo definitivo", () => {
  const queued = {
    ...memory,
    status: "queued" as const,
    error: "Límite de IA alcanzado.",
  };
  assert.match(processingMessage(queued), /Límite de IA alcanzado.*en cola/);
  assert.equal(memoryStatus(queued, idle).action, undefined);
});

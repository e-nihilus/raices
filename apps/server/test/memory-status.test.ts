import assert from "node:assert/strict";
import test from "node:test";
import {
  memoryDescription,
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

test("el nombre distingue recuerdos homónimos y anuncia la subida en curso", () => {
  const item = {
    title: "Verano",
    createdAt: new Date(2026, 6, 2, 12).toISOString(),
    duration: 3661.8,
  };
  const status = memoryStatus(memory, new Set(["a"]));
  const name = memoryDescription(item, status);
  assert.match(name, /Verano\. Subiendo al servidor…\. 2 de julio de 2026/);
  assert.match(name, /1 hora, 1 minuto, 1 segundo$/);
  assert.notEqual(
    name,
    memoryDescription(
      { ...item, createdAt: new Date(2026, 6, 2, 13).toISOString() },
      status,
    ),
  );
  assert.match(
    memoryDescription({ ...item, duration: 7322 }, status),
    /2 horas, 2 minutos, 2 segundos$/,
  );
});

test("los metadatos ausentes no ocultan el estado ni la falta de audio", () => {
  const status = memoryStatus(
    { ...memory, status: "failed", audioAvailable: false },
    idle,
  );
  for (const duration of [0, -1, NaN, Infinity]) {
    assert.equal(
      memoryDescription({ title: "Verano", createdAt: "", duration }, status),
      "Verano. Requiere atención. Fecha desconocida. Duración desconocida. Audio no disponible",
    );
  }
  assert.match(
    memoryDescription(
      { title: "Verano", createdAt: "", duration: 0.3 },
      status,
    ),
    /Menos de un segundo/,
  );
});

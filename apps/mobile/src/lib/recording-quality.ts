import type { createRecordingClock } from "./recording-clock";

export const qualityMessages = {
  silence: "Apenas se oye sonido. Comprueba el micrófono.",
  quiet: "El volumen es bajo. Acerca el micrófono a quien habla.",
  space: "Queda poco espacio. Guarda pronto la grabación.",
  input: "Ha cambiado la entrada de audio. Comprueba el nivel.",
  devices: "Han cambiado los micrófonos disponibles. Comprueba el nivel.",
};

// All times use recorded audio, excluding pauses. Only changes to the visible
// notice notify React, independently of the waveform and elapsed time.
export function createRecordingQuality() {
  let message = "";
  const listeners = new Set<() => void>();
  let lowSpace = false;
  let input: string | undefined;
  let routeMessage = "";
  let routeUntil = -Infinity;
  let nextRouteNotice = 0;
  let last = -Infinity;
  let quietSince: number | undefined;
  let silentSince: number | undefined;
  let recoveredSince: number | undefined;
  let nextLevelNotice = 0;
  let level = "";

  function render() {
    const next = lowSpace
      ? qualityMessages.space
      : last < routeUntil
        ? routeMessage
        : level;
    if (message === next) return;
    message = next;
    for (const listener of listeners) listener();
  }
  function resetLevel() {
    quietSince = silentSince = recoveredSince = undefined;
    level = "";
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => message,
    space(bytes: number) {
      if (!Number.isFinite(bytes) || bytes < 0) return;
      lowSpace = bytes < (lowSpace ? 96 : 64) * 1024 * 1024;
      render();
    },
    input(value: string, devicesOnly = false) {
      if (!value || value === input) return;
      if (input !== undefined) {
        resetLevel();
        if (last >= nextRouteNotice) {
          nextRouteNotice = last + 30000;
          routeMessage = devicesOnly
            ? qualityMessages.devices
            : qualityMessages.input;
          routeUntil = last + 8000;
        }
      }
      input = value;
      render();
    },
    sample(ms: number, running: boolean, db?: number) {
      if (ms - last > 2000 || ms < last) resetLevel();
      last = ms;
      if (!running || db == null || !Number.isFinite(db)) {
        resetLevel();
        if (!running) routeUntil = -Infinity;
      } else if (db < -45) {
        recoveredSince = undefined;
        quietSince ??= ms;
        silentSince = db < -65 ? (silentSince ?? ms) : undefined;
        if (!level && ms >= nextLevelNotice) {
          if (silentSince !== undefined && ms - silentSince >= 15000)
            level = qualityMessages.silence;
          else if (ms - quietSince >= 20000) level = qualityMessages.quiet;
          if (level) nextLevelNotice = ms + 60000;
        }
      } else {
        quietSince = silentSince = undefined;
        recoveredSince ??= ms;
        if (ms - recoveredSince >= 2000) resetLevel();
      }
      render();
    },
  };
}

export function monitorRecording(
  clock: ReturnType<typeof createRecordingClock>,
  quality: ReturnType<typeof createRecordingQuality>,
  readSpace: () => Promise<number | undefined>,
  readInput?: () => Promise<string | undefined>,
  devicesOnly = false,
) {
  let active = true;
  let spaceDue = 0;
  let inputDue = 0;
  let readingInput = false;
  let readingSpace = false;
  function tick() {
    const {
      durationMillis: ms,
      isRecording,
      metering,
      inputRevision,
    } = clock.sample();
    quality.sample(ms, isRecording, metering);
    if (!isRecording) return;
    if (inputRevision != null) quality.input(String(inputRevision));
    if (ms >= spaceDue && !readingSpace) {
      spaceDue = ms + 30000;
      readingSpace = true;
      void readSpace()
        .then((bytes) => {
          if (active && bytes != null) quality.space(bytes);
        })
        .catch(() => {})
        .finally(() => {
          readingSpace = false;
        });
    }
    if (readInput && ms >= inputDue && !readingInput) {
      inputDue = ms + 3000;
      readingInput = true;
      void readInput()
        .then((id) => {
          if (active && clock.running() && id) quality.input(id, devicesOnly);
        })
        .catch(() => {})
        .finally(() => {
          readingInput = false;
        });
    }
  }
  tick();
  const unsubscribe = clock.subscribe(tick);
  return () => {
    active = false;
    unsubscribe();
  };
}

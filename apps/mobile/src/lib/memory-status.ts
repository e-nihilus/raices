import type { Conversation, ConversationStatus } from "@raices/shared";

const labels: Record<ConversationStatus, string> = {
  local: "Guardada en este dispositivo",
  queued: "En cola",
  transcribing: "Transcribiendo",
  extracting: "Organizando recuerdos",
  ready: "Listo",
  failed: "Requiere atención",
};

type Memory = Pick<
  Conversation,
  "id" | "status" | "audioAvailable" | "canRetry" | "error" | "segments"
>;

export function memoryStatus(c: Memory, uploadingIds: ReadonlySet<string>) {
  const uploading = c.status === "local" && uploadingIds.has(c.id);
  const label = uploading ? "Subiendo al servidor…" : labels[c.status];
  const audio =
    c.audioAvailable === false
      ? c.segments.length
        ? "Solo transcripción"
        : "Audio no disponible"
      : undefined;
  const action =
    c.canRetry === false || uploading
      ? undefined
      : c.status === "local"
        ? "Enviar para procesar con IA"
        : c.status === "failed"
          ? "Reintentar procesamiento"
          : undefined;
  return { label, audio, action, uploading };
}

export function processingMessage(c: Memory, aiConfigured?: boolean) {
  switch (c.status) {
    case "local":
      return "Este audio solo está en este dispositivo. Antes de cambiar de teléfono o desinstalar Origins, envíalo o guarda una copia ZIP con contraseña.";
    case "queued":
      if (c.error) return c.error + " El análisis sigue en cola.";
      return aiConfigured === false
        ? "El análisis está pendiente de que se configure la IA en el servidor."
        : "Puedes salir de esta pantalla mientras esperas el análisis.";
    case "transcribing":
      return "Origins está convirtiendo la conversación en texto.";
    case "extracting":
      return "Origins está identificando los datos y acontecimientos de la conversación.";
    case "failed":
      return (
        c.error ||
        (c.canRetry === false
          ? "No se puede repetir el análisis. Si conservas el original, vuelve a importarlo."
          : "No se pudo completar el análisis. Comprueba la conexión y vuelve a intentarlo.")
      );
    case "ready":
      return "";
  }
}

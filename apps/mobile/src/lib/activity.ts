import type { Conversation, FamilyDocument, Library } from "@raices/shared";
import { memoryStatus } from "./memory-status";

export const groups = {
  failed: "Con errores",
  active: "En curso",
  pending: "Copias pendientes",
  done: "Completados",
};
export type Group = keyof typeof groups;
export type Job = Conversation | FamilyDocument;
export type Activity = { key: string; item: Job; group: Group; label: string };

const documentLabels = {
  queued: "En cola",
  reading: "Leyendo documento",
  extracting: "Identificando personas y relaciones",
  ready: "Análisis terminado",
  failed: "Error de análisis",
};

export function activity(
  data: Library,
  uploading: ReadonlySet<string>,
  includeDemo = false,
) {
  const rows: Record<Group, Activity[]> = {
    failed: [],
    active: [],
    pending: [],
    done: [],
  };
  const seen = new Set<string>();
  function add(item: Job) {
    const audio = "segments" in item;
    if (audio && item.demo && !includeDemo) return;
    const key = (audio ? "audio:" : "document:") + item.id;
    if (seen.has(key)) return;
    seen.add(key);
    const group =
      item.status === "failed"
        ? "failed"
        : item.status === "ready"
          ? "done"
          : item.status === "local" && !uploading.has(item.id)
            ? "pending"
            : "active";
    const label = audio
      ? memoryStatus(item, uploading).label
      : documentLabels[item.status];
    rows[group].push({ key, item, group, label });
  }
  data.conversations.forEach(add);
  data.documents?.forEach(add);
  for (const list of Object.values(rows))
    list.sort((a, b) => b.item.createdAt.localeCompare(a.item.createdAt));
  return rows;
}

// A lost response can leave the local copy marked as failed after the server
// has already queued the job. Verify the current state before posting again.
export function canRetryJob(item: Job) {
  return (
    item.status === "failed" && !("segments" in item && item.canRetry === false)
  );
}

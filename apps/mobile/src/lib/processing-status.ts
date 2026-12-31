import {
  activeStatus,
  statusBatchSize,
  statusResponse,
  type Library,
  type ProcessingStatus,
  type StatusRequest,
} from "@raices/shared";

export function hasActiveJobs(data: Library) {
  return (
    data.conversations.some((item) => activeStatus(item.status)) ||
    !!data.documents?.some((item) => activeStatus(item.status))
  );
}

type Result = "refresh" | "unchanged" | Library;
const key = (item: StatusRequest[number]) => item.kind + ":" + item.id;

export async function checkProcessing(
  data: Library,
  read: (batch: StatusRequest) => Promise<unknown>,
  stale: () => boolean,
): Promise<Result> {
  const active = [
    ...data.conversations
      .filter((item) => activeStatus(item.status))
      .map((item) => ({ kind: "audio" as const, item })),
    ...(data.documents ?? [])
      .filter((item) => activeStatus(item.status))
      .map((item) => ({ kind: "document" as const, item })),
  ];
  const changed = new Map<string, ProcessingStatus>();
  for (let i = 0; i < active.length; i += statusBatchSize) {
    if (stale()) return "unchanged";
    const batch = active.slice(i, i + statusBatchSize);
    const reply = statusResponse.parse(
      await read(batch.map(({ kind, item }) => ({ kind, id: item.id }))),
    );
    if (stale()) return "unchanged";
    const rows = new Map(reply.map((row) => [key(row), row]));
    for (const { kind, item } of batch) {
      const row = rows.get(key({ kind, id: item.id }));
      // A missing record may have been deleted or withdrawn from this family.
      if (
        !row ||
        !activeStatus(row.status) ||
        row.revision !== item.processingRevision
      )
        return "refresh";
      if (row.status !== item.status) changed.set(key(row), row);
    }
  }
  if (!changed.size) return "unchanged";
  return {
    ...data,
    conversations: data.conversations.map((c) => {
      const row = changed.get("audio:" + c.id);
      return row?.kind === "audio" ? { ...c, status: row.status } : c;
    }),
    documents: data.documents?.map((d) => {
      const row = changed.get("document:" + d.id);
      return row?.kind === "document" ? { ...d, status: row.status } : d;
    }),
  };
}

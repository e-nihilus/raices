import type { Library } from "@raices/shared";
import type { LibraryStore } from "../lib/library-store";
import { apiUrl, request } from "../lib/api";
import { removeAudio, shareJson, audioSize } from "../lib/audio-files";
import { backup, releasable, storageReport } from "../lib/backup";
import { demoLibrary } from "../lib/demo";

export function libraryExports(
  { current, scope, commit }: LibraryStore,
  uploading: { current: Set<string> },
  user: string | null,
  demo: boolean,
  recording: boolean,
) {
  const cleanCopies = async (ids: string[]) => {
    if (!user || demo || !apiUrl || uploading.current.size || recording)
      throw Error("Espera a que termine la grabación o la subida.");
    const generation = scope.current;
    const chosen = new Set(ids);
    const sizes = new Map<string, number>();
    for (const c of current.current.conversations) {
      if (chosen.has(c.id) && c.audioUri && c.status === "ready") {
        const bytes = await audioSize(c.audioUri);
        if (bytes) sizes.set(c.id, bytes);
      }
    }
    const report = await storageReport();
    if (generation !== scope.current) return 0;
    const candidates = releasable(current.current, report, sizes);
    let count = 0;
    for (const c of candidates) {
      if (generation !== scope.current) break;
      if (uploading.current.has(c.id) || !c.audioUri) continue;
      await removeAudio(c.audioUri);
      if (generation !== scope.current) break;
      await commit((prev) => ({
        ...prev,
        conversations: prev.conversations.map((x) =>
          x.id === c.id && x.audioUri === c.audioUri
            ? { ...x, audioUri: undefined }
            : x,
        ),
      }));
      count++;
    }
    return count;
  };
  const exportComplete = async (
    progress: (value: string) => void,
    cancelled: () => boolean,
    password?: string,
    selection?: readonly string[],
  ) => {
    const generation = scope.current;
    if (demo || recording || uploading.current.size)
      throw Error("Termina la grabación o la subida antes de exportar.");
    return backup(
      current.current,
      progress,
      () => {
        if (cancelled()) throw Error("Copia cancelada.");
        if (selection && uploading.current.size)
          throw Error("Ha empezado una subida. Vuelve a preparar la copia.");
        if (generation !== scope.current)
          throw Error("La sesión ha cambiado. Vuelve a exportar.");
      },
      password,
      selection,
    );
  };
  const exportData = async () => {
    const generation = scope.current;
    if (!apiUrl && !demo) {
      await shareJson(
        JSON.stringify(
          {
            ...current.current,
            discoveries: undefined,
            conversations: current.current.conversations.map(
              ({ audioUri, ...record }) => record,
            ),
            exportedAt: new Date().toISOString(),
          },
          null,
          2,
        ),
      );
      return;
    }
    const remote = demo
      ? { ...demoLibrary, exportedAt: new Date().toISOString() }
      : await request<Library & { exportedAt: string }>("/export");
    if (generation !== scope.current) return;
    // Keep unsent recordings in the personal export, without restoring cached server data.
    const pending = current.current.conversations.filter(
      (c) => c.status === "local",
    );
    const known = !demo && pending.length ? (await storageReport()).files : [];
    if (generation !== scope.current) return;
    const knownAudio = new Set(
      known.filter((f) => f.kind === "audio").map((f) => f.id),
    );
    const local = demo
      ? []
      : pending
          .filter((c) => !knownAudio.has(c.id))
          .map(({ audioUri, ...record }) => record);
    await shareJson(
      JSON.stringify(
        { ...remote, conversations: [...remote.conversations, ...local] },
        null,
        2,
      ),
    );
  };

  return { exportData, cleanCopies, exportComplete };
}

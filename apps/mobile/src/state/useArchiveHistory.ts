import { useEffect, useRef, useState } from "react";
import { archiveHistoryKey } from "../lib/local-cleanup";
import { readPrivate } from "../lib/private-store";
import { cleanup } from "../lib/cleanup-device";
import {
  readArchiveHistory,
  type ArchiveHistory,
} from "../lib/archive-history";

// ArchiveContent remounts on account changes. Serialize rapid submissions
// and re-read storage before applying an edit, including bulk deletion.
export function useArchiveHistory(owner: string | null) {
  const [history, setHistory] = useState<ArchiveHistory>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    if (!owner) return;
    let active = true;
    void readPrivate(archiveHistoryKey(owner))
      .then((raw) => {
        if (active) {
          setHistory(readArchiveHistory(raw));
          setError("");
        }
      })
      .catch(() => {
        if (active)
          setError("No se pudo leer el historial. La copia se conserva.");
      });
    return () => {
      active = false;
    };
  }, [owner, attempt]);
  function update(edit: (h: ArchiveHistory) => ArchiveHistory) {
    if (!owner) return;
    const key = archiveHistoryKey(owner);
    queue.current = queue.current
      .then(async () => {
        const current = readArchiveHistory(await readPrivate(key));
        const next = edit(current);
        if (next !== current)
          await cleanup.write(owner, key, JSON.stringify(next));
        setHistory(next);
        setError("");
      })
      .catch(() =>
        setError("No se pudo actualizar el historial en este dispositivo."),
      );
  }
  return { history, update, error, retry: () => retry((n) => n + 1) };
}

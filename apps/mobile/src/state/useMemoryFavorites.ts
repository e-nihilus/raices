import { useEffect, useRef, useState } from "react";
import { cleanup } from "../lib/cleanup-device";
import { favoritesKey } from "../lib/local-cleanup";
import { readPrivate } from "../lib/private-store";

// The parent is keyed by account so a pending load cannot cross sessions.
export function useMemoryFavorites(owner: string) {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const writing = useRef(false);
  useEffect(() => {
    let active = true;
    async function load() {
      const values: unknown = JSON.parse(
        (await readPrivate(favoritesKey(owner))) ?? "[]",
      );
      if (
        !Array.isArray(values) ||
        !values.every((id) => typeof id === "string")
      )
        throw Error();
      if (active) {
        setIds(new Set(values));
        setReady(true);
      }
    }
    void load().catch(() => {
      if (active)
        setError("No se pudieron leer los favoritos de este dispositivo.");
    });
    return () => {
      active = false;
    };
  }, [owner]);
  async function toggle(id: string) {
    if (!ready || writing.current) return;
    writing.current = true;
    setReady(false);
    const next = new Set(ids);
    if (!next.delete(id)) next.add(id);
    try {
      await cleanup.write(
        owner,
        favoritesKey(owner),
        JSON.stringify([...next]),
      );
      setIds(next);
      setError("");
    } catch {
      setError(
        "No se pudo guardar el cambio en favoritos. Vuelve a intentarlo.",
      );
    } finally {
      writing.current = false;
      setReady(true);
    }
  }
  return { ids, ready, error, toggle };
}

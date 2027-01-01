import { useEffect, useRef, useState } from "react";
import { changeFavorites } from "../lib/memory-batch";
import { cleanup } from "../lib/cleanup-device";
import { favoritesKey } from "../lib/local-cleanup";
import { readPrivate } from "../lib/private-store";

// The parent is keyed by account so a pending load cannot cross sessions.
export function useMemoryFavorites(
  owner: string,
  available: ReadonlyMap<string, unknown>,
) {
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
  async function apply(selected: readonly string[], add: boolean) {
    if (!ready || writing.current) return;
    writing.current = true;
    setReady(false);
    setError("");
    try {
      return await changeFavorites(
        selected,
        available,
        ids,
        add,
        async (next) => {
          await cleanup.write(
            owner,
            favoritesKey(owner),
            JSON.stringify([...next]),
          );
          setIds(next);
        },
      );
    } finally {
      writing.current = false;
      setReady(true);
    }
  }
  async function toggle(id: string) {
    const result = await apply([id], !ids.has(id));
    if (result && !result.get(id)?.ok)
      setError(
        "No se pudo guardar el cambio en favoritos. Vuelve a intentarlo.",
      );
  }
  return { ids, ready, error, toggle, apply };
}

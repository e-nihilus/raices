import { useEffect, useRef, useState } from "react";
import { cleanup } from "../lib/cleanup-device";
import { deferralsKey } from "../lib/local-cleanup";
import { readPrivate } from "../lib/private-store";
import { readDeferrals } from "../lib/review-queue";

// The library provider is mounted separately for each signed-in account.
export function useReviewDeferrals(owner: string | null) {
  const [saved, setSaved] = useState<{
    owner: string;
    ids: ReadonlySet<string>;
  }>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const writing = useRef(false);
  const ids = owner && saved?.owner === owner ? saved.ids : undefined;
  useEffect(() => {
    let active = true;
    if (!owner) return;
    void readPrivate(deferralsKey(owner))
      .then((raw) => {
        if (active) {
          setSaved({ owner, ids: readDeferrals(raw) });
          setFailed(false);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [owner, attempt]);
  async function update(id: string | string[] | null, defer: boolean) {
    if (!ids || !owner || writing.current) return false;
    writing.current = true;
    const next = new Set(ids);
    if (id === null) next.clear();
    else if (Array.isArray(id)) {
      for (const key of id) next.delete(key);
    } else if (defer) next.add(id);
    else next.delete(id);
    try {
      await cleanup.write(
        owner,
        deferralsKey(owner),
        JSON.stringify([...next]),
      );
      setSaved({ owner, ids: next });
      return true;
    } catch {
      throw Error(
        "No se pudo guardar el cambio en este dispositivo. Vuelve a intentarlo.",
      );
    } finally {
      writing.current = false;
    }
  }
  return {
    ids,
    failed,
    retry: () => {
      setFailed(false);
      retry((value) => value + 1);
    },
    defer: (id: string) => update(id, true),
    restore: (id?: string | string[]) => update(id ?? null, false),
  };
}

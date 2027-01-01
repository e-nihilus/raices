import { useEffect, useState } from "react";
import { cleanup } from "../lib/cleanup-device";
import { treeCardsKey } from "../lib/local-cleanup";
import { readPrivate } from "../lib/private-store";
import { readCards, type Cards } from "./tree-cards";

export function useTreeCards(owner: string | null, enabled: boolean) {
  const [saved, setSaved] = useState<{ owner: string | null; cards: Cards }>();
  const [history, setHistory] = useState<Cards[]>([]);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const load = async () => {
      try {
        const cards = owner
          ? readCards(await readPrivate(treeCardsKey(owner)))
          : {};
        if (active) {
          setSaved({ owner, cards });
          setHistory([]);
          setEditing(false);
          setError("");
        }
      } catch {
        if (active)
          setError("No se pudieron leer las posiciones de las fichas.");
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [owner, enabled]);
  const cards = saved?.owner === owner ? saved.cards : undefined;
  function save(next: Cards, undo = false) {
    if (!cards) return;
    setHistory((old) => (undo ? old.slice(0, -1) : [...old.slice(-19), cards]));
    setSaved({ owner, cards: next });
    setError("");
    if (owner)
      void cleanup
        .write(owner, treeCardsKey(owner), JSON.stringify(next))
        .catch(() =>
          setError("No se han guardado las posiciones en este dispositivo."),
        );
  }
  return {
    cards,
    editing,
    setEditing,
    error,
    save,
    undo: history.length
      ? () => save(history[history.length - 1], true)
      : undefined,
  };
}
export type TreeCards = ReturnType<typeof useTreeCards>;

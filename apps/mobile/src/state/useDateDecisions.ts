import { useEffect, useRef, useState } from "react";
import { useIsFocused } from "expo-router";
import {
  decide,
  readDecisions,
  type Decision,
  type DateGroup,
} from "../lib/date-decisions";
import { decisionsKey } from "../lib/local-cleanup";
import { readPrivate } from "../lib/private-store";
import { cleanup } from "../lib/cleanup-device";
import { useLibrary } from "./LibraryProvider";

export function useDateDecisions(enabled = true) {
  const { user, demo } = useLibrary();
  const owner = user ?? "local";
  const key = decisionsKey(owner);
  const focused = useIsFocused();
  const [saved, setSaved] = useState<{ key: string; rows: Decision[] }>();
  const [attempt, retry] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const rows = saved?.key === key ? saved.rows : undefined;
  useEffect(() => {
    if (!focused || demo || !enabled) return;
    let active = true;
    void readPrivate(key)
      .then((raw) => {
        if (!active || writing.current) return;
        setSaved({ key, rows: readDecisions(raw) });
        setError("");
      })
      .catch(() => {
        if (active)
          setError(
            "No se pudo leer el historial de decisiones. Se conserva la copia guardada.",
          );
      });
    return () => {
      active = false;
    };
  }, [key, focused, demo, enabled, attempt]);
  async function save(
    group: DateGroup,
    reference: string | null,
    note: string,
  ) {
    if (!rows || writing.current || demo) return false;
    writing.current = true;
    setBusy(true);
    try {
      const current = readDecisions(await readPrivate(key));
      if (JSON.stringify(rows) !== JSON.stringify(current)) {
        setSaved({ key, rows: current });
        setError(
          "El historial ha cambiado. Revisa la decisión más reciente antes de continuar.",
        );
        return false;
      }
      const next = decide(current, group, reference, note);
      if (next !== current)
        await cleanup.write(owner, key, JSON.stringify(next));
      setSaved({ key, rows: next });
      setError("");
      return true;
    } catch {
      setError("No se pudo guardar la decisión. Vuelve a intentarlo.");
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return { rows, error, busy, save, retry: () => retry((a) => a + 1) };
}

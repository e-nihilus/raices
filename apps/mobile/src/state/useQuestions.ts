import { useEffect, useRef, useState } from "react";
import { useIsFocused } from "expo-router";
import { readQuestions, saveQuestion, type Question } from "../lib/questions";
import { readPrivate } from "../lib/private-store";
import { cleanup } from "../lib/cleanup-device";
import { questionsKey } from "../lib/local-cleanup";

export function useQuestions(owner: string, editing: boolean) {
  const key = questionsKey(owner);
  const [rows, setRows] = useState<Question[]>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    let active = true;

    void readPrivate(key)
      .then((raw) => {
        const list = readQuestions(raw);
        if (active && !writing.current) {
          setRows((current) => (editing && current ? current : list));
        }
      })
      .catch(() => {
        if (active)
          setError(
            "No se pudieron leer tus preguntas. No se ha modificado la copia guardada.",
          );
      });
    return () => {
      active = false;
    };
  }, [key, attempt, editing, focused]);
  async function persist(q: Question, remove = false) {
    if (writing.current || !rows) return;
    writing.current = true;
    setBusy(true);
    setError("");
    try {
      const current = readQuestions(await readPrivate(key));
      if (JSON.stringify(current) !== JSON.stringify(rows)) {
        setError(
          "Las preguntas han cambiado. Vuelve a abrir la lista antes de guardar.",
        );
        return;
      }
      let next;
      try {
        next = remove
          ? rows.filter((row) => row.id !== q.id)
          : saveQuestion(rows, q);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Revisa los datos.");
        return;
      }
      await cleanup.write(owner, key, JSON.stringify(next));
      setRows(next);
      return true;
    } catch {
      setError("No se pudo guardar en este dispositivo. Vuelve a intentarlo.");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  return {
    rows,
    busy,
    error,
    persist,
    clearError: () => setError(""),
    retry: () => {
      setError("");
      setAttempt((n) => n + 1);
    },
  };
}

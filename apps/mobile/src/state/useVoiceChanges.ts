import { type VoiceBatch } from "@raices/shared";
import { useEffect, useRef, useState } from "react";
import { request } from "../lib/api";
import { useLibrary } from "./LibraryProvider";

import { postVoice, type VoiceRun } from "../lib/voice-request";
type Session = { id: string; count: number; createdAt: string };

export function useVoiceChanges(
  run: VoiceRun,
  setError: (error: string) => void,
  setNotice: (notice: string) => void,
) {
  const lib = useLibrary();
  const [latest, setLatest] = useState<Session | null>(null);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const changed = useRef(false);
  useEffect(() => {
    let mounted = true;
    void request<Session | null>("/family/voice/latest")
      .then((s) => {
        if (mounted && !changed.current) setLatest(s);
      })
      .catch(() => {
        if (mounted) setError("No se pudo consultar la última sesión de voz.");
      });
    return () => {
      mounted = false;
    };
  }, [setError]);
  const refresh = async () => {
    try {
      await lib.refresh();
    } catch {
      setError("El cambio se guardó. Actualiza la biblioteca para verlo.");
    }
  };
  const apply = (batch: VoiceBatch, clearDraft: () => void) =>
    run("Guardando cambios…", async () => {
      await postVoice("apply", batch);
      changed.current = true;
      setLatest({
        id: batch.id,
        count: batch.links.length,
        createdAt: new Date().toISOString(),
      });
      clearDraft();
      setConfirmUndo(false);
      setNotice("Cambios guardados en el árbol.");
      await refresh();
    });
  const undo = () =>
    run("Deshaciendo sesión…", async () => {
      if (!latest) return;
      await postVoice(latest.id + "/undo", {});
      changed.current = true;
      setLatest(null);
      setConfirmUndo(false);
      setNotice("Sesión deshecha. Se han retirado sus altas.");
      await refresh();
    });

  return { latest, confirmUndo, setConfirmUndo, apply, undo };
}

import { useEffect, useRef, useState } from "react";
import type { ConfirmedSave } from "../lib/confirmed-save";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Card, Copy } from "./ui";

const titles = {
  interview: "Entrevista guardada",
  document: "Documento guardado",
  correction: "Corrección guardada",
  review: "Revisión guardada",
};

export function SavedUpdate({
  save,
  onReady,
}: {
  save: ConfirmedSave;
  onReady: () => void;
}) {
  const { refreshAfterSave } = useLibrary();
  const [attempt, setAttempt] = useState(0);
  const [waiting, setWaiting] = useState(true);
  const ready = useRef(onReady);
  useEffect(() => {
    ready.current = onReady;
  }, [onReady]);

  const { kind } = save;
  const id = "id" in save ? save.id : "";
  useEffect(() => {
    let active = true;
    const target = kind === "correction" ? ({ kind } as const) : { kind, id };
    void refreshAfterSave(target).then((updated) => {
      if (!active) return;
      if (updated) ready.current();
      else setWaiting(false);
    });
    return () => {
      active = false;
    };
  }, [attempt, refreshAfterSave, kind, id]);

  return (
    <Card>
      <Copy kind="heading">{titles[kind]}</Copy>
      {waiting ? (
        <Copy>Actualizando la biblioteca…</Copy>
      ) : (
        <>
          <Copy>
            El servidor confirmó el guardado. La biblioteca de este dispositivo
            está pendiente de actualizar. No tienes que volver a enviar nada.
          </Copy>
          <Button
            label="Reintentar actualización"
            icon="refresh-cw"
            onPress={() => {
              setWaiting(true);
              setAttempt((n) => n + 1);
            }}
          />
        </>
      )}
    </Card>
  );
}

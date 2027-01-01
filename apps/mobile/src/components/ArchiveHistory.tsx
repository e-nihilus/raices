import { useState } from "react";
import { useLibrary } from "../state/LibraryProvider";
import type { useArchiveHistory } from "../state/useArchiveHistory";
import { Button, Card, Copy } from "./ui";
import { remember } from "../lib/archive-history";
import { requireAccount } from "../lib/api";

export function ArchiveHistory({
  store,
  question,
  resume,
}: {
  store: ReturnType<typeof useArchiveHistory>;
  question: string;
  resume: (q: string, edit: boolean) => void;
}) {
  const { user, refreshForReview } = useLibrary();
  const { history, update, error, retry } = store;
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [limit, setLimit] = useState(5);
  const [checking, setChecking] = useState(false);
  const [warning, warn] = useState("");
  const saved = history?.entries.some((e) => e.text === question && e.saved);
  async function reopen(text: string) {
    setChecking(true);
    warn("");
    try {
      if (user) {
        const data = await refreshForReview();
        if (!data) throw Error();
        requireAccount(user);
      }
      resume(text, false);
      setOpen(false);
    } catch {
      warn(
        "No se pudieron comprobar los permisos. Vuelve a intentarlo con conexión.",
      );
    } finally {
      setChecking(false);
    }
  }
  return (
    <>
      {!!error && (
        <>
          <Copy>{error}</Copy>
          <Button secondary label="Reintentar historial" onPress={retry} />
        </>
      )}
      {!!history && (
        <>
          {!!question && (
            <Button
              secondary
              disabled={saved}
              label={saved ? "Consulta guardada" : "Guardar consulta"}
              onPress={() => update((h) => remember(h, question, true))}
            />
          )}
          <Button
            secondary
            icon="clock"
            disabled={checking}
            label={open ? "Cerrar historial" : "Historial de preguntas"}
            onPress={() => {
              setOpen(!open);
              setConfirm(false);
              warn("");
            }}
          />
          {open && (
            <Card>
              <Copy kind="heading">Historial de preguntas</Copy>
              <Copy kind="small">
                Solo se guarda la pregunta en esta cuenta y dispositivo. Al
                reabrirla se consultan de nuevo las fuentes disponibles. Puedes
                editarla antes de volver a preguntar.
              </Copy>
              <Copy kind="small">
                {history.automatic
                  ? "Se conservan las últimas 50 consultas y las que guardes expresamente."
                  : "Guardado automático desactivado. Puedes guardar consultas individuales."}
              </Copy>
              <Button
                secondary
                label={
                  history.automatic
                    ? "Desactivar historial automático"
                    : "Activar historial automático"
                }
                disabled={checking}
                onPress={() =>
                  update((h) => ({ ...h, automatic: !history.automatic }))
                }
              />
              {!!warning && <Copy>{warning}</Copy>}
              {checking && <Copy>Comprobando permisos…</Copy>}
              {!history.entries.length && (
                <Copy>Todavía no hay consultas guardadas.</Copy>
              )}
              {!!history.entries.length &&
                (confirm ? (
                  <>
                    <Copy>
                      Se borrarán todas las consultas, incluidas las guardadas
                      manualmente. Las preguntas pendientes se conservarán.
                    </Copy>
                    <Button
                      label="Confirmar borrado del historial"
                      onPress={() => {
                        update((h) => ({ ...h, entries: [] }));
                        setConfirm(false);
                      }}
                    />
                    <Button
                      secondary
                      label="Cancelar"
                      onPress={() => setConfirm(false)}
                    />
                  </>
                ) : (
                  <Button
                    secondary
                    label="Borrar historial"
                    disabled={checking}
                    onPress={() => setConfirm(true)}
                  />
                ))}
              {!confirm &&
                history.entries.slice(0, limit).map((entry) => (
                  <Card key={entry.text}>
                    <Copy kind="label">{entry.text}</Copy>
                    <Copy kind="small">
                      {new Date(entry.at).toLocaleString("es-ES")}
                      {entry.saved ? " · Guardada" : ""}
                    </Copy>
                    <Button
                      secondary
                      disabled={checking}
                      label="Reabrir consulta"
                      onPress={() => void reopen(entry.text)}
                    />
                    <Button
                      secondary
                      disabled={checking}
                      label="Continuar editando"
                      onPress={() => {
                        resume(entry.text, true);
                        setOpen(false);
                      }}
                    />
                    <Button
                      secondary
                      disabled={checking}
                      label="Eliminar consulta"
                      onPress={() =>
                        update((h) => ({
                          ...h,
                          entries: h.entries.filter(
                            (e) => e.text !== entry.text,
                          ),
                        }))
                      }
                    />
                  </Card>
                ))}
              {!confirm && history.entries.length > limit && (
                <Button
                  secondary
                  label="Ver más consultas"
                  onPress={() => setLimit((n) => n + 10)}
                />
              )}
            </Card>
          )}
        </>
      )}
    </>
  );
}

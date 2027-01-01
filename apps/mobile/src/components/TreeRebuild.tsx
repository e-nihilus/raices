import { useCallback, useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { formatTime, type TreeReview } from "@raices/shared";
import { request } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Card, Copy } from "./ui";

export function TreeRebuild() {
  const { refresh, data } = useLibrary();
  const [review, setReview] = useState<TreeReview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const count = data.conversations.filter(
    (c) => c.status === "ready" && c.segments.length,
  ).length;
  const load = useCallback(
    async (action?: "start" | { id: string; accept: boolean }) => {
      if (lock.current) return;
      lock.current = true;
      setBusy(true);
      setError("");
      try {
        const decision = typeof action === "object";
        const next = await request<TreeReview>(
          "/tree/rebuild" + (decision ? "/review" : ""),
          action
            ? {
                method: "POST",
                body: decision ? JSON.stringify(action) : undefined,
              }
            : {},
        );
        setReview(next);
        if (decision && action.accept) await refresh();
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : "No se pudo consultar la reconstrucción.",
        );
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [refresh],
  );
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load, count]);
  useEffect(() => {
    if (!review?.pending || error) return;
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [review?.pending, error, load]);
  return (
    <>
      <Card>
        <Copy kind="heading">Revisar vínculos familiares</Copy>
        <Copy>
          Cada nueva grabación procesada se compara con las transcripciones
          anteriores de tu familia. Revisa las citas antes de añadir un
          parentesco. Puedes repetir el análisis después de hacer correcciones.
        </Copy>
        {review?.total ? (
          <Copy kind="small" accessibilityLiveRegion="polite">
            Analizadas correctamente ·{" "}
            {review.total - review.pending - review.failed} de {review.total}
          </Copy>
        ) : null}
        {review?.failed ? (
          <Copy>
            Hay {review.failed} transcripciones que han cambiado o no se
            pudieron analizar. Vuelve a iniciar el análisis para incluirlas.
          </Copy>
        ) : null}
        {error ? (
          <>
            <Copy>{error}</Copy>
            <Button
              secondary
              label="Actualizar"
              disabled={busy}
              onPress={() => void load()}
            />
          </>
        ) : null}
        {review?.pending ? (
          <Copy>
            Puedes salir de esta pantalla. El análisis continuará en el
            servidor.
          </Copy>
        ) : (
          <>
            {review?.total && !review.proposals.length ? (
              <Copy>No hay propuestas pendientes.</Copy>
            ) : null}
            {review?.proposals.length ? (
              <Copy kind="small">
                Un nuevo análisis reemplaza las propuestas pendientes.
              </Copy>
            ) : null}
            <Button
              label={
                count
                  ? "Analizar transcripciones (" + count + ")"
                  : "Sin transcripciones disponibles"
              }
              disabled={busy || !count}
              onPress={() => void load("start")}
            />
          </>
        )}
      </Card>
      {!review?.pending &&
        review?.proposals.map((p) => (
          <Card key={p.id}>
            <Copy kind="heading">
              {p.to ? p.from + " · " + p.type + " de " + p.to : p.from}
            </Copy>
            {p.citations ? (
              <>
                <Copy kind="label">
                  Parentesco inferido ·{" "}
                  {new Set(p.citations.map((c) => c.conversationId)).size}{" "}
                  conversaciones
                </Copy>
                <Copy>{p.reason}</Copy>
                {p.citations.map((c, i) => (
                  <Card key={c.segmentId + "-" + i}>
                    <Copy kind="small">
                      {c.title} · {formatTime(c.start)}
                      {c.speaker ? " · " + c.speaker : ""}
                    </Copy>
                    <Copy>«{c.quote}»</Copy>
                    <Button
                      secondary
                      label="Ver fragmento"
                      onPress={() =>
                        router.push({
                          pathname: "/memory/[id]",
                          params: {
                            id: c.conversationId,
                            segment: c.segmentId,
                          },
                        })
                      }
                    />
                  </Card>
                ))}
              </>
            ) : (
              <>
                <Copy kind="small">{p.title}</Copy>
                <Copy>«{p.quote}»</Copy>
              </>
            )}
            {p.newPeople.length ? (
              <Copy kind="small">
                Se crearán fichas para {p.newPeople.join(" y ")}.
              </Copy>
            ) : null}
            <Button
              disabled={busy}
              label="Añadir al árbol"
              onPress={() => void load({ id: p.id, accept: true })}
            />
            <Button
              secondary
              disabled={busy}
              label="Descartar"
              onPress={() => void load({ id: p.id, accept: false })}
            />
          </Card>
        ))}
    </>
  );
}

import { useMemo, useState } from "react";
import { router } from "expo-router";
import { type Conversation } from "@raices/shared";
import { discoveries, minutes } from "../lib/discoveries";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Card, Copy } from "./ui";

export function DiscoveryToggle({ memory }: { memory: Conversation }) {
  const [show, setShow] = useState(false);
  return (
    <>
      <Button
        secondary
        label={show ? "Ocultar descubrimientos" : "Ver descubrimientos"}
        onPress={() => setShow(!show)}
      />
      {show && <DiscoverySummary memory={memory} />}
    </>
  );
}

export function DiscoverySummary({ memory: c }: { memory: Conversation }) {
  const { actualData, index } = useLibrary();
  const { before, after, added, mentions, doubts, seconds, ready } = useMemo(
    () => discoveries(actualData, c, index.people),
    [actualData, c, index],
  );
  const [limit, more] = useState(4);
  const [compare, toggle] = useState(false);
  const open = (section: string, segment?: string) =>
    router.push({
      pathname: "/memory/[id]",
      params: { id: c.id, section, segment },
    });
  const addedIds = new Set(added.map((p) => p.id));
  const people = [...added, ...mentions.filter((p) => !addedIds.has(p.id))];
  return (
    <Card>
      <Copy kind="heading">Descubrimientos</Copy>
      <Copy kind="label">
        {seconds === null
          ? "Duración del audio por conocer"
          : seconds === 0
            ? "Sin audio conservado"
            : minutes(seconds) + " de audio conservado"}{" "}
        · 1 historia
      </Copy>
      {ready ? (
        <Copy>
          {[
            before &&
              (added.length === 1
                ? "1 ficha nueva"
                : added.length + " fichas nuevas"),
            doubts.length === 1
              ? "1 duda abierta"
              : doubts.length + " dudas abiertas",
          ]
            .filter(Boolean)
            .join(" · ")}
        </Copy>
      ) : (
        <Copy kind="small">
          {c.status === "failed"
            ? "El análisis falló. No se han contado personas ni dudas."
            : "Las personas y las dudas aparecerán al terminar el análisis."}
        </Copy>
      )}
      {before && after ? (
        <>
          <Button
            secondary
            label={compare ? "Ocultar comparación" : "Comparar antes y después"}
            onPress={() => toggle(!compare)}
          />
          {compare && (
            <>
              <Copy kind="label">Antes de guardar → Con este recuerdo</Copy>
              <Copy kind="small">
                Solo se suma la aportación actual de esta historia a la
                biblioteca que tenías al guardarla.
              </Copy>
              <Copy>
                Audio · {minutes(before.seconds)} → {minutes(after.seconds)}
              </Copy>
              {!!after.unknown && (
                <Copy kind="small">
                  El total de audio omite las duraciones desconocidas.
                </Copy>
              )}
              <Copy>
                Historias · {before.stories} → {after.stories}
              </Copy>
              {ready && (
                <>
                  <Copy>
                    Personas · {before.people} → {after.people}
                  </Copy>
                  <Copy>
                    Dudas de recuerdos · {before.doubts} → {after.doubts}
                  </Copy>
                </>
              )}
            </>
          )}
        </>
      ) : (
        <Copy kind="small">
          No se guardaron las cifras anteriores en este dispositivo. Se muestra
          solo este recuerdo.
        </Copy>
      )}
      {ready && c.segments.length > 0 && (
        <Button
          secondary
          icon="book-open"
          label="Ver transcripción de la historia"
          onPress={() => open("transcript")}
        />
      )}
      {!!people.length && <Copy kind="label">Personas mencionadas</Copy>}
      {people.slice(0, limit).map((p) => (
        <Button
          secondary
          key={p.id}
          icon="user"
          label={
            (addedIds.has(p.id) ? "Nueva ficha · " : "Ver ficha · ") +
            (index.personName(p.id) ?? p.name)
          }
          onPress={() =>
            router.push({ pathname: "/person/[id]", params: { id: p.id } })
          }
        />
      ))}
      {!!doubts.length && <Copy kind="label">Dudas por resolver</Copy>}
      {doubts.slice(0, limit).map((d, i) => {
        const segment =
          d.segment && index.segments(c).has(d.segment) ? d.segment : undefined;
        return (
          <Button
            key={i}
            secondary
            label={d.label}
            onPress={() => open(d.section, segment)}
          />
        );
      })}
      {Math.max(doubts.length, people.length) > limit && (
        <Button
          secondary
          label="Ver más descubrimientos"
          onPress={() => more(limit + 8)}
        />
      )}
    </Card>
  );
}

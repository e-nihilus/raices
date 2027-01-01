import { useMemo, useState } from "react";
import { DateVersion } from "./DateVersion";
import { router } from "expo-router";
import { conflictingDates, type Conversation } from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Card, Copy } from "./ui";
import { AudioPlayer } from "./AudioPlayer";
import { versionKey } from "../lib/date-decisions";

export function SourceContrast({
  conversation: c,
}: {
  conversation: Conversation;
}) {
  const { data, recording, demo } = useLibrary();
  const dates = useMemo(() => conflictingDates(data, c.id), [data, c.id]);
  const [position, setPosition] = useState<number>();
  const report = c.interviewComparison;
  return (
    <>
      {!recording && c.originalCount ? (
        <Card>
          <Copy kind="heading">Respuestas originales</Copy>
          <Copy>
            Cada respuesta conserva su formato de grabación y se elimina junto
            con la entrevista.
          </Copy>
          {report && (
            <Copy kind="small">
              {report.reused
                ? "Se reutilizó la transcripción del único turno."
                : report.sameWords === null
                  ? "La comparación está incompleta. Hay transcripción individual de " +
                    report.available +
                    " de " +
                    report.total +
                    " respuestas."
                  : report.sameWords
                    ? "Las palabras de las dos lecturas coinciden."
                    : "Las dos lecturas difieren. Contrasta el audio antes de atribuir una frase."}
            </Copy>
          )}
          {report && !report.reused && (
            <Copy kind="small">
              Voces detectadas en la mezcla · {report.mixVoices}. Por turno ·{" "}
              {report.turnVoices.map((n) => n ?? "sin lectura").join(", ")}. Los
              números de voz de distintos turnos no identifican personas.
            </Copy>
          )}
          {Array.from({ length: c.originalCount }, (_, i) => (
            <Button
              key={i}
              secondary
              label={
                (position === i + 1 ? "Cerrar" : "Abrir") +
                " respuesta " +
                (i + 1)
              }
              onPress={() =>
                setPosition(position === i + 1 ? undefined : i + 1)
              }
            />
          ))}
          {position && (
            <AudioPlayer key={position} conversation={c} position={position} />
          )}
        </Card>
      ) : null}
      {dates.map((group) => (
        <Card key={JSON.stringify([group.personId, group.fact])}>
          <Copy kind="heading">
            {group.fact} de {group.name}
          </Copy>
          <Copy>
            Hay fechas diferentes. Compara las versiones y comprueba si alguna
            es aproximada.
          </Copy>
          {!demo && (
            <Button
              label="Comparar versiones"
              icon="list"
              onPress={() =>
                router.push({
                  pathname: "/contrast",
                  params: { personId: group.personId, fact: group.fact },
                })
              }
            />
          )}
          {group.versions.map((v) => (
            <DateVersion key={versionKey(v)} version={v} />
          ))}
        </Card>
      ))}
    </>
  );
}

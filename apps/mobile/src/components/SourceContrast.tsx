import { useMemo, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { conflictingDates, type Conversation } from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Card, Copy } from "./ui";
import { AudioPlayer } from "./AudioPlayer";
import { voiceMap, speakerContext } from "../lib/speaker-review";

export function SourceContrast({
  conversation: c,
}: {
  conversation: Conversation;
}) {
  const { data, recording } = useLibrary();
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
        <Card key={group.versions[0].claim + group.fact}>
          <Copy kind="heading">
            {group.fact} de {group.name}
          </Copy>
          <Copy>
            Hay fechas diferentes. Compara las versiones y comprueba si alguna
            es aproximada.
          </Copy>
          {group.versions.map((v) => {
            const recording = data.conversations.find((x) => x.id === v.source);
            const segment = recording?.segments.find((s) => s.id === v.segment);
            return (
              <View style={{ gap: 8 }} key={v.claim + v.year}>
                <Copy kind="label">
                  {v.year}
                  {v.approximate ? " aprox." : ""} · {v.title}
                </Copy>
                <Copy>«{v.quote}»</Copy>
                {recording && segment && (
                  <Copy kind="small">
                    {speakerContext(segment, voiceMap(recording), data.people)}
                  </Copy>
                )}
                <Button
                  secondary
                  label={"Abrir cita de " + v.year}
                  onPress={() =>
                    router.push(
                      v.document
                        ? {
                            pathname: "/document/[id]",
                            params: { id: v.source, citation: v.claim },
                          }
                        : {
                            pathname: "/memory/[id]",
                            params: { id: v.source, segment: v.segment },
                          },
                    )
                  }
                />
              </View>
            );
          })}
        </Card>
      ))}
    </>
  );
}

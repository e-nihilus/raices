import { useMemo } from "react";
import { View } from "react-native";
import { certaintyLabels, formatTime, type Conversation } from "@raices/shared";
import { savedResults } from "../lib/saved-memory";
import { useLibrary } from "../state/LibraryProvider";
import { Badge, Button, Card, Copy, styles } from "./ui";

export function SavedResults({
  memory: c,
  play,
}: {
  memory: Conversation;
  play?: (time: number) => void;
}) {
  const { index } = useLibrary();
  const { people, doubts, questions, moments } = useMemo(
    () => savedResults(c, index.people),
    [c, index],
  );
  return (
    <>
      <Card>
        <Copy kind="heading">Resumen</Copy>
        {c.summary.trim() ? (
          <Copy>{c.summary}</Copy>
        ) : (
          <Copy kind="small">
            {c.segments.length
              ? "No se generó un resumen. Puedes revisar la transcripción en el recuerdo."
              : "No se obtuvo una transcripción."}
          </Copy>
        )}
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          <Badge>
            {c.segments.length}{" "}
            {c.segments.length === 1 ? "fragmento" : "fragmentos"}
          </Badge>
          <Badge>
            {c.claims.length}{" "}
            {c.claims.length === 1 ? "dato detectado" : "datos detectados"}
          </Badge>
          <Badge>
            {c.events.length}{" "}
            {c.events.length === 1 ? "acontecimiento" : "acontecimientos"}
          </Badge>
        </View>
        {!!people.length && (
          <>
            <Copy kind="label">Personas mencionadas</Copy>
            <Copy>
              {people
                .slice(0, 6)
                .map((p) => p.name)
                .join(", ")}
              {people.length > 6 ? " y " + (people.length - 6) + " más" : ""}
            </Copy>
          </>
        )}
      </Card>
      {!!moments.length && (
        <Card>
          <Copy kind="heading">Momentos destacados</Copy>
          {moments.slice(0, 3).map(({ start, title }, i) => {
            const label = formatTime(start) + " · " + title;
            return play ? (
              <Button
                key={i}
                label={label}
                secondary
                icon="play-circle"
                onPress={() => play(start)}
              />
            ) : (
              <Copy key={i}>{label}</Copy>
            );
          })}
        </Card>
      )}
      {!!c.events.length && (
        <Card>
          <Copy kind="heading">Acontecimientos</Copy>
          {c.events.slice(0, 3).map((event) => (
            <View key={event.id} style={{ gap: 4 }}>
              <Copy kind="label">{event.description}</Copy>
              <Copy kind="small">
                {[event.year, event.place, certaintyLabels[event.certainty]]
                  .filter(Boolean)
                  .join(" · ")}
              </Copy>
            </View>
          ))}
        </Card>
      )}
      {!!doubts.length && (
        <Card>
          <Copy kind="heading">Dudas por resolver</Copy>
          {doubts.slice(0, 3).map((text) => (
            <Copy key={text}>{text}</Copy>
          ))}
          {doubts.length > 3 && (
            <Copy kind="small">
              Hay {doubts.length - 3} más en el recuerdo.
            </Copy>
          )}
        </Card>
      )}
      {!!questions.length && (
        <Card>
          <Copy kind="heading">Para la próxima conversación</Copy>
          {questions.slice(0, 2).map((text, i) => (
            <Copy key={i}>{text}</Copy>
          ))}
        </Card>
      )}
    </>
  );
}

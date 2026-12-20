import { View } from "react-native";
import { router } from "expo-router";
import {
  certaintyLabels,
  formatTime,
  reviewLabels,
  reasoningLabels,
} from "@raices/shared";
import { type personArchive, roleNames } from "../lib/person-archive";
import { Button, Badge, Card, Copy } from "./ui";
type Sources = ReturnType<typeof personArchive>;
type Source = Sources[number];
function open(
  source: Source,
  claim?: Source["claims"][number]["claim"],
  segment?: string,
) {
  const { item } = source;
  if ("segments" in item)
    router.push({
      pathname: "/memory/[id]",
      params: {
        id: item.id,
        segment: claim && "segmentId" in claim ? claim.segmentId : segment,
      },
    });
  else
    router.push({
      pathname: "/document/[id]",
      params: { id: item.id, citation: claim?.id },
    });
}
export function PersonArchive({
  sources,
  tab,
}: {
  sources: Sources;
  tab: "history" | "sources";
}) {
  const events = sources
    .flatMap((source) => source.events.map((entry) => ({ ...entry, source })))
    .sort((a, b) => (a.event.year ?? Infinity) - (b.event.year ?? Infinity));
  if (tab === "history")
    return (
      <>
        <Copy kind="heading">Acontecimientos vinculados</Copy>
        {!events.length && <Copy>No hay acontecimientos vinculados.</Copy>}
        {events.map(({ event, role, citation, source }) => (
          <Card key={event.id}>
            <Badge warm={role !== "subject"}>
              {roleNames[role]} · {event.year ?? "Fecha por conocer"}
            </Badge>
            <Copy kind="heading">{event.description}</Copy>
            {!!event.place && <Copy>{event.place}</Copy>}
            <Copy kind="small">
              {source.item.title} · {certaintyLabels[event.certainty]}
            </Copy>
            {!!citation && (
              <Copy kind="small">
                Cita · {certaintyLabels[citation.certainty]}
              </Copy>
            )}
            <Button
              secondary
              label="Ver fuente y cita"
              onPress={() => open(source, citation)}
            />
          </Card>
        ))}
      </>
    );
  return (
    <>
      <Copy kind="heading">Recuerdos y documentos</Copy>
      {!sources.length && <Copy>Aún no hay fuentes vinculadas.</Copy>}
      {sources.map((source) => {
        const { item, roles, claims, segments } = source;
        const audio = "segments" in item;
        return (
          <Card key={item.id}>
            <Copy kind="heading">{item.title}</Copy>
            <Copy kind="label">
              {audio ? "Recuerdo" : "Documento"} ·{" "}
              {roles.map((r) => roleNames[r]).join(" · ")}
            </Copy>
            <Button
              secondary
              label={audio ? "Abrir recuerdo" : "Abrir documento"}
              onPress={() => open(source)}
            />
            {claims.map(({ claim, tags }) => (
              <View key={claim.id} style={{ gap: 6 }}>
                <Copy kind="small">
                  {tags.map((t) => roleNames[t]).join(" · ")} ·{" "}
                  {certaintyLabels[claim.certainty]}
                </Copy>
                {claim.evidence && (
                  <Copy kind="small">
                    {reasoningLabels[claim.evidence.reasoning]} ·{" "}
                    {reviewLabels[claim.evidence.review]}
                  </Copy>
                )}
                <Copy>{claim.statement}</Copy>
                <Copy kind="small">“{claim.originalQuote ?? claim.quote}”</Copy>
                <Button
                  secondary
                  label={
                    audio
                      ? "Ir a la cita del audio"
                      : "Ir a la cita del documento"
                  }
                  onPress={() => open(source, claim)}
                />
              </View>
            ))}
            {segments
              .filter(
                (s) =>
                  !claims.some(
                    ({ claim }) =>
                      "segmentId" in claim && claim.segmentId === s.id,
                  ),
              )
              .map((s) => (
                <View key={s.id} style={{ gap: 4 }}>
                  <Copy kind="small">“{s.originalText ?? s.text}”</Copy>
                  <Button
                    secondary
                    label={"Ir al fragmento · " + formatTime(s.start)}
                    onPress={() => open(source, undefined, s.id)}
                  />
                </View>
              ))}
          </Card>
        );
      })}
    </>
  );
}

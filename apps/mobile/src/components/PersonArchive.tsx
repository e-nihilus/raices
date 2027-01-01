import { Excerpts } from "./ClaimSource";
import { useLibrary } from "../state/LibraryProvider";
import { PersonSection } from "./PersonSection";
import { router } from "expo-router";
import {
  certaintyLabels,
  formatTime,
  reviewLabels,
  reasoningLabels,
} from "@raices/shared";
import { type personArchive, roleNames } from "../lib/person-archive";
import { Button, Badge, Copy } from "./ui";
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
  const { index } = useLibrary();
  const events = sources
    .flatMap((source) => source.events.map((entry) => ({ ...entry, source })))
    .sort((a, b) => (a.event.year ?? Infinity) - (b.event.year ?? Infinity));
  if (tab === "history")
    return (
      <>
        {!events.length && <Copy>No hay acontecimientos vinculados.</Copy>}
        {events.map(({ event, role, citation, source }) => (
          <PersonSection
            key={event.id}
            title={event.description}
            summary={[event.year ?? "Fecha por conocer", event.place]
              .filter(Boolean)
              .join(" · ")}
          >
            <Badge warm={role !== "subject"}>{roleNames[role]}</Badge>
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
              label={citation ? "Ver fuente y cita" : "Abrir fuente"}
              onPress={() => open(source, citation)}
            />
          </PersonSection>
        ))}
      </>
    );
  return (
    <>
      {!sources.length && <Copy>Aún no hay fuentes vinculadas.</Copy>}
      {sources.map((source) => {
        const { item, roles, claims, segments } = source;
        const audio = "segments" in item;
        return (
          <PersonSection
            key={item.id}
            title={item.title}
            summary={[
              audio ? "Recuerdo" : "Documento",
              ...roles.map((r) => roleNames[r]),
              claims.length
                ? claims.length + (claims.length === 1 ? " dato" : " datos")
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            <Button
              secondary
              label={audio ? "Abrir recuerdo" : "Abrir documento"}
              onPress={() => open(source)}
            />
            {claims.map(({ claim, tags }) => (
              <PersonSection
                key={claim.id}
                title={claim.statement}
                summary={
                  (claim.originalStatement
                    ? "Interpretación corregida"
                    : "Dato interpretado") +
                  " · " +
                  (claim.certainty === "confirmed"
                    ? "Confirmado por la familia"
                    : certaintyLabels[claim.certainty])
                }
              >
                <Copy kind="small">
                  {tags.map((t) => roleNames[t]).join(" · ")}
                </Copy>
                {claim.evidence && (
                  <Copy kind="small">
                    {reasoningLabels[claim.evidence.reasoning]} ·{" "}
                    {reviewLabels[claim.evidence.review]}
                  </Copy>
                )}

                <Excerpts
                  claim={claim}
                  source={
                    audio
                      ? "segmentId" in claim
                        ? index.segments(item).get(claim.segmentId)
                        : undefined
                      : item
                  }
                />
                <Button
                  secondary
                  label={
                    audio
                      ? "Ir a la cita del audio"
                      : "Ir a la cita del documento"
                  }
                  onPress={() => open(source, claim)}
                />
              </PersonSection>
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
                <PersonSection
                  key={s.id}
                  title={`“${s.originalText ?? s.text}”`}
                  summary={formatTime(s.start)}
                >
                  <Button
                    secondary
                    label={"Ir al fragmento · " + formatTime(s.start)}
                    onPress={() => open(source, undefined, s.id)}
                  />
                </PersonSection>
              ))}
          </PersonSection>
        );
      })}
    </>
  );
}

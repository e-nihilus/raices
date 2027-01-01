import { router } from "expo-router";
import { View } from "react-native";
import { formatTime } from "@raices/shared";
import type { DateVersion as Version } from "../lib/date-decisions";
import { voiceMap, speakerContext } from "../lib/speaker-review";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Copy } from "./ui";

export function DateVersion({ version: v }: { version: Version }) {
  const { index } = useLibrary();
  const recording = v.document ? undefined : index.conversations.get(v.source);
  const doc = v.document ? index.documents.get(v.source) : undefined;
  const segment =
    recording && v.segment
      ? index.segments(recording).get(v.segment)
      : undefined;
  const date = recording?.createdAt ?? doc?.createdAt;
  const added =
    date && Number.isFinite(Date.parse(date))
      ? new Date(date).toLocaleDateString("es-ES")
      : undefined;
  return (
    <View style={{ gap: 8 }}>
      <Copy kind="heading">
        {v.year}
        {v.approximate ? " aprox." : ""} · {v.title}
      </Copy>
      <Copy kind="small">
        {[
          v.document ? "Documento" : "Testimonio",
          doc?.approximateDate &&
            "Fecha del documento · " + doc.approximateDate,
          doc?.author,
          added && (doc ? "Añadido el " : "Grabado el ") + added,
          recording &&
            segment &&
            speakerContext(segment, voiceMap(recording), index.people),
          segment && formatTime(segment.start),
        ]
          .filter(Boolean)
          .join(" · ")}
      </Copy>
      <Copy>«{v.quote}»</Copy>
      <Button
        secondary
        icon="book-open"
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
}

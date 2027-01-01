import { DiscoveryToggle } from "./DiscoverySummary";
import { InterviewReview } from "../components/InterviewReview";
import type { Conversation } from "@raices/shared";
import { formatTime } from "@raices/shared";
import { router } from "expo-router";
import { View } from "react-native";
import { ChapterIndex } from "./ChapterIndex";
import { MemoryReview } from "./ConversationReview";
import { MemoryProcessing } from "./MemoryProcessing";
import { SavedNotes } from "./RecordingNotes";
import { Button, Copy, colors } from "./ui";

export function MemorySummary({
  c,
  audioDuration,
  playable,
  jump,
  openTools,
}: {
  c: Conversation;
  audioDuration?: number;
  playable: boolean;
  jump: (time: number) => void;
  openTools: () => void;
}) {
  const duration = audioDuration
    ? Math.min(c.duration || audioDuration, audioDuration)
    : c.duration;
  return (
    <>
      <View style={{ gap: 8 }}>
        <Copy kind="title">{c.title}</Copy>
        <Copy kind="small">
          {new Date(c.createdAt).toLocaleDateString("es-ES", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })}{" "}
          ·{" "}
          {new Date(c.createdAt).toLocaleTimeString("es-ES", {
            hour: "2-digit",
            minute: "2-digit",
          })}
          {" · "}
          {duration ? `Duración: ${formatTime(duration)}` : "Audio importado"}
        </Copy>
      </View>

      <InterviewReview key={"review-" + c.id} memory={c} />
      <MemoryProcessing key={"processing-" + c.id} memory={c} />
      <Copy style={{ color: colors.muted }}>
        {c.summary || "Todavía no hay un resumen disponible."}
      </Copy>
      {(!!c.summary?.trim() || c.segments.length > 0) && (
        <Button
          icon="book-open"
          label="Leer historia"
          onPress={() =>
            router.push({
              pathname: "/reading/[id]",
              params: { id: c.id },
            })
          }
        />
      )}
      {!c.demo && <DiscoveryToggle key={"discovery-" + c.id} memory={c} />}
      <SavedNotes notes={c.recordingNotes} seek={playable ? jump : undefined} />
      <ChapterIndex
        duration={duration}
        memory={c}
        jump={playable ? jump : undefined}
      />
      {!c.demo && c.status !== "local" && <MemoryReview c={c} seek={jump} />}

      {!c.demo && (
        <Button
          secondary
          icon="sliders"
          label={
            c.status === "local"
              ? "Gestionar recuerdo"
              : "Correcciones, historial y permisos"
          }
          onPress={openTools}
        />
      )}
    </>
  );
}

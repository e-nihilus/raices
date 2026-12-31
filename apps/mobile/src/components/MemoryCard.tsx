import { useDevice } from "../state/DevicePreferences";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { formatTime, type Conversation } from "@raices/shared";
import { Badge, Card, Copy, Icon, colors, styles } from "./ui";
import { memoryStatus } from "../lib/memory-status";
import { useLibrary } from "../state/LibraryProvider";
export function MemoryCard({
  memory,
  compact = false,
}: {
  memory: Conversation;
  compact?: boolean;
}) {
  const { palette } = useDevice();
  const { uploadingIds } = useLibrary();
  const { label, audio, action } = memoryStatus(memory, uploadingIds);
  const hint =
    memory.status === "failed"
      ? action
        ? "Abre el recuerdo para revisar el error y reintentar el análisis."
        : "Abre el recuerdo para consultar el error y cómo recuperar la grabación."
      : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[`Abrir ${memory.title}`, label, audio]
        .filter(Boolean)
        .join(". ")}
      accessibilityHint={hint}
      onPress={() =>
        router.push({ pathname: "/memory/[id]", params: { id: memory.id } })
      }
    >
      <Card style={{ padding: compact ? 12 : 16, gap: 12 }}>
        <View style={styles.row}>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              backgroundColor: palette.mint,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Icon name="headphones" />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Copy
              kind="heading"
              style={{
                fontSize: compact ? 21 : 24,
                lineHeight: compact ? 26 : 30,
              }}
            >
              {memory.title}
            </Copy>
            <Copy kind="small" style={{ fontSize: 14, lineHeight: 21 }}>
              {new Date(memory.createdAt).toLocaleDateString("es-ES", {
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              ·{" "}
              {memory.duration
                ? formatTime(memory.duration)
                : "Audio importado"}
            </Copy>
          </View>
          <Icon name="chevron-right" size={20} />
        </View>
        {!compact && !!memory.summary && (
          <Copy numberOfLines={2} style={{ color: colors.muted }}>
            {memory.summary}
          </Copy>
        )}
        <View
          style={[
            styles.row,
            { flexWrap: "wrap", justifyContent: "space-between" },
          ]}
        >
          <Badge
            tone={
              memory.status === "failed"
                ? "error"
                : memory.status === "ready"
                  ? "success"
                  : "pending"
            }
            warm={memory.status === "failed"}
          >
            {label}
          </Badge>
          {audio && <Badge>{audio}</Badge>}
          {!!memory.participantIds?.length && (
            <Copy kind="small">
              {memory.participantIds.length}{" "}
              {memory.participantIds.length === 1
                ? "participante"
                : "participantes"}
            </Copy>
          )}
        </View>
        {hint && <Copy kind="small">{hint}</Copy>}
      </Card>
    </Pressable>
  );
}

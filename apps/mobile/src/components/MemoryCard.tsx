import { HighlightList } from "./ChapterIndex";
import { useState } from "react";
import { moments } from "../lib/memory-organization";
import { useDevice } from "../state/DevicePreferences";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { formatTime, type Conversation } from "@raices/shared";
import { Badge, Card, Copy, Icon, colors, styles } from "./ui";
import { memoryDescription, memoryStatus } from "../lib/memory-status";
import { useLibrary } from "../state/LibraryProvider";
export function MemoryCard({
  memory,
  compact = false,
  organization,
}: {
  memory: Conversation;
  compact?: boolean;
  organization?: {
    date?: string;
    excerpt?: string;
    favorite: boolean;
    ready: boolean;
    toggle: () => void;
  };
}) {
  const [expanded, setExpanded] = useState(false);
  const highlights = organization ? moments(memory) : [];
  const { palette } = useDevice();
  const { uploadingIds } = useLibrary();
  const status = memoryStatus(memory, uploadingIds);
  const { label, audio, action } = status;
  const description = memoryDescription(memory, status);
  const highlightLabel =
    highlights.length === 1 ? "1 destacado" : highlights.length + " destacados";
  const hint =
    memory.status === "failed"
      ? action
        ? "Abre el recuerdo para revisar el error y reintentar el análisis."
        : "Abre el recuerdo para consultar el error y cómo recuperar la grabación."
      : undefined;
  return (
    <Card style={{ padding: compact ? 12 : 16, gap: 12 }}>
      <Pressable
        style={{ gap: 12 }}
        accessibilityRole="button"
        accessibilityLabel={"Abrir " + description}
        accessibilityHint={
          [hint, organization?.date, organization?.excerpt]
            .filter(Boolean)
            .join(". ") || undefined
        }
        onPress={() =>
          router.push({ pathname: "/memory/[id]", params: { id: memory.id } })
        }
      >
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
        {organization?.date && (
          <Copy kind="small">Historia · {organization.date}</Copy>
        )}
        {organization?.excerpt ? (
          <Copy>«{organization.excerpt}»</Copy>
        ) : (
          !compact &&
          !!memory.summary && (
            <Copy numberOfLines={2} style={{ color: colors.muted }}>
              {memory.summary}
            </Copy>
          )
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
      </Pressable>
      {organization && (
        <View
          style={[
            styles.row,
            { flexWrap: "wrap", justifyContent: "space-between" },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              (organization.favorite
                ? "Quitar de favoritos"
                : "Añadir a favoritos") +
              " · " +
              description
            }
            accessibilityState={{
              selected: organization.favorite,
              disabled: !organization.ready,
            }}
            disabled={!organization.ready}
            onPress={organization.toggle}
            style={[
              styles.row,
              {
                minHeight: 48,
                paddingHorizontal: 8,
                borderRadius: 12,
                backgroundColor: organization.favorite
                  ? palette.mint
                  : palette.soft,
              },
            ]}
          >
            <Icon name="star" size={18} />
            <Copy kind="small">
              {organization.favorite ? "En favoritos" : "Añadir a favoritos"}
            </Copy>
          </Pressable>
          {!!highlights.length && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={highlightLabel + " · " + description}
              accessibilityState={{ expanded }}
              onPress={() => setExpanded(!expanded)}
              style={[styles.row, { minHeight: 48 }]}
            >
              <Copy kind="small">{highlightLabel}</Copy>
              <Icon name={expanded ? "chevron-up" : "chevron-down"} size={18} />
            </Pressable>
          )}
        </View>
      )}
      {expanded && <HighlightList memory={memory} />}
    </Card>
  );
}

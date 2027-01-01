import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { type Entry } from "../lib/collection";
import { canRetryJob } from "../lib/activity";
import { memoryExcerpt } from "../lib/memory-filters";
import { apiUrl } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";
import { MemoryCard } from "./MemoryCard";
import { Badge, Button, Card, Copy, Icon, styles } from "./ui";

export function CollectionCard({
  entry,
  date,
  query,
  favorite,
  ready,
  toggle,
  blocked,
  loading,
  retry,
}: {
  entry: Entry;
  date?: string;
  query: string;
  favorite: boolean;
  ready: boolean;
  toggle: () => void;
  blocked: boolean;
  loading: boolean;
  retry: () => void;
}) {
  const { index, demo } = useLibrary();
  const { item, group, label, kind } = entry;
  const failed = group === "failed";
  const audio = "segments" in item;
  return (
    <View style={{ gap: 8 }}>
      {audio ? (
        <MemoryCard
          memory={item}
          organization={{
            date,
            excerpt: memoryExcerpt(item, query, index.people),
            favorite,
            ready,
            toggle,
          }}
        />
      ) : (
        <Card tone={failed ? "warning" : undefined}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={"Abrir " + item.kind + " · " + item.title}
            onPress={() =>
              router.push({
                pathname: "/document/[id]",
                params: { id: item.id },
              })
            }
            style={{ gap: 10 }}
          >
            <View style={styles.row}>
              <Icon
                name={
                  kind === "photo"
                    ? "image"
                    : kind === "object"
                      ? "box"
                      : kind === "video"
                        ? "video"
                        : "file-text"
                }
              />
              <View style={{ flex: 1, gap: 4 }}>
                <Copy kind="heading">{item.title}</Copy>
                <Copy kind="small">
                  {item.kind} ·{" "}
                  {new Date(item.createdAt).toLocaleDateString("es-ES")}
                </Copy>
              </View>
              <Icon name="chevron-right" />
            </View>
            {!!date && <Copy kind="small">Historia · {date}</Copy>}
            {!date && !!item.approximateDate && (
              <Copy kind="small">
                Fecha aproximada · {item.approximateDate}
              </Copy>
            )}
            {!!item.summary && <Copy numberOfLines={2}>{item.summary}</Copy>}
            <Badge
              tone={failed ? "error" : group === "done" ? "success" : "pending"}
            >
              {label}
            </Badge>
          </Pressable>
          <Button
            secondary
            icon="star"
            disabled={!ready}
            label={favorite ? "Quitar de favoritos" : "Añadir a favoritos"}
            onPress={toggle}
          />
        </Card>
      )}
      {group !== "done" && !!item.error && <Copy>{item.error}</Copy>}
      {failed && !canRetryJob(item) && (
        <Copy>El audio ya no está disponible para repetir el análisis.</Copy>
      )}
      {!demo && !!apiUrl && canRetryJob(item) && (
        <Button
          label="Reintentar procesamiento"
          icon="refresh-cw"
          loading={loading}
          disabled={blocked}
          onPress={retry}
        />
      )}
    </View>
  );
}

import type { Conversation } from "@raices/shared";
import { useDevice } from "../../state/DevicePreferences";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import {
  Field as TextInput,
  Badge,
  Button,
  Copy,
  Empty,
  Screen,
  colors,
  styles,
} from "../../components/ui";
import { MemoryCard } from "../../components/MemoryCard";
import {
  groupMemories,
  memoryResults,
  type MemoryFilter,
} from "../../lib/memory-filters";
import { router } from "expo-router";
import { useLibrary } from "../../state/LibraryProvider";
function renderMemory({ item }: { item: Conversation }) {
  return <MemoryCard memory={item} />;
}
export default function Memories() {
  const { palette } = useDevice();
  const lib = useLibrary();
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState<MemoryFilter>("all");
  const { groups, filters } = useMemo(
    () => groupMemories(lib.data.conversations),
    [lib.data.conversations],
  );
  // El último trabajo del grupo puede terminar durante la sincronización.
  if (filter !== "all" && !groups[filter].length) setFilter("all");
  const pending = useMemo(() => {
    let count = 0;
    for (const memory of groups.all)
      for (const claim of memory.claims)
        if (claim.certainty !== "confirmed") count++;
    return count;
  }, [groups]);
  const { list, state } = useMemo(
    () => memoryResults(groups, filter, query, lib.index.matchesMemory),
    [groups, filter, query, lib.index],
  );
  return (
    <Screen
      list={{
        data: list,
        keyExtractor: (memory) => memory.id,
        renderItem: renderMemory,
        ListFooterComponent: lib.demo ? null : (
          <Button
            secondary
            label="Actualizar recuerdos"
            icon="refresh-cw"
            onPress={() => void lib.run(lib.refresh)}
          />
        ),
      }}
    >
      <View style={{ gap: 12 }}>
        <View style={[styles.row, { justifyContent: "space-between" }]}>
          <Copy kind="title">Tus recuerdos</Copy>
          <Badge>{lib.data.conversations.length}</Badge>
        </View>
        <Button
          secondary
          label="Cronología familiar"
          icon="calendar"
          onPress={() => router.push("/timeline" as never)}
        />
        {!lib.demo && pending > 0 && (
          <Button
            label={`Revisar ${pending} ${pending === 1 ? "dato pendiente" : "datos pendientes"}`}
            icon="message-circle"
            onPress={() => router.push("/review" as never)}
          />
        )}
        <TextInput
          accessibilityLabel="Buscar recuerdos"
          placeholder="Buscar por persona, lugar o palabra…"
          value={query}
          onChangeText={setQuery}
          style={styles.input}
          placeholderTextColor={colors.muted}
        />
        <View style={[styles.row, { gap: 8, flexWrap: "wrap" }]}>
          {filters.map(([key, label]) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === key }}
              onPress={() => setFilter(key)}
              style={{
                paddingVertical: 12,
                paddingHorizontal: 10,
                minHeight: 48,
                borderRadius: 12,
                backgroundColor: filter === key ? colors.primary : palette.soft,
              }}
            >
              <Copy
                kind="small"
                style={{
                  fontSize: 14,
                  fontFamily: "JakartaSemi",
                  color: filter === key ? "white" : colors.primary,
                }}
              >
                {label} ({groups[key].length})
              </Copy>
            </Pressable>
          ))}
        </View>
      </View>
      {state === "noFailures" && (
        <Copy kind="small">No hay recuerdos con errores de análisis.</Copy>
      )}
      {!!query.trim() && list.length > 0 && (
        <Copy kind="small" accessibilityLiveRegion="polite">
          {list.length === 1 ? "1 resultado" : list.length + " resultados"}
        </Copy>
      )}
      {state === "noMatch" && (
        <Empty
          title="No encontramos ese recuerdo"
          text="Prueba con otra palabra o borra la búsqueda."
          action={
            <Button
              label="Borrar búsqueda"
              icon="x"
              onPress={() => setQuery("")}
            />
          }
        />
      )}
      {state === "filtered" && (
        <Empty
          title="No hay coincidencias con este filtro"
          text="Hay recuerdos que coinciden con tu búsqueda en otros grupos."
          action={
            <Button
              label="Quitar filtro"
              icon="x"
              onPress={() => setFilter("all")}
            />
          }
        />
      )}
      {state === "empty" && (
        <Empty
          title="Todavía no tienes recuerdos"
          text="Empieza con una charla sencilla. Los recuerdos aparecerán aquí."
          action={
            <Button
              label="Grabar una conversación"
              icon="mic"
              onPress={() => void lib.run(lib.start)}
            />
          }
        />
      )}
    </Screen>
  );
}

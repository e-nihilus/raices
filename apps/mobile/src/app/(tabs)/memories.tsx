import { useDevice } from "../../state/DevicePreferences";
import { useState } from "react";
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
import { router } from "expo-router";
import { useLibrary } from "../../state/LibraryProvider";
export default function Memories() {
  const { palette } = useDevice();
  const lib = useLibrary();
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all");
  const pending = lib.data.conversations
    .flatMap((c) => c.claims)
    .filter((claim) => claim.certainty !== "confirmed").length;
  const list = lib.data.conversations.filter(
    (c) =>
      (filter === "all" ||
        (filter === "ready"
          ? ["ready", "local"].includes(c.status)
          : !["ready", "local"].includes(c.status))) &&
      `${c.title} ${c.summary} ${c.segments.map((s) => s.text).join(" ")}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <Screen>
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
          {[
            ["all", "Todos"],
            ["ready", "Guardados"],
            ["processing", "Procesando"],
          ].map(([key, label]) => (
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
                {label}
              </Copy>
            </Pressable>
          ))}
        </View>
      </View>
      {list.map((c) => (
        <MemoryCard key={c.id} memory={c} />
      ))}
      {!list.length && (
        <Empty
          title={
            query ? "No encontramos ese recuerdo" : "Cada voz merece quedarse"
          }
          text={
            query
              ? "Prueba con otra palabra."
              : "Empieza con una charla sencilla. Los recuerdos aparecerán aquí."
          }
          action={
            <Button
              label="Grabar una conversación"
              icon="mic"
              onPress={() => void lib.run(lib.start)}
            />
          }
        />
      )}
      {!lib.demo && (
        <Button
          secondary
          label="Actualizar recuerdos"
          icon="refresh-cw"
          onPress={() => void lib.run(lib.refresh)}
        />
      )}
    </Screen>
  );
}

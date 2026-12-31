import { useDevice } from "../state/DevicePreferences";
import { MediaAccess } from "../components/MediaAccess";
import { MemoryProcessing } from "../components/MemoryProcessing";
import { memoryStatus } from "../lib/memory-status";
import { useState } from "react";
import { View } from "react-native";
import {
  Field as TextInput,
  Badge,
  Button,
  Card,
  Copy,
  Icon,
  Screen,
  colors,
  styles,
} from "../components/ui";
import { router, useLocalSearchParams } from "expo-router";
import { useLibrary } from "../state/LibraryProvider";
export default function Saved() {
  const { id, subject } = useLocalSearchParams<{
    id: string;
    subject?: string;
  }>();
  const { palette } = useDevice();
  const lib = useLibrary();
  const c = lib.actualData.conversations.find((c) => c.id === id);
  const [title, setTitle] = useState("");
  const [titleChanged, setTitleChanged] = useState(false);
  if (!c)
    return (
      <Screen>
        <Copy>No se encuentra el recuerdo.</Copy>
        <Button label="Volver al inicio" onPress={() => router.replace("/")} />
      </Screen>
    );
  const { audio, label } = memoryStatus(c, lib.uploadingIds);
  const ready = c.status === "ready";
  const failed = c.status === "failed";
  return (
    <Screen title="Resumen de conversación">
      {!!subject && (
        <Card>
          <Copy>
            Sobre {lib.data.people.find((p) => p.id === subject)?.name} ·
            {c.status === "local"
              ? "Autoriza el vínculo cuando se haya subido el audio."
              : "Revisa los permisos del vínculo."}
          </Copy>
          <MediaAccess
            key={c.id + "-" + c.media?.revision}
            item={c}
            subject={subject}
          />
        </Card>
      )}
      <View style={{ alignItems: "center", gap: 22, paddingTop: 12 }}>
        <View
          style={{
            width: 72,
            height: 72,
            borderRadius: 65,
            backgroundColor: palette.mint,
            borderWidth: 4,
            borderColor: palette.soft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name={failed ? "alert-circle" : "check-circle"}
            color={failed ? palette.error : palette.primary}
            size={32}
          />
        </View>
        <Copy kind="title" style={{ textAlign: "center" }}>
          {c.title === "Una conversación familiar"
            ? "Tu conversación"
            : c.title}
        </Copy>
        {c.status !== "local" && (
          <Badge>
            {audio ??
              (ready ? "Audio guardado en el servidor" : "Audio recibido")}
          </Badge>
        )}
      </View>
      <MemoryProcessing key={c.id} memory={c} />
      <Card>
        <Copy kind="label">Título de la charla · Opcional</Copy>
        <TextInput
          accessibilityLabel="Título de la conversación"
          placeholder={
            c.title === "Una conversación familiar"
              ? "Escribe un título"
              : c.title
          }
          value={title}
          onChangeText={(value) => {
            setTitle(value);
            setTitleChanged(false);
          }}
          style={styles.input}
        />
        <Button
          secondary
          label="Guardar título"
          icon="edit-3"
          onPress={() =>
            void lib.run(async () => {
              await lib.rename(c.id, title);
              setTitleChanged(true);
            })
          }
          disabled={!title.trim()}
        />
        {titleChanged && (
          <Copy kind="small" style={{ color: colors.primary }}>
            Título cambiado
          </Copy>
        )}
      </Card>
      {ready && (
        <Card>
          <Badge tone="success">{label}</Badge>
          <Copy kind="heading">Resultados del análisis</Copy>
          {!!c.summary.trim() && <Copy>{c.summary}</Copy>}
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
        </Card>
      )}
      <Button
        label="Volver al inicio"
        icon="home"
        onPress={() => router.replace("/")}
      />
      <Button
        secondary
        label="Ver conversación y fuentes"
        icon="book-open"
        onPress={() =>
          router.replace({ pathname: "/memory/[id]", params: { id: c.id } })
        }
      />
    </Screen>
  );
}

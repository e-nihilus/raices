import { useDevice } from "../state/DevicePreferences";
import { MediaAccess } from "../components/MediaAccess";
import { apiUrl } from "../lib/api";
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
  return (
    <Screen title="Resumen de conversación">
      {!!subject && (
        <Card>
          <Copy>
            Sobre {lib.data.people.find((p) => p.id === subject)?.name} ·
            Autoriza el vínculo cuando se haya subido el audio.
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
          <Icon name="check-circle" size={32} />
        </View>
        <Copy kind="title" style={{ textAlign: "center" }}>
          {c.title === "Una conversación familiar"
            ? "Tu conversación"
            : c.title}
        </Copy>
        <Badge>
          {lib.networkBusy
            ? "Subiendo al servidor…"
            : c.status === "local"
              ? "Guardada en este dispositivo"
              : c.audioAvailable===false ? "Solo transcripción" : "Audio guardado en el servidor"}
        </Badge>
      </View>
      <Card>
        <Copy kind="label">Título de la charla · Opcional</Copy>
        <TextInput
          accessibilityLabel="Título de la conversación"
          placeholder={
            c.title === "Una conversación familiar"
              ? "Se propondrá un título al analizar la charla"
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
      <Card style={{ backgroundColor: colors.soft, borderWidth: 0 }}>
        <View style={styles.row}>
          <Icon name="sun" color={colors.terra} />
          <Copy kind="heading">
            {c.status === "local"
              ? "Audio local pendiente de envío"
              : c.status === "ready"
                ? "Recuerdos organizados"
                : "Organizando los recuerdos"}
          </Copy>
        </View>
        <Copy style={{ color: colors.muted }}>
          {c.status === "local"
            ? "Este audio solo está en este dispositivo. Antes de cambiar de teléfono o desinstalar Origins, envíalo o guarda una copia ZIP con contraseña."
            : c.status === "failed"
              ? "Revisa el error desde Recuerdos."
              : c.status === "ready"
                ? "Abre el recuerdo para consultar la transcripción y revisar los datos."
                : c.error?.startsWith("Límite de IA")
                  ? c.error+" El audio queda en cola."
                  : lib.aiConfigured
                  ? "El servidor procesará el audio y vinculará cada dato con su fragmento original. Puedes salir de esta pantalla."
                  : "El audio está en el servidor. Añade la clave de IA para iniciar la transcripción y la extracción de recuerdos."}
        </Copy>
        {c.status === "local" && !!apiUrl && !lib.networkBusy && (
          <Button
            label="Enviar para procesar con IA"
            icon="upload-cloud"
            disabled={lib.busy}
            onPress={() => void lib.run(() => lib.retry(c))}
          />
        )}
      </Card>
      <Card style={{ backgroundColor: "#e8f0e9", borderWidth: 0 }}>
        <View style={styles.row}>
          <Icon name="zap" color={colors.terra} />
          <Copy kind="heading">Lo que Origins organizará</Copy>
        </View>
        <Copy style={{ color: colors.muted }}>
          La transcripción conservará fragmentos, personas, lugares y
          acontecimientos con su fuente. Todo dato nuevo quedará pendiente de
          revisión.
        </Copy>
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          <Badge>{c.segments.length} fragmentos</Badge>
          <Badge warm>{c.claims.length} datos detectados</Badge>
          <Badge>{c.events.length} acontecimientos</Badge>
        </View>
      </Card>
      <Card style={{ backgroundColor: "#fff2e7", borderWidth: 0 }}>
        <Copy kind="heading">Para la próxima sobremesa</Copy>
        <Copy style={{ color: colors.muted }}>
          Cuando termine el análisis, Origins propondrá preguntas para completar
          recuerdos y contrastar datos con la familia.
        </Copy>
      </Card>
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

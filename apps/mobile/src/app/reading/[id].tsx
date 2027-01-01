import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import {
  formatTime,
  readingPhotos,
  readingText,
  type Conversation,
} from "@raices/shared";
import { Button, Copy, Icon, Screen } from "../../components/ui";
import { Thumbnail } from "../../components/Multimedia";
import { useDevice } from "../../state/DevicePreferences";
import { useLibrary } from "../../state/LibraryProvider";
import { useDeviceLocked } from "../../components/DeviceLock";
import { request, requireAccount } from "../../lib/api";
import { shareCopy } from "../../lib/audio-files";

export default function Reading() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lib = useLibrary();
  const memory = lib.index.conversations.get(id);
  if (!memory)
    return (
      <Screen back hideSettings title="Historia">
        <Copy>No se encuentra el recuerdo.</Copy>
      </Screen>
    );
  return <Story key={JSON.stringify([lib.user, id])} memory={memory} />;
}

function Story({ memory: c }: { memory: Conversation }) {
  const { palette } = useDevice();
  const lib = useLibrary();
  const [index, setIndex] = useState(0);
  const [preview, setPreview] = useState<{ text: string; revision: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const focused = useIsFocused();
  const locked = useDeviceLocked();
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
    },
    [focused, locked, preview, c],
  );
  const photos = readingPhotos(c, lib.data.documents ?? []);
  const photo = photos[index] ?? photos[0];
  const revision =
    c.media?.policy === "include" && c.status === "ready" && !c.demo && lib.user
      ? c.media.revision
      : undefined;
  const download = Platform.OS === "web";
  const text = () =>
    readingText(
      c.title,
      c.summary,
      c.segments.map((s) => s.text),
    );
  if (preview) {
    const valid = revision === preview.revision && text() === preview.text;
    async function confirm() {
      if (
        !preview ||
        !valid ||
        busy ||
        pending.current ||
        !focused ||
        locked ||
        !lib.user
      )
        return;
      const controller = new AbortController();
      pending.current = controller;
      setBusy(true);
      setError("");
      try {
        const latest = await request<{ text: string; revision: number }>(
          "/media/audio/" + c.id + "/reading",
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        if (
          latest.revision !== preview.revision ||
          latest.text !== preview.text
        ) {
          setError(
            "La historia o sus permisos han cambiado. Actualiza la biblioteca y revisa la copia.",
          );
          return;
        }
        requireAccount(lib.user);
        await shareCopy(preview.text, "story");
        setPreview(undefined);
      } catch {
        if (!controller.signal.aborted)
          setError(
            "No se pudo preparar la copia. Revisa la conexión y los permisos del recuerdo.",
          );
      } finally {
        pending.current = null;
        setBusy(false);
      }
    }
    return (
      <Screen key="preview" hideSettings title="Vista previa">
        <Button
          secondary
          label="Cancelar"
          onPress={() => {
            pending.current?.abort();
            setPreview(undefined);
            setError("");
          }}
        />
        <Copy kind="small">
          La copia de texto no incluye fotografías, audio ni notas privadas.
          Revisa los nombres y los detalles personales antes de continuar.
        </Copy>
        {valid ? (
          <Copy style={{ lineHeight: 30 }}>{preview.text}</Copy>
        ) : (
          <Copy>
            La historia o sus permisos han cambiado. Vuelve a abrir la vista
            previa.
          </Copy>
        )}
        {!!error && (
          <Copy
            accessibilityLiveRegion="polite"
            style={{ color: palette.error }}
          >
            {error}
          </Copy>
        )}
        {valid && (
          <Button
            icon={download ? "download" : "share"}
            label={
              download ? "Descargar copia de texto" : "Compartir copia de texto"
            }
            loading={busy}
            onPress={() => void confirm()}
          />
        )}
      </Screen>
    );
  }
  return (
    <Screen key="read" back hideSettings title="Historia">
      <View style={{ gap: 10 }}>
        <Copy kind="small">
          {new Date(c.createdAt).toLocaleDateString("es-ES", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </Copy>
        <Copy kind="title" style={{ fontSize: 35, lineHeight: 42 }}>
          {c.title}
        </Copy>
        {!!c.summary?.trim() && (
          <Copy
            style={{ color: palette.primary, fontSize: 19, lineHeight: 30 }}
          >
            {c.summary}
          </Copy>
        )}
      </View>
      {photo && focused && !locked && (
        <View style={{ gap: 8 }}>
          <Thumbnail
            key={photo.id + "-" + photo.media?.revision}
            id={photo.id}
            revision={photo.media?.revision}
            caption={"Foto relacionada · " + photo.title}
          />
          {photos.length > 1 && (
            <Button
              secondary
              icon="image"
              label={
                "Siguiente foto · " +
                (photos.indexOf(photo) + 1) +
                " de " +
                photos.length
              }
              onPress={() =>
                setIndex((photos.indexOf(photo) + 1) % photos.length)
              }
            />
          )}
        </View>
      )}
      {!!c.segments.length && (
        <View
          style={{
            gap: 18,
            borderTopWidth: 1,
            borderColor: palette.line,
            paddingTop: 20,
          }}
        >
          <Copy kind="small">Toca un párrafo para ver su fuente.</Copy>
          {c.segments.map((s) => (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              accessibilityHint={"Abrir fuente de " + formatTime(s.start)}
              onPress={() =>
                router.push({
                  pathname: "/memory/[id]",
                  params: { id: c.id, segment: s.id },
                })
              }
              style={({ pressed }) => ({
                backgroundColor: pressed ? palette.soft : palette.bg,
              })}
            >
              <Copy
                style={{
                  fontFamily: "Newsreader",
                  fontSize: 23,
                  lineHeight: 34,
                }}
              >
                {s.text}
              </Copy>
            </Pressable>
          ))}
        </View>
      )}
      {revision !== undefined ? (
        <Button
          secondary
          icon="share"
          label="Vista previa para compartir"
          onPress={() => setPreview({ text: text(), revision })}
        />
      ) : (
        !c.demo && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Icon name="lock" size={18} />
            <Copy kind="small">
              Solo lectura. Para compartir se necesita autorización de uso
              multimedia.
            </Copy>
          </View>
        )
      )}
    </Screen>
  );
}

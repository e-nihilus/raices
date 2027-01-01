import { useDevice } from "../state/DevicePreferences";
import { RecordingNotice } from "./RecordingNotice";
import { MediaAccess } from "./MediaAccess";
import { effectiveVoice, voiceMap } from "../lib/speaker-review";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, View } from "react-native";
import { router } from "expo-router";
import { photo, profilePieces, type Conversation } from "@raices/shared";
import { request } from "../lib/api";
import { Button, Card, Copy, colors } from "./ui";
import { useLibrary } from "../state/LibraryProvider";
export function Thumbnail({
  id,
  revision,
  caption,
  fallback,
}: {
  id: string;
  revision?: number;
  caption?: string;
  fallback?: React.ReactNode;
}) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void request<{ uri: string }>(
      "/media/document/" +
        id +
        "/thumbnail" +
        (revision === undefined ? "" : "?revision=" + revision),
    )
      .then((result) => {
        if (active) setUri(result.uri);
      })
      .catch(() => {
        if (active) setUri("");
      });
    return () => {
      active = false;
    };
  }, [id, revision]);
  if (fallback)
    return uri ? (
      <Image
        source={{ uri }}
        accessibilityLabel={caption ?? "Fotografía vinculada"}
        onError={() => setUri("")}
        style={{ width: 80, height: 80, borderRadius: 18 }}
        resizeMode="cover"
      />
    ) : (
      fallback
    );
  if (uri === null)
    return (
      <ActivityIndicator
        accessibilityLabel="Cargando fotografía"
        color={colors.primary}
      />
    );
  return uri ? (
    <>
      <Image
        source={{ uri }}
        accessibilityLabel={caption ?? "Miniatura de la fotografía"}
        onError={() => setUri("")}
        style={{ width: "100%", height: 220, borderRadius: 12 }}
        resizeMode="contain"
      />
      {caption && (
        <Copy kind="small" style={{ textAlign: "center" }}>
          {caption}
        </Copy>
      )}
    </>
  ) : caption ? (
    <Copy kind="small">Fotografía no disponible.</Copy>
  ) : null;
}
function narratedBy(item: Conversation, person: string) {
  const voices = voiceMap(item);
  return item.segments.some((s) => effectiveVoice(s, voices) === person);
}
export function Multimedia({ person }: { person: string }) {
  const lib = useLibrary();
  const { palette } = useDevice();
  const [linking, link] = useState(false);
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(8);
  if (!open)
    return (
      <Button
        icon="image"
        secondary
        label="Perfil multimedia"
        onPress={() => {
          setOpen(true);
          void lib.refresh().catch(() => {
            // The library reports sync errors and retains the last local copy.
          });
        }}
      />
    );
  const pieces = profilePieces(lib.data, person);
  const linked = new Set(pieces);
  const available = [
    ...lib.data.conversations,
    ...(lib.data.documents ?? []),
  ].filter((i) => i.status === "ready" && i.media?.canEdit && !linked.has(i));
  return (
    <Card>
      <Copy kind="heading">Perfil multimedia</Copy>
      <Copy kind="small">
        Para mostrar una pieza aquí, autoriza su uso y revisa las personas
        vinculadas.
      </Copy>
      <Copy kind="label">Añadir recuerdo</Copy>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {[
          "Fotografía antigua",
          "Vídeo",
          "Documento familiar",
          "Objeto familiar",
        ].map((kind) => (
          <Button
            key={kind}
            style={{ flexBasis: 172, flexGrow: 1 }}
            icon={
              kind === "Vídeo"
                ? "video"
                : kind === "Fotografía antigua"
                  ? "camera"
                  : kind === "Objeto familiar"
                    ? "box"
                    : "file-text"
            }
            secondary
            label={"Añadir · " + kind}
            onPress={() =>
              router.push({
                pathname: "/relic",
                params: { kind, subject: person },
              })
            }
          />
        ))}
        {!lib.recording && (
          <Button
            secondary
            disabled={lib.busy}
            icon="upload"
            style={{ flexGrow: 1, flexBasis: 172 }}
            label="Añadir audio"
            onPress={() => void lib.run(() => lib.importAudio(person))}
          />
        )}
      </View>
      {!lib.recording && (
        <>
          <RecordingNotice />
          <Button
            secondary
            disabled={lib.busy}
            icon="mic"
            label={
              "Grabar recuerdo sobre " +
              lib.data.people.find((p) => p.id === person)?.name
            }
            onPress={() =>
              void lib.run(() => lib.start("listen", { subject: person }))
            }
          />
        </>
      )}
      {available.length > 0 && (
        <Button
          secondary
          label={linking ? "Cerrar selección" : "Vincular material existente"}
          onPress={() => link(!linking)}
        />
      )}
      {linking &&
        available.map((i) => (
          <View key={i.id}>
            <Copy>{i.title}</Copy>
            <MediaAccess
              key={i.id + i.media?.revision}
              item={i}
              subject={person}
            />
          </View>
        ))}
      {!pieces.length && (
        <Copy>
          Desde un recuerdo o documento, abre «Revisar permisos y perfiles»,
          autoriza su uso y vincula esta ficha.
        </Copy>
      )}
      {pieces.slice(0, limit).map((item) => (
        <View
          key={item.id}
          style={{
            gap: 10,
            paddingTop: 16,
            borderTopWidth: 1,
            borderColor: palette.line,
          }}
        >
          <Copy kind="small">
            {new Date(item.createdAt).toLocaleDateString("es-ES", {
              dateStyle: "long",
            })}
          </Copy>
          <Copy kind="label">
            {"segments" in item
              ? narratedBy(item, person)
                ? "Recuerdo contado por esta persona"
                : "Recuerdo sobre esta persona"
              : item.kind === "Objeto familiar"
                ? "Objeto familiar"
                : item.mimeType.startsWith("video/")
                  ? "Vídeo"
                  : photo(item)
                    ? "Fotografía"
                    : "Documento histórico"}
          </Copy>
          {photo(item) && (
            <Thumbnail
              key={item.id + item.media?.revision}
              id={item.id}
              revision={item.media?.revision}
            />
          )}
          {!!item.media?.tags.length && (
            <Copy>{item.media.tags.join(" · ")}</Copy>
          )}
          <Button
            secondary
            label={"Abrir · " + item.title}
            onPress={() =>
              router.push(
                "segments" in item
                  ? { pathname: "/memory/[id]", params: { id: item.id } }
                  : { pathname: "/document/[id]", params: { id: item.id } },
              )
            }
          />
        </View>
      ))}
      {pieces.length > limit && (
        <Button
          secondary
          label="Mostrar más piezas"
          onPress={() => setLimit((n) => n + 8)}
        />
      )}
      <Button
        secondary
        label="Cerrar perfil multimedia"
        onPress={() => {
          link(false);
          setOpen(false);
        }}
      />
    </Card>
  );
}

import { RecordingNotice } from "./RecordingNotice";
import { MediaAccess } from "./MediaAccess";
import { effectiveVoice, voiceMap } from "../lib/speaker-review";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, View } from "react-native";
import { router } from "expo-router";
import { photo, profilePieces, type Story } from "@raices/shared";
import { request } from "../lib/api";
import { shareCopy } from "../lib/audio-files";
import { Button, Card, Copy, colors } from "./ui";
import { useLibrary } from "../state/LibraryProvider";
function Thumbnail({ id }: { id: string }) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void request<{ uri: string }>("/media/document/" + id + "/thumbnail")
      .then((result) => {
        if (active) setUri(result.uri);
      })
      .catch(() => {
        if (active) setUri("");
      });
    return () => {
      active = false;
    };
  }, [id]);
  if (uri === null)
    return (
      <ActivityIndicator
        accessibilityLabel="Cargando fotografía"
        color={colors.primary}
      />
    );
  return uri ? (
    <Image
      source={{ uri }}
      accessibilityLabel="Miniatura de la fotografía"
      style={{ width: "100%", height: 220, borderRadius: 12 }}
      resizeMode="contain"
    />
  ) : null;
}
export function Multimedia({ person }: { person: string }) {
  const lib = useLibrary();
  const [linking, link] = useState(false);
  const [open, setOpen] = useState(false);
  const [story, setStory] = useState<Story>();
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(8);
  const pieces = profilePieces(lib.data, person);
  const path = "/media/story/" + person;
  const ask = (action: "save" | "review" | "read" | "export") => {
    setBusy(true);
    void lib
      .run(async () => {
        const options = {
          method: "POST",
          body: JSON.stringify({
            action,
            stamp: story?.stamp,
            selected: story?.selected,
          }),
        };
        if (action === "export") {
          const result = await request<{ text: string }>(path, options);
          await shareCopy(result.text, "story");
        } else setStory(await request<Story>(path, options));
      })
      .finally(() => setBusy(false));
  };
  if (!open)
    return (
      <Button
        icon="image"
        loading={busy}
        label="Perfil multimedia e historia"
        onPress={() => {
          setBusy(true);
          void lib
            .run(async () => {
              await lib.refresh();
              setOpen(true);
            })
            .finally(() => setBusy(false));
        }}
      />
    );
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
        <Button
          secondary
          disabled={lib.busy || !!lib.recording}
          icon="upload"
          style={{ flexGrow: 1, flexBasis: 172 }}
          label="Añadir audio"
          onPress={() => void lib.run(() => lib.importAudio(person))}
        />
      </View>
        <RecordingNotice />
      <Button
        secondary
        disabled={lib.busy || !!lib.recording}
        icon="mic"
        label={
          "Grabar recuerdo sobre " +
          lib.data.people.find((p) => p.id === person)?.name
        }
        onPress={() =>
          void lib.run(() => lib.start("listen", { subject: person }))
        }
      />
      <Button
        secondary
        label={linking ? "Cerrar selección" : "Vincular material existente"}
        onPress={() => link(!linking)}
      />
      {linking &&
        [...lib.data.conversations, ...(lib.data.documents ?? [])]
          .filter(
            (i) =>
              i.status === "ready" && i.media?.canEdit && !pieces.includes(i),
          )
          .map((i) => (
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
            borderColor: colors.line,
          }}
        >
          <Copy kind="small">
            {new Date(item.createdAt).toLocaleDateString("es-ES", {
              dateStyle: "long",
            })}
          </Copy>
          <Copy kind="label">
            {"segments" in item
              ? item.segments.some(
                  (s) => effectiveVoice(s, voiceMap(item)) === person,
                )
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
            <Thumbnail key={item.id + item.media?.revision} id={item.id} />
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
      {!!pieces.length && !story && (
        <Button
          disabled={busy}
          label="Abrir borrador privado"
          onPress={() => ask("read")}
        />
      )}
      {story && (
        <>
          <Copy kind="heading">
            Historia de {lib.data.people.find((p) => p.id === person)?.name}
          </Copy>
          <Copy kind="small">
            Borrador privado construido con citas originales. Selecciona los
            párrafos y comprueba su contexto antes de compartir. Solo tú puedes
            ver esta selección.
          </Copy>
          {!story.paragraphs.length && (
            <Copy>
              Faltan citas vinculadas a esta persona en las piezas autorizadas.
            </Copy>
          )}
          {story.paragraphs.map((p) => {
            const checked = story.selected.includes(p.id);
            return (
              <View key={p.id} style={{ gap: 8 }}>
                {!!p.warning && (
                  <Copy style={{ color: colors.terra }}>{p.warning}</Copy>
                )}
                <Copy>{p.text}</Copy>
                <Button
                  secondary
                  label={"Fuente · " + p.title + " · " + p.location}
                  onPress={() =>
                    router.push(
                      p.segment
                        ? {
                            pathname: "/memory/[id]",
                            params: { id: p.source, segment: p.segment },
                          }
                        : {
                            pathname: "/document/[id]",
                            params: { id: p.source, citation: p.claim },
                          },
                    )
                  }
                />
                <Button
                  secondary
                  disabled={busy}
                  label={checked ? "Excluir párrafo" : "Incluir párrafo"}
                  onPress={() =>
                    setStory({
                      ...story,
                      reviewed: false,
                      selected: checked
                        ? story.selected.filter((id) => id !== p.id)
                        : [...story.selected, p.id],
                    })
                  }
                />
              </View>
            );
          })}
          {!!story.paragraphs.length && (
            <>
              <Copy>{story.selected.length} párrafos seleccionados</Copy>
              {!story.reviewed ? (
                <>
                  <Button
                    secondary
                    disabled={busy}
                    label="Guardar borrador privado"
                    onPress={() => ask("save")}
                  />
                  <Button
                    disabled={busy || !story.selected.length}
                    label="He revisado las fuentes y autorizo compartir"
                    onPress={() => ask("review")}
                  />
                </>
              ) : (
                <Button
                  disabled={busy}
                  label="Exportar historia revisada"
                  onPress={() => ask("export")}
                />
              )}
            </>
          )}
        </>
      )}
      <Button
        secondary
        label="Cerrar perfil multimedia"
        onPress={() => {
          setOpen(false);
          setStory(undefined);
        }}
      />
    </Card>
  );
}

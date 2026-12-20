import { useEffect, useState } from "react";
import { Image, View } from "react-native";
import { router } from "expo-router";
import { photo, profilePieces, type Story } from "@raices/shared";
import { request } from "../lib/api";
import { shareCopy } from "../lib/audio-files";
import { Button, Card, Copy, colors } from "./ui";
import { useLibrary } from "../state/LibraryProvider";
function Thumbnail({ id }: { id: string }) {
  const [uri, setUri] = useState("");
  useEffect(() => {
    let active = true;
    void request<{ uri: string }>("/media/document/" + id + "/thumbnail")
      .then((result) => {
        if (active) setUri(result.uri);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [id]);
  return uri ? (
    <Image
      source={{ uri }}
      accessibilityLabel="Miniatura de la fotografía"
      style={{ width: "100%", height: 170 }}
      resizeMode="contain"
    />
  ) : null;
}
export function Multimedia({ person }: { person: string }) {
  const lib = useLibrary();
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
        secondary
        label="Perfil multimedia e historia"
        onPress={() => {
          void lib.run(async () => {
            await lib.refresh();
            setOpen(true);
          });
        }}
      />
    );
  return (
    <Card>
      <Copy kind="heading">Perfil multimedia</Copy>
      {!pieces.length && (
        <Copy>
          Desde un recuerdo o documento, abre «Revisar permisos y perfiles»,
          autoriza su uso y vincula esta ficha.
        </Copy>
      )}
      {pieces.slice(0, limit).map((item) => (
        <View key={item.id} style={{ gap: 6 }}>
          <Copy kind="label">
            {"segments" in item
              ? "Audio"
              : photo(item)
                ? "Fotografía"
                : "Documento"}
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

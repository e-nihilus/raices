import type { Conversation, Segment } from "@raices/shared";
import { router } from "expo-router";
import { useState } from "react";
import { request } from "../lib/api";
import { shareAudio } from "../lib/audio-files";
import { useLibrary } from "../state/LibraryProvider";
import { CorrectionEditor, History } from "./Corrections";
import { MediaAccess } from "./MediaAccess";
import { Button, Card, Copy, Field as TextInput, colors, styles } from "./ui";

export function useMemoryTools() {
  const [deleting, setDeleting] = useState(false),
    [editing, setEditing] = useState(false),
    [title, setTitle] = useState(""),
    [titleChanged, setTitleChanged] = useState(false),
    [correcting, setCorrecting] = useState(false);
  return {
    deleting,
    setDeleting,
    editing,
    setEditing,
    title,
    setTitle,
    titleChanged,
    setTitleChanged,
    correcting,
    setCorrecting,
  };
}

export function MemoryTools({
  c,
  draft,
  source,
}: {
  c: Conversation;
  draft: ReturnType<typeof useMemoryTools>;
  source?: Segment;
}) {
  const lib = useLibrary();
  const {
    deleting,
    setDeleting,
    editing,
    setEditing,
    title,
    setTitle,
    titleChanged,
    setTitleChanged,
    correcting,
    setCorrecting,
  } = draft;
  return (
    <>
      {c.demo ? (
        <Copy>
          Las opciones de edición y permisos están disponibles en tus propios
          recuerdos.
        </Copy>
      ) : (
        c.status !== "local" && (
          <Copy kind="heading">Correcciones e historial</Copy>
        )
      )}
      {!c.demo && (
        <>
          {c.status === "ready" && (
            <>
              <Button
                secondary
                label="Corregir texto o dato"
                icon="edit-3"
                onPress={() => setCorrecting(!correcting)}
              />
              {correcting && (
                <CorrectionEditor
                  c={c}
                  segment={source?.id}
                  close={() => setCorrecting(false)}
                />
              )}
            </>
          )}
          {c.status !== "local" && (
            <>
              <History />
              <Copy kind="heading">Permisos</Copy>
              <MediaAccess key={c.id + "-" + c.media?.revision} item={c} />
            </>
          )}
          <Copy kind="heading">Gestionar recuerdo</Copy>
          <Button
            secondary
            label="Cambiar título"
            icon="edit-3"
            onPress={() => {
              setTitle(c.title);
              setTitleChanged(false);
              setEditing(!editing);
            }}
          />
          {editing && (
            <Card>
              <TextInput
                accessibilityLabel="Nuevo título"
                style={styles.input}
                value={title}
                onChangeText={setTitle}
                maxLength={180}
              />
              <Button
                label="Guardar título"
                onPress={() =>
                  void lib.run(async () => {
                    await lib.rename(c.id, title);
                    setEditing(false);
                    setTitleChanged(true);
                  })
                }
                disabled={!title.trim()}
              />
            </Card>
          )}
          {titleChanged && (
            <Copy kind="small" style={{ color: colors.primary }}>
              Título cambiado
            </Copy>
          )}
          {Boolean(c.audioUri) && c.media?.policy !== "exclude" && (
            <Button
              secondary
              label="Exportar audio original"
              icon="download"
              onPress={() =>
                void lib.run(async () => {
                  if (c.status !== "local")
                    await request("/media/audio/" + c.id + "/export");
                  await shareAudio(c.audioUri!);
                })
              }
            />
          )}
          <Button
            secondary
            destructive
            label="Eliminar este recuerdo"
            icon="trash-2"
            onPress={() => setDeleting(!deleting)}
          />
          {deleting && (
            <Card tone="danger">
              <Copy>
                Se eliminarán el audio y los datos extraídos de esta
                conversación.
              </Copy>
              <Button
                destructive
                label="Confirmar eliminación"
                icon="trash-2"
                onPress={() =>
                  void lib.run(async () => {
                    await lib.remove(c.id);
                    router.replace("/memories");
                  })
                }
              />
              <Button
                secondary
                label="Conservar recuerdo"
                onPress={() => setDeleting(false)}
              />
            </Card>
          )}
        </>
      )}
    </>
  );
}

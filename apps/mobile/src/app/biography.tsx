import { PersonStories } from "../components/PersonHistory";
import { personArchive } from "../lib/person-archive";
import { useEffect, useMemo, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import {
  conflictingDates,
  photo,
  profilePieces,
  type Story,
} from "@raices/shared";
import { Thumbnail } from "../components/Multimedia";
import { VoiceSample } from "../components/PersonHighlights";
import { Button, Card, Copy, Field, Screen, styles } from "../components/ui";
import { request } from "../lib/api";
import { shareCopy } from "../lib/audio-files";
import { currentDecision, versionKey } from "../lib/date-decisions";
import { profileMedia } from "../lib/person-profile";
import { useDateDecisions } from "../state/useDateDecisions";
import { useLibrary } from "../state/LibraryProvider";

export default function Biography() {
  const { personId } = useLocalSearchParams<{ personId: string }>();
  const { index, user, demo } = useLibrary();
  const person = index.people.get(personId);
  if (!user || demo || !person)
    return (
      <Screen back title="Biografía">
        <Copy>Esta ficha no está disponible.</Copy>
      </Screen>
    );
  return <Draft key={user + "/" + personId} id={personId} name={person.name} />;
}

function Draft({ id, name }: { id: string; name: string }) {
  const lib = useLibrary();
  const { data, refresh } = lib;
  const stories = useMemo(() => {
    const person = lib.index.people.get(id);
    return person
      ? personArchive(data, person, lib.index).filter(
          (s) => "segments" in s.item,
        )
      : [];
  }, [data, id, lib.index]);
  const path = "/media/story/" + id;
  const [story, setStory] = useState<Story>();
  const [busy, setBusy] = useState(true);
  const [notice, notify] = useState("");
  const [edit, change] = useState<{ id: string; text: string }>();
  const [reading, read] = useState(false);
  const [dirty, mark] = useState(false);
  const [limit, more] = useState(8);
  const [picture, show] = useState(0);
  const lock = useRef(false);
  const pieces = useMemo(() => profilePieces(data, id), [data, id]);
  const photos = pieces.filter(photo);
  const image = photos[picture] ?? photos[0];
  const { voice } = useMemo(() => profileMedia(data, id), [data, id]);
  const conflicts = useMemo(
    () =>
      conflictingDates(data).filter(
        (g) =>
          g.personId === id &&
          g.versions.every((v) => pieces.some((p) => p.id === v.source)),
      ),
    [data, id, pieces],
  );
  const decisions = useDateDecisions(conflicts.length > 0);
  const allowed = new Set(
    pieces.map((p) => ("segments" in p ? "audio:" : "document:") + p.id),
  );
  const entries =
    story?.paragraphs.filter((p) =>
      allowed.has((p.segment ? "audio:" : "document:") + p.source),
    ) ?? [];
  const included = new Set(story?.selected);
  const visible = reading ? entries.filter((p) => included.has(p.id)) : entries;
  const stale = !!story && entries.length !== story.paragraphs.length;
  const blocked = busy || !!edit || stale;
  useEffect(() => {
    let active = true;
    void refresh()
      .then(() =>
        active
          ? request<Story>(path, {
              method: "POST",
              body: JSON.stringify({ action: "read" }),
            })
          : undefined,
      )
      .then((value) => {
        if (active) setStory(value);
      })
      .catch(() => {
        if (active)
          notify("No se pudo abrir la biografía. Vuelve a intentarlo.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [path, refresh]);
  function ask(
    action: "read" | "save" | "correct" | "review" | "export",
    correction?: { id: string; text: string },
  ) {
    if (lock.current || busy) return;
    lock.current = true;
    setBusy(true);
    notify("");
    void lib
      .run(async () => {
        if (action === "read") await refresh();
        const options = {
          method: "POST",
          body: JSON.stringify({
            action,
            stamp: story?.stamp,
            selected: story?.selected,
            correction,
          }),
        };
        if (action === "export") {
          const result = await request<{ text: string }>(path, options);
          await shareCopy(result.text, "story");
          return;
        }
        setStory(await request<Story>(path, options));
        if (action === "read") read(false);
        change(undefined);
        mark(false);
        notify(
          action === "read"
            ? "Biografía actualizada."
            : action === "correct"
              ? correction?.text
                ? "Corrección guardada."
                : "Corrección retirada."
              : "Borrador guardado.",
        );
      })
      .finally(() => {
        lock.current = false;
        setBusy(false);
      });
  }
  return (
    <Screen back title="Biografía">
      <Copy kind="title">{name}</Copy>
      {!reading && stories.length > 0 && (
        <Card style={{ paddingVertical: 4 }}>
          <PersonStories stories={stories} />
        </Card>
      )}
      <Copy kind="small">
        Borrador privado. Solo se usan piezas autorizadas y vinculadas a esta
        ficha. Tus correcciones se guardan junto a la cita original.
      </Copy>
      <Button
        secondary
        icon="refresh-cw"
        label="Actualizar biografía"
        disabled={busy || (!stale && (!!edit || dirty))}
        onPress={() => ask("read")}
      />
      {busy && <Copy accessibilityLiveRegion="polite">Cargando…</Copy>}
      {!!notice && <Copy accessibilityLiveRegion="polite">{notice}</Copy>}
      {stale && (
        <Copy>
          Han cambiado las fuentes. Actualiza la biografía para continuar.
        </Copy>
      )}
      {dirty && !stale && (
        <>
          <Copy>Hay cambios de selección sin guardar.</Copy>
          <Button
            secondary
            label="Descartar selección y actualizar"
            disabled={busy || !!edit}
            onPress={() => ask("read")}
          />
        </>
      )}
      {!!entries.length && !stale && (
        <Button
          icon="book-open"
          disabled={blocked || (!reading && !included.size)}
          label={reading ? "Volver a la revisión" : "Leer biografía"}
          onPress={() => read(!reading)}
        />
      )}
      {story && image && (
        <Card>
          <Thumbnail
            key={image.id + "-" + image.media?.revision}
            id={image.id}
            revision={image.media?.revision}
            caption={image.title}
          />
          <Button
            secondary
            label="Abrir fotografía"
            onPress={() =>
              router.push({
                pathname: "/document/[id]",
                params: { id: image.id },
              })
            }
          />
          {photos.length > 1 && (
            <Button
              secondary
              label={
                "Siguiente fotografía · " +
                (photos.indexOf(image) + 1) +
                " de " +
                photos.length
              }
              onPress={() => show((photos.indexOf(image) + 1) % photos.length)}
            />
          )}
        </Card>
      )}
      {story && voice && !lib.recording && (
        <VoiceSample
          key={voice.item.id + "/" + voice.segment.id}
          voice={voice}
        />
      )}
      {story && <Copy kind="heading">Cronología</Copy>}
      {story && !entries.length && (
        <Copy>
          Faltan citas verificables. En la ficha, abre «Perfil multimedia e
          historia» para vincular recuerdos o documentos y revisar sus permisos.
        </Copy>
      )}
      {story &&
        conflicts.map((group) => {
          const current = currentDecision(group, decisions.rows ?? []);
          const ref = group.versions.find(
            (v) => versionKey(v) === current?.reference,
          );
          return (
            <Card key={group.fact} tone="warning">
              <Copy kind="label">{group.fact} · Versiones distintas</Copy>
              <Copy>
                {ref
                  ? "Referencia elegida · " + ref.year + " · " + ref.title
                  : "Duda abierta"}
              </Copy>
              <Button
                secondary
                label="Comparar versiones"
                onPress={() =>
                  router.push({
                    pathname: "/contrast",
                    params: { personId: id, fact: group.fact },
                  })
                }
              />
            </Card>
          );
        })}
      {!!decisions.error && <Copy>{decisions.error}</Copy>}
      {story &&
        visible.slice(0, limit).map((p) => {
          const selected = included.has(p.id);
          return (
            <Card key={p.id} tone={p.warning ? "warning" : undefined}>
              <Copy kind="heading">
                {p.year
                  ? (p.approximate ? "Hacia " : "") + p.year
                  : "Sin fecha"}
              </Copy>
              {!!p.warning && <Copy kind="label">{p.warning}</Copy>}
              {!!p.correction && (
                <>
                  <Copy kind="label">Corrección personal</Copy>
                  <Copy>{p.correction}</Copy>
                </>
              )}
              <Copy>{p.text}</Copy>
              <Button
                secondary
                icon="book-open"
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
              {!reading && (
                <>
                  {edit?.id === p.id ? (
                    <>
                      <Field
                        multiline
                        maxLength={800}
                        style={styles.input}
                        accessibilityLabel="Corrección personal"
                        value={edit.text}
                        onChangeText={(text) => change({ ...edit, text })}
                        editable={!busy}
                      />
                      <Button
                        label="Guardar corrección"
                        disabled={busy || !edit.text.trim()}
                        onPress={() => ask("correct", edit)}
                      />
                      {!!p.correction && (
                        <Button
                          secondary
                          label="Retirar corrección"
                          disabled={busy}
                          onPress={() => ask("correct", { id: p.id, text: "" })}
                        />
                      )}
                      <Button
                        secondary
                        label="Cancelar"
                        disabled={busy}
                        onPress={() => change(undefined)}
                      />
                    </>
                  ) : (
                    <Button
                      secondary
                      icon="edit-2"
                      label="Corregir párrafo"
                      disabled={blocked}
                      onPress={() =>
                        change({ id: p.id, text: p.correction ?? "" })
                      }
                    />
                  )}
                  <Button
                    secondary
                    disabled={blocked}
                    label={selected ? "Excluir párrafo" : "Incluir párrafo"}
                    onPress={() => {
                      mark(true);
                      setStory({
                        ...story,
                        reviewed: false,
                        selected: selected
                          ? story.selected.filter((v) => v !== p.id)
                          : [...story.selected, p.id],
                      });
                    }}
                  />
                </>
              )}
            </Card>
          );
        })}
      {visible.length > limit && (
        <Button
          secondary
          label="Ver más párrafos"
          onPress={() => more(limit + 8)}
        />
      )}
      {reading && (
        <Button
          secondary
          label="Revisar párrafos"
          onPress={() => read(false)}
        />
      )}
      {!reading && story && !!entries.length && !stale && (
        <Card>
          <Copy>
            {story.selected.length} de {entries.length}{" "}
            {entries.length === 1 ? "párrafo incluido" : "párrafos incluidos"}
          </Copy>
          <Copy kind="small">
            La exportación de texto incluye las citas, sus fuentes y tus
            correcciones. Las fotos y la voz se consultan aquí.
          </Copy>
          {!story.reviewed ? (
            <>
              <Button
                secondary
                disabled={blocked}
                label="Guardar borrador privado"
                onPress={() => ask("save")}
              />
              <Button
                disabled={
                  blocked || !story.selected.length || limit < entries.length
                }
                label="He revisado las fuentes y autorizo compartir"
                onPress={() => ask("review")}
              />
            </>
          ) : (
            <Button
              disabled={blocked}
              label="Exportar historia revisada"
              onPress={() => ask("export")}
            />
          )}
        </Card>
      )}
    </Screen>
  );
}

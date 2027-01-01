import { useEffect, useMemo, useState } from "react";
import { useIsFocused } from "expo-router";
import { View } from "react-native";
import { formatTime, type Conversation } from "@raices/shared";
import {
  chapters,
  readTitles,
  type ChapterTitles,
  type Chapter,
} from "../lib/chapters";
import { chapterTitlesKey } from "../lib/local-cleanup";
import { cleanup } from "../lib/cleanup-device";
import { readPrivate } from "../lib/private-store";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Card, Copy, Field, styles } from "./ui";

function useTitles(memory: Conversation) {
  const { user, demo } = useLibrary();
  const owner = user ?? "local";
  const key = chapterTitlesKey(owner, memory.id);
  const focused = useIsFocused();
  const enabled = !demo && !memory.demo;
  const [stored, setStored] = useState<{
    key: string;
    values: ChapterTitles;
  }>();
  const [error, warn] = useState("");
  const [attempt, retry] = useState(0);
  const [busy, setBusy] = useState(false);
  const titles = enabled && stored?.key === key ? stored.values : undefined;
  useEffect(() => {
    if (!focused || !enabled) return;
    let active = true;
    void readPrivate(key)
      .then((raw) => {
        if (active) {
          setStored({ key, values: readTitles(raw) });
          warn("");
        }
      })
      .catch(() => {
        if (active) {
          setStored(undefined);
          warn(
            "No se pudieron leer tus títulos. Se conserva la copia guardada.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [key, focused, enabled, attempt]);
  async function save(chapter: Chapter, title: string) {
    if (!titles || busy || !title.trim() || title.length > 90) return false;
    setBusy(true);
    try {
      const values = readTitles(await readPrivate(key));
      if (values[chapter.key] !== titles[chapter.key]) {
        setStored({ key, values });
        warn("El título ha cambiado. Revísalo antes de guardar.");
        return false;
      }
      if (title.trim() === chapter.title) delete values[chapter.key];
      else values[chapter.key] = title.trim();
      await cleanup.write(owner, key, JSON.stringify(values));
      setStored({ key, values });
      warn("");
      return true;
    } catch {
      warn("No se pudo guardar el título. Vuelve a intentarlo.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { titles, error, save, busy, retry: () => retry((n) => n + 1) };
}

export function HighlightList({ memory }: { memory: Conversation }) {
  const { titles } = useTitles(memory);
  const highlights = useMemo(
    () => chapters(memory).filter((row) => row.highlight),
    [memory],
  );
  if (!highlights.length)
    return (
      <Copy kind="small">
        No hay marcas con un intervalo de audio verificable.
      </Copy>
    );
  return (
    <>
      {highlights.map((m, i) => (
        <Copy key={i} kind="small">
          {formatTime(m.start)} · {titles?.[m.key] ?? m.title} ·{" "}
          {m.marked ? "Manual" : "Automático"}
        </Copy>
      ))}
    </>
  );
}

export function ChapterIndex({
  duration,
  memory,
  jump,
}: {
  duration: number;
  memory: Conversation;
  jump?: (time: number) => void;
}) {
  const rows = useMemo(
    () => chapters({ ...memory, duration }),
    [memory, duration],
  );
  const { user, demo } = useLibrary();
  if (!rows.length) return null;
  return (
    <IndexRows
      key={JSON.stringify([user, demo, memory.id])}
      rows={rows}
      memory={memory}
      jump={jump}
    />
  );
}

function IndexRows({
  rows,
  memory,
  jump,
}: {
  rows: Chapter[];
  memory: Conversation;
  jump?: (time: number) => void;
}) {
  const { titles, error, save, busy, retry } = useTitles(memory);
  const [editing, edit] = useState("");
  const [manage, setManage] = useState(false);
  const [draft, change] = useState("");
  const [limit, more] = useState(6);
  return (
    <Card>
      <Copy kind="heading">Capítulos y destacados</Copy>
      <Copy kind="small">
        {rows.length === 1 ? "1 capítulo" : rows.length + " capítulos"}
        {jump ? " · Toca un título para escuchar desde ese punto." : ""}
      </Copy>
      {!!error && <Copy>{error}</Copy>}
      {!!error && !titles && (
        <Button secondary label="Reintentar carga" onPress={retry} />
      )}
      {titles && !editing && (
        <Button
          secondary
          icon="edit-3"
          label={manage ? "Terminar edición" : "Editar títulos"}
          onPress={() => setManage(!manage)}
        />
      )}
      {rows.slice(0, limit).map((row) => {
        const time = formatTime(row.start);
        const title = titles?.[row.key] ?? row.title;
        const label = time + " · " + title;
        const origin = row.marked
          ? "Marca manual"
          : row.highlight
            ? "Destacado automático"
            : "Capítulo automático";
        async function commit(value: string) {
          if (await save(row, value)) edit("");
        }
        return (
          <View style={{ gap: 6 }} key={row.key}>
            <Copy kind="small">
              {[origin, row.topic, "Hasta " + formatTime(row.end)]
                .filter(Boolean)
                .join(" · ")}
            </Copy>
            {jump ? (
              <Button
                secondary
                icon={row.marked ? "bookmark" : "play-circle"}
                label={label}
                onPress={() => jump(row.start)}
              />
            ) : (
              <Copy kind="label">{label}</Copy>
            )}
            {titles &&
              manage &&
              (editing === row.key ? (
                <View style={{ gap: 6 }}>
                  <Field
                    style={styles.input}
                    accessibilityLabel="Título del capítulo"
                    maxLength={90}
                    multiline
                    value={draft}
                    onChangeText={change}
                  />
                  <Copy kind="small">
                    Solo en esta cuenta y dispositivo. Se conserva la
                    transcripción.
                  </Copy>
                  <Button
                    disabled={!draft.trim() || busy}
                    label="Guardar título"
                    onPress={() => void commit(draft)}
                  />
                  {!!titles[row.key] && (
                    <Button
                      secondary
                      disabled={busy}
                      label="Restaurar título original"
                      onPress={() => void commit(row.title)}
                    />
                  )}
                  <Button
                    secondary
                    disabled={busy}
                    label="Cancelar"
                    onPress={() => edit("")}
                  />
                </View>
              ) : (
                !editing && (
                  <Button
                    secondary
                    icon="edit-3"
                    label={"Editar título de " + time}
                    onPress={() => {
                      edit(row.key);
                      change(title);
                    }}
                  />
                )
              ))}
          </View>
        );
      })}
      {rows.length > limit && (
        <Button
          secondary
          label="Ver más capítulos"
          onPress={() => more(limit + 10)}
        />
      )}
    </Card>
  );
}

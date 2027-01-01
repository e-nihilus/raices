import { SearchPanel } from "../../components/UniversalSearch";
import { useReviewInbox } from "../../state/useReviewInbox";
import { MemoryBatch } from "../../components/MemoryBatch";
import {
  CompactOptions,
  Choices,
  GuestOptions,
  Option,
} from "../../components/MemoryOptions";
import { useMemoryFavorites } from "../../state/useMemoryFavorites";
import {
  historicalDates,
  interviewees,
  organize,
  unrestricted,
  type Order,
  type Group,
} from "../../lib/memory-organization";
import { useMemo, useState, useRef } from "react";
import { View, Pressable } from "react-native";
import {
  Field as TextInput,
  Badge,
  Icon,
  Card,
  Button,
  Copy,
  Empty,
  Screen,
  styles,
} from "../../components/ui";
import { CollectionCard } from "../../components/CollectionCard";
import {
  collection,
  filterCollection,
  types,
  type Kind,
} from "../../lib/collection";
import { groups, type Group as Status } from "../../lib/activity";
import { apiUrl } from "../../lib/api";
import { router } from "expo-router";
import { useLibrary } from "../../state/LibraryProvider";
export default function Memories() {
  const { demo, user } = useLibrary();
  const owner = demo ? "demo" : (user ?? "local");
  return <Collection key={owner} owner={owner} />;
}

function Collection({ owner }: { owner: string }) {
  const lib = useLibrary();
  const [search, setSearch] = useState(false);
  const entries = useMemo(
    () => collection(lib.data, lib.uploadingIds, lib.demo),
    [lib.data, lib.uploadingIds, lib.demo],
  );
  const available = useMemo(
    () => new Map(entries.map((e) => [e.id, e])),
    [entries],
  );
  const favorites = useMemoryFavorites(owner, available);
  const [busy, setBusy] = useState("");
  const lock = useRef(false);
  const blocked = !!busy || lib.networkBusy || lib.recording;
  function perform(key: string, work: () => Promise<void>) {
    if (lock.current || blocked) return;
    lock.current = true;
    setBusy(key);
    void lib.run(work).finally(() => {
      lock.current = false;
      setBusy("");
    });
  }
  const [batch, setBatch] = useState<
    | { id: string; title: string; createdAt: string; documentKind?: string }[]
    | null
  >(null);
  const [order, setOrder] = useState<Order>("recorded");
  const [group, setGroup] = useState<Group>("none");
  const [options, setOptions] = useState<"content" | "order" | "people" | null>(
    null,
  );
  const [selection, setSelection] = useState(unrestricted);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [status, setStatus] = useState<Status | "all">("all");
  const { deferrals } = lib;
  const { pending, decisions } = useReviewInbox();
  const count = decisions.rows && !decisions.error ? pending : 0;
  const people = lib.index.people;
  const guests = useMemo(
    () => interviewees(entries, people),
    [entries, people],
  );
  const { list, counts, filter } = useMemo(
    () =>
      filterCollection(
        entries,
        kind,
        status,
        query,
        selection,
        favorites.ids,
        people,
        lib.index.matchesMemory,
      ),
    [entries, kind, status, query, selection, favorites.ids, people, lib.index],
  );
  if (filter !== status) setStatus(filter);
  const copies = entries.filter((e) => e.group === "pending").length;
  if (selection.person && !guests.some((p) => p.id === selection.person))
    setSelection({ ...selection, person: "" });
  const dates = useMemo(
    () =>
      order === "historical" ? historicalDates(lib.data, lib.index) : undefined,
    [order, lib.data, lib.index],
  );
  const rows = useMemo(
    () => organize(list, group, people, selection.person, dates),
    [list, group, people, selection.person, dates],
  );
  const guest = people.get(selection.person);
  const restricted =
    kind !== "all" ||
    filter !== "all" ||
    !!guest ||
    selection.favoritesOnly ||
    selection.highlightsOnly;
  const summary = [
    kind !== "all" ? types[kind] : "",
    filter !== "all" ? groups[filter] : "",
    dates ? "Fecha histórica" : "",
    group === "period"
      ? "Por periodo"
      : group === "person"
        ? "Por persona"
        : "",
    guest?.name,
    selection.favoritesOnly ? "Favoritos" : "",
    selection.highlightsOnly ? "Con destacados" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (search)
    return <SearchPanel initial={query} close={() => setSearch(false)} />;
  if (batch)
    return (
      <MemoryBatch
        items={batch}
        favorites={favorites}
        close={() => setBatch(null)}
      />
    );
  return (
    <Screen
      list={{
        data: rows,
        keyExtractor: (row) => row.key,
        renderItem: ({ item }) => (
          <View style={{ gap: 10 }}>
            {!!item.heading && <Copy kind="heading">{item.heading}</Copy>}
            <CollectionCard
              entry={item.memory}
              date={item.date}
              query={query}
              favorite={favorites.ids.has(item.memory.id)}
              ready={favorites.ready}
              toggle={() => void favorites.toggle(item.memory.id)}
              blocked={blocked}
              loading={busy === item.memory.key}
              retry={() =>
                perform(item.memory.key, () => lib.retry(item.memory.item))
              }
            />
          </View>
        ),
        ListFooterComponent:
          lib.demo || !lib.lastSync ? null : (
            <Copy kind="small">
              Última actualización ·{" "}
              {new Date(lib.lastSync).toLocaleString("es")}
            </Copy>
          ),
      }}
    >
      <View style={{ gap: 12 }}>
        <View style={[styles.row, { justifyContent: "space-between" }]}>
          <Copy kind="title" style={{ flexShrink: 1 }}>
            Tus recuerdos
          </Copy>
          <View style={styles.row}>
            <Badge>{entries.length}</Badge>
            {!lib.demo && !!apiUrl && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Actualizar actividad"
                disabled={blocked}
                accessibilityState={{
                  busy: busy === "refresh",
                  disabled: blocked,
                }}
                onPress={() => perform("refresh", lib.refresh)}
                style={{ padding: 12, opacity: blocked ? 0.5 : 1 }}
              >
                <Icon name="refresh-cw" />
              </Pressable>
            )}
          </View>
        </View>
        <Button
          secondary
          label="Cronología familiar"
          icon="calendar"
          onPress={() => router.push("/timeline")}
        />
        {!lib.demo && (
          <>
            <Button
              secondary={!count}
              label={
                count ? "Bandeja de revisión · " + count : "Bandeja de revisión"
              }
              icon="inbox"
              onPress={() => router.push("/inbox")}
            />
            {!!lib.user && (
              <Button
                secondary
                label="Libro de recuerdos"
                icon="book"
                onPress={() => router.push("/book")}
              />
            )}
          </>
        )}
        {!lib.demo && lib.syncState === "failed" && (
          <Copy accessibilityLiveRegion="polite">
            Sin conexión confirmada. Se muestra la última copia guardada.
          </Copy>
        )}
        {!lib.demo && copies > 0 && (
          <Card>
            <Copy kind="label">Solo en este dispositivo · {copies}</Copy>
            <Copy kind="small">
              Actualizar no envía estos audios. Puedes crear una copia cifrada o
              elegir cuáles enviar para su análisis.
            </Copy>
            <Button
              secondary
              icon="archive"
              label="Gestionar copias pendientes"
              onPress={() =>
                router.push({
                  pathname: "/preferences/[section]",
                  params: { section: "sync" },
                })
              }
            />
          </Card>
        )}
        {!lib.demo && deferrals.failed && (
          <View style={{ gap: 8 }}>
            <Copy>No se pudieron leer los aplazamientos de esta cuenta.</Copy>
            <Button
              secondary
              label="Reintentar carga"
              onPress={deferrals.retry}
            />
          </View>
        )}
        <View style={styles.row}>
          <TextInput
            accessibilityLabel="Buscar recuerdos"
            placeholder="Persona, lugar o palabra…"
            value={query}
            onChangeText={setQuery}
            style={[styles.input, { flex: 1, minWidth: 0 }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Buscar en todo"
            onPress={() => setSearch(true)}
            style={{ padding: 13 }}
          >
            <Icon name="search" />
          </Pressable>
        </View>
        {!!entries.length && (
          <>
            <View style={[styles.row, { flexWrap: "wrap" }]}>
              <Button
                style={{ flexGrow: 1, flexBasis: 176, paddingHorizontal: 6 }}
                secondary
                icon="sliders"
                expanded={!!options}
                label={options ? "Cerrar opciones" : "Ordenar y filtrar"}
                onPress={() => setOptions(options ? null : "content")}
              />
              {!!list.length && (
                <Button
                  secondary
                  style={{ flexGrow: 1, flexBasis: 136, paddingHorizontal: 6 }}
                  label="Seleccionar"
                  icon="check-square"
                  onPress={() => {
                    const unique = new Map(
                      rows.map(({ memory: { id, title, createdAt, item } }) => [
                        id,
                        {
                          id,
                          title,
                          createdAt,
                          documentKind:
                            "segments" in item ? undefined : item.kind,
                        },
                      ]),
                    );
                    setBatch([...unique.values()]);
                  }}
                />
              )}
            </View>
            {options && (
              <CompactOptions.Provider value={true}>
                <View style={{ gap: 8 }}>
                  <View style={[styles.row, { gap: 5, flexWrap: "wrap" }]}>
                    <Option
                      grid
                      label="Contenido"
                      selected={options === "content"}
                      onPress={() => setOptions("content")}
                    />
                    <Option
                      grid
                      label="Orden"
                      selected={options === "order"}
                      onPress={() => setOptions("order")}
                    />
                    {!!guests.length && (
                      <Option
                        grid
                        label="Personas"
                        selected={options === "people"}
                        onPress={() => setOptions("people")}
                      />
                    )}
                  </View>
                  {(options === "content" ||
                    (options === "people" && !guests.length)) && (
                    <>
                      <View
                        style={[styles.row, { gap: 5, flexWrap: "wrap" }]}
                        accessibilityLabel="Tipo de contenido"
                      >
                        {(Object.keys(types) as Kind[]).map((k) => (
                          <Option
                            key={k}
                            grid
                            label={types[k]}
                            selected={kind === k}
                            onPress={() => setKind(k)}
                          />
                        ))}
                      </View>
                      <View
                        style={[styles.row, { gap: 5, flexWrap: "wrap" }]}
                        accessibilityLabel="Estado"
                      >
                        <Option
                          label={"Todos los estados · " + counts.all}
                          selected={filter === "all"}
                          onPress={() => setStatus("all")}
                        />
                        {(Object.keys(groups) as Status[])
                          .filter((k) => counts[k] > 0)
                          .map((k) => (
                            <Option
                              key={k}
                              label={groups[k] + " · " + counts[k]}
                              selected={filter === k}
                              onPress={() => setStatus(k)}
                            />
                          ))}
                      </View>
                      <View style={[styles.row, { flexWrap: "wrap" }]}>
                        <Option
                          label="Favoritos"
                          selected={selection.favoritesOnly}
                          onPress={() =>
                            setSelection({
                              ...selection,
                              favoritesOnly: !selection.favoritesOnly,
                            })
                          }
                        />
                        <Option
                          label="Con destacados"
                          selected={selection.highlightsOnly}
                          onPress={() =>
                            setSelection({
                              ...selection,
                              highlightsOnly: !selection.highlightsOnly,
                            })
                          }
                        />
                      </View>
                    </>
                  )}
                  {options === "order" && (
                    <>
                      <Choices<Order>
                        label="Ordenar por"
                        choices={[
                          ["recorded", "Fecha de incorporación"],
                          ["historical", "Fecha histórica"],
                        ]}
                        value={order}
                        change={setOrder}
                      />
                      <Choices<Group>
                        label="Agrupar por"
                        choices={[
                          ["none", "Sin agrupar"],
                          ["period", dates ? "Década" : "Mes"],
                          ["person", "Persona"],
                        ]}
                        value={group}
                        change={setGroup}
                      />
                    </>
                  )}
                  {options === "people" && !!guests.length && (
                    <GuestOptions
                      label="Persona vinculada"
                      guests={guests}
                      value={selection.person}
                      change={(person) =>
                        setSelection({ ...selection, person })
                      }
                    />
                  )}
                  {!!summary && (
                    <Button
                      secondary
                      style={{
                        minHeight: 44,
                        paddingVertical: 6,
                      }}
                      label="Limpiar"
                      onPress={() => {
                        setKind("all");
                        setStatus("all");
                        setSelection(unrestricted);
                        setOrder("recorded");
                        setGroup("none");
                      }}
                    />
                  )}
                </View>
              </CompactOptions.Provider>
            )}
            {!options && !!summary && <Copy kind="small">{summary}</Copy>}
            {!!favorites.error && (
              <Copy accessibilityRole="alert">{favorites.error}</Copy>
            )}
          </>
        )}
      </View>
      {(!!query.trim() || restricted || group !== "none") &&
        list.length > 0 && (
          <Copy kind="small" accessibilityLiveRegion="polite">
            {list.length === 1 ? "1 resultado" : list.length + " resultados"}
          </Copy>
        )}
      {entries.length > 0 && !list.length && !restricted && (
        <Empty
          title="No encontramos ese recuerdo"
          text="Prueba con otra palabra o borra la búsqueda."
          action={
            <Button
              label="Borrar búsqueda"
              icon="x"
              onPress={() => setQuery("")}
            />
          }
        />
      )}
      {entries.length > 0 && !list.length && restricted && (
        <Empty
          title="No hay coincidencias con este filtro"
          text="Prueba a quitar los filtros. Se conservará la búsqueda."
          action={
            <Button
              label="Quitar filtro"
              icon="x"
              onPress={() => {
                setKind("all");
                setStatus("all");
                setSelection(unrestricted);
              }}
            />
          }
        />
      )}
      {!entries.length && (
        <Empty
          title="Todavía no tienes recuerdos"
          text="Empieza con una charla sencilla. Los recuerdos aparecerán aquí."
          action={
            <Button
              label="Grabar una conversación"
              icon="mic"
              onPress={() => void lib.run(lib.start)}
            />
          }
        />
      )}
    </Screen>
  );
}

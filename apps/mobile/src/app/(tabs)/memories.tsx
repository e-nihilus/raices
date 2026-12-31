import { Choices, GuestOptions, Option } from "../../components/MemoryOptions";
import { useMemoryFavorites } from "../../state/useMemoryFavorites";
import {
  historicalDates,
  interviewees,
  organize,
  selectMemories,
  unrestricted,
  type Order,
  type Group,
} from "../../lib/memory-organization";
import { useMemo, useState } from "react";
import { View } from "react-native";
import {
  Field as TextInput,
  Badge,
  Button,
  Copy,
  Empty,
  Screen,
  colors,
  styles,
} from "../../components/ui";
import { MemoryCard } from "../../components/MemoryCard";
import {
  memoryExcerpt,
  groupMemories,
  memoryResults,
  type MemoryFilter,
} from "../../lib/memory-filters";
import { router } from "expo-router";
import { useLibrary } from "../../state/LibraryProvider";
export default function Memories() {
  const { demo, user } = useLibrary();
  const owner = demo ? "demo" : (user ?? "local");
  return <Collection key={owner} owner={owner} />;
}

function Collection({ owner }: { owner: string }) {
  const favorites = useMemoryFavorites(owner);
  const [order, setOrder] = useState<Order>("recorded");
  const [group, setGroup] = useState<Group>("none");
  const [options, setOptions] = useState(false);
  const [selection, setSelection] = useState(unrestricted);
  const lib = useLibrary();
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState<MemoryFilter>("all");
  const { groups, filters } = useMemo(
    () => groupMemories(lib.data.conversations),
    [lib.data.conversations],
  );
  // El último trabajo del grupo puede terminar durante la sincronización.
  if (filter !== "all" && !groups[filter].length) setFilter("all");
  const pending = useMemo(() => {
    let count = 0;
    for (const memory of groups.all)
      for (const claim of memory.claims)
        if (claim.certainty !== "confirmed") count++;
    return count;
  }, [groups]);
  const { list: matches, state } = useMemo(
    () => memoryResults(groups, filter, query, lib.index.matchesMemory),
    [groups, filter, query, lib.index],
  );
  const people = lib.index.people;
  const guests = useMemo(
    () => interviewees(groups.all, people),
    [groups, people],
  );
  if (selection.person && !guests.some((p) => p.id === selection.person))
    setSelection({ ...selection, person: "" });
  const dates = useMemo(
    () =>
      order === "historical" ? historicalDates(lib.data, lib.index) : undefined,
    [order, lib.data, lib.index],
  );
  const list = useMemo(
    () => selectMemories(matches, selection, favorites.ids),
    [matches, selection, favorites.ids],
  );
  const rows = useMemo(
    () => organize(list, group, people, selection.person, dates),
    [list, group, people, selection.person, dates],
  );
  const guest = people.get(selection.person);
  const restricted =
    !!guest || selection.favoritesOnly || selection.highlightsOnly;
  const summary = [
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
  return (
    <Screen
      list={{
        data: rows,
        keyExtractor: (row) => row.key,
        renderItem: ({ item }) => (
          <View style={{ gap: 10 }}>
            {!!item.heading && <Copy kind="heading">{item.heading}</Copy>}
            <MemoryCard
              memory={item.memory}
              organization={{
                date: item.date,
                excerpt: memoryExcerpt(item.memory, query, people),
                favorite: favorites.ids.has(item.memory.id),
                ready: favorites.ready,
                toggle: () => void favorites.toggle(item.memory.id),
              }}
            />
          </View>
        ),
        ListFooterComponent: lib.demo ? null : (
          <Button
            secondary
            label="Actualizar recuerdos"
            icon="refresh-cw"
            onPress={() => void lib.run(lib.refresh)}
          />
        ),
      }}
    >
      <View style={{ gap: 12 }}>
        <View style={[styles.row, { justifyContent: "space-between" }]}>
          <Copy kind="title">Tus recuerdos</Copy>
          <Badge>{lib.data.conversations.length}</Badge>
        </View>
        <Button
          secondary
          label="Cronología familiar"
          icon="calendar"
          onPress={() => router.push("/timeline" as never)}
        />
        {!lib.demo && pending > 0 && (
          <Button
            label={`Revisar ${pending} ${pending === 1 ? "dato pendiente" : "datos pendientes"}`}
            icon="message-circle"
            onPress={() => router.push("/review" as never)}
          />
        )}
        <TextInput
          accessibilityLabel="Buscar recuerdos"
          placeholder="Buscar por persona, lugar o palabra…"
          value={query}
          onChangeText={setQuery}
          style={styles.input}
          placeholderTextColor={colors.muted}
        />
        <View style={[styles.row, { gap: 8, flexWrap: "wrap" }]}>
          {filters.map(([key, label]) => (
            <Option
              key={key}
              selected={filter === key}
              onPress={() => setFilter(key)}
              label={label + " (" + groups[key].length + ")"}
            />
          ))}
        </View>
        {!!groups.all.length && (
          <>
            <Button
              secondary
              icon="sliders"
              expanded={options}
              label={options ? "Cerrar opciones" : "Ordenar y filtrar"}
              onPress={() => setOptions(!options)}
            />
            {options && (
              <>
                <Choices<Order>
                  label="Ordenar por"
                  choices={[
                    ["recorded", "Grabación"],
                    ["historical", "Fecha histórica"],
                  ]}
                  value={order}
                  change={setOrder}
                />
                <Copy kind="small">
                  {dates
                    ? "Se usa la primera fecha documentada en la cronología. Los recuerdos sin fecha aparecen al final."
                    : "Primero las grabaciones más recientes."}
                </Copy>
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
                {group === "person" && (
                  <Copy kind="small">
                    Cada recuerdo aparece bajo cada participante y se cuenta una
                    sola vez.
                  </Copy>
                )}
                {!!guests.length && (
                  <GuestOptions
                    guests={guests}
                    value={selection.person}
                    change={(person) => setSelection({ ...selection, person })}
                  />
                )}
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
                <Copy kind="small">
                  Los favoritos se guardan en este dispositivo para esta cuenta.
                </Copy>
                <Button
                  label="Ver resultados"
                  icon="check"
                  onPress={() => setOptions(false)}
                />
              </>
            )}
            {!options && !!summary && <Copy kind="small">{summary}</Copy>}
            {!!favorites.error && (
              <Copy accessibilityRole="alert">{favorites.error}</Copy>
            )}
          </>
        )}
      </View>
      {state === "noFailures" && !restricted && (
        <Copy kind="small">No hay recuerdos con errores de análisis.</Copy>
      )}
      {(!!query.trim() || restricted || group !== "none") &&
        list.length > 0 && (
          <Copy kind="small" accessibilityLiveRegion="polite">
            {list.length === 1 ? "1 resultado" : list.length + " resultados"}
          </Copy>
        )}
      {state === "noMatch" && (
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
      {(state === "filtered" || (matches.length > 0 && !list.length)) && (
        <Empty
          title="No hay coincidencias con este filtro"
          text="Prueba a quitar los filtros. Se conservará la búsqueda."
          action={
            <Button
              label="Quitar filtro"
              icon="x"
              onPress={() => {
                setFilter("all");
                setSelection(unrestricted);
              }}
            />
          }
        />
      )}
      {state === "empty" && (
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

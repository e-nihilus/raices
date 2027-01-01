import { router, useIsFocused } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useLibrary } from "../state/LibraryProvider";
import { mapKey } from "../lib/local-cleanup";
import { cleanup } from "../lib/cleanup-device";
import { readPrivate } from "../lib/private-store";
import {
  findCities,
  locate,
  mapItems,
  kinds,
  parseMap,
  type Kind,
  type City,
  type Placement,
  type MapItem,
} from "../lib/family-map";
import { Button, Card, Copy, Screen, Field, styles } from "./ui";
import { Choices } from "./MemoryOptions";
import { FamilyAtlas } from "./FamilyAtlas";

function Picker({
  label,
  hint = "",
  value,
  choose,
}: {
  label: string;
  hint?: string;
  value?: City;
  choose: (p?: City) => void;
}) {
  const [query, search] = useState(hint);
  const matches = useMemo(() => findCities(query), [query]);
  const [limit, more] = useState(5);
  if (value)
    return (
      <Button
        secondary
        label={label + " · " + value.label + " · Cambiar"}
        onPress={() => choose()}
      />
    );
  return (
    <>
      <Copy kind="label">{label}</Copy>
      <Field
        style={styles.input}
        accessibilityLabel={label}
        placeholder="Buscar localidad"
        value={query}
        onChangeText={(v) => {
          search(v);
          more(5);
        }}
        maxLength={70}
        autoCorrect={false}
      />
      {query.trim().length >= 2 && !matches.length && (
        <Copy>
          No figura en el catálogo. Busca una localidad cercana o deja el lugar
          sin marcar.
        </Copy>
      )}
      {matches.length > 1 && (
        <Copy>Hay varias coincidencias. Comprueba la región y el país.</Copy>
      )}
      {matches.slice(0, limit).map((c) => (
        <Button
          secondary
          key={c.id}
          label={c.label}
          onPress={() => choose(c)}
        />
      ))}
      {matches.length > limit && (
        <Button
          secondary
          label="Más localidades"
          onPress={() => more(limit + 5)}
        />
      )}
    </>
  );
}
function Editor({
  item,
  point,
  busy,
  save,
  cancel,
}: {
  item: MapItem;
  point?: ReturnType<typeof locate>;
  busy: boolean;
  save: (value: Placement) => void;
  cancel: () => void;
}) {
  const [city, setCity] = useState(point?.city);
  const [origin, from] = useState(point?.origin);
  const moving = item.kind === "move";
  const hint = item.hint && findCities(item.hint).length ? item.hint : "";
  return (
    <>
      <Copy kind="small">
        Comprueba la fuente antes de confirmar. Usa solo localidades, sin calles
        ni domicilios.
      </Copy>
      <Picker
        label={moving ? "Localidad de destino" : "Localidad"}
        hint={hint}
        value={city}
        choose={setCity}
      />
      {moving && (
        <Picker label="Origen (opcional)" value={origin} choose={from} />
      )}
      {!!city && city === origin && (
        <Copy>Elige un origen distinto del destino.</Copy>
      )}
      <Button
        disabled={busy || !city || origin === city}
        label="Confirmar localidad"
        onPress={() => city && save({ city: city.id, origin: origin?.id })}
      />
      <Button secondary disabled={busy} label="Cancelar" onPress={cancel} />
    </>
  );
}

export default function FamilyMap({
  personId,
  owner,
}: {
  personId?: string;
  owner: string;
}) {
  const { data, index } = useLibrary();
  const items = useMemo(
    () => mapItems(data, personId, index),
    [data, personId, index],
  );
  const [saved, setSaved] = useState<Record<string, Placement>>();
  const [busy, working] = useState(false);
  const [error, notify] = useState("");
  const lock = useRef(false);
  const [attempt, retry] = useState(0);
  const [editing, edit] = useState<string>();
  const [filter, select] = useState<Kind | "all" | "pending">("all");
  const [focus, center] = useState<City>();
  const [listOnly, toggle] = useState(false);
  const key = mapKey(owner);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    let active = true;
    void readPrivate(key)
      .then((raw) => {
        if (active && !lock.current) {
          setSaved(parseMap(raw));
          notify("");
        }
      })
      .catch(() => {
        if (active) notify("No se pudieron leer los lugares de esta cuenta.");
      });
    return () => {
      active = false;
    };
  }, [focused, key, attempt]);
  async function save(item: MapItem, value?: Placement) {
    if (!saved || lock.current) return;
    lock.current = true;
    working(true);
    try {
      const next = parseMap(await readPrivate(key));
      if (JSON.stringify(next[item.key]) !== JSON.stringify(saved[item.key])) {
        setSaved(next);
        edit(undefined);
        notify("El lugar cambió. Revísalo antes de continuar.");
        return;
      }
      if (value) next[item.key] = value;
      else delete next[item.key];
      await cleanup.write(owner, key, JSON.stringify(next));
      setSaved(next);
      center(undefined);
      edit(undefined);
      notify("");
      if (filter === "pending" && value) select("all");
    } catch {
      notify("No se guardó el cambio. Vuelve a intentarlo.");
    } finally {
      working(false);
      lock.current = false;
    }
  }
  const { rows, points, routes, numbers } = useMemo(() => {
    const rows = items
      .map((item) => ({ item, point: locate(item, saved?.[item.key]) }))
      .filter(
        ({ item, point }) =>
          filter === "all" ||
          (filter === "pending" ? !point : item.kind === filter),
      );
    const numbers = new Map<City, number>();
    const routes: [City, City][] = [];
    for (const { point } of rows) {
      if (!point) continue;
      const { origin, city } = point;
      if (origin) {
        if (!numbers.has(origin)) numbers.set(origin, numbers.size + 1);
        routes.push([origin, city]);
      }
      if (!numbers.has(city)) numbers.set(city, numbers.size + 1);
    }
    return { rows, points: [...numbers.keys()], routes, numbers };
  }, [items, saved, filter]);
  const active = focus && numbers.has(focus) ? focus : undefined;
  const place = (c: City) => numbers.get(c) + " · " + c.label;
  function open(item: MapItem) {
    router.push(
      item.document
        ? {
            pathname: "/document/[id]",
            params: { id: item.source, citation: item.citation },
          }
        : {
            pathname: "/memory/[id]",
            params: { id: item.source, segment: item.segment },
          },
    );
  }
  return (
    <Screen
      back
      title="Mapa familiar"
      list={{
        data: rows,
        keyExtractor: (r) => r.item.key,
        renderItem: ({ item: { item, point } }) => (
          <Card>
            <Copy kind="heading">
              {[kinds[item.kind], item.date].filter(Boolean).join(" · ")}
            </Copy>
            {!!item.people?.length && <Copy>{item.people.join(" · ")}</Copy>}
            {item.uncertain && (
              <Copy kind="small">Datos por revisar en la fuente</Copy>
            )}
            {point ? (
              <Copy kind="label">
                {point.origin ? place(point.origin) + " → " : ""}
                {place(point.city)}
              </Copy>
            ) : (
              <Copy kind="small">Sin ubicar · fuera del mapa</Copy>
            )}
            <Button
              secondary
              icon="book-open"
              label={
                item.kind === "photo"
                  ? "Abrir fotografía"
                  : item.kind === "story"
                    ? "Abrir historia"
                    : "Abrir cita"
              }
              onPress={() => open(item)}
            />
            {editing === item.key ? (
              <>
                <Copy>{item.title}</Copy>
                <Editor
                  key={item.key}
                  item={item}
                  point={point}
                  busy={busy}
                  save={(p) => void save(item, p)}
                  cancel={() => edit(undefined)}
                />
              </>
            ) : (
              <>
                <Button
                  secondary
                  icon="map-pin"
                  label={point ? "Cambiar lugar" : "Revisar lugar"}
                  disabled={busy || !saved}
                  onPress={() => edit(item.key)}
                />
                {point && (
                  <Button
                    secondary
                    disabled={busy}
                    label="Quitar del mapa"
                    onPress={() => void save(item)}
                  />
                )}
              </>
            )}
          </Card>
        ),
      }}
    >
      <Copy kind="heading">
        {personId ? index.people.get(personId)?.name : "Lugares de la familia"}
      </Copy>
      {!listOnly && !!points.length && (
        <>
          <FamilyAtlas
            points={points}
            routes={routes}
            focus={active}
            onSelect={center}
          />
          <Copy kind="small">
            Natural Earth · Centros aproximados. Las líneas unen el origen y el
            destino.
          </Copy>
          {active && <Copy kind="label">{place(active)}</Copy>}
          <View style={[styles.row, { flexWrap: "wrap", gap: 8 }]}>
            {points.length > 1 && (
              <Button
                secondary
                label="Siguiente lugar"
                onPress={() =>
                  center(
                    points[
                      (active ? points.indexOf(active) + 1 : 1) % points.length
                    ],
                  )
                }
              />
            )}
            <Button
              secondary
              label={active ? "Ver conjunto" : "Acercar"}
              onPress={() => center(active ? undefined : points[0])}
            />
          </View>
        </>
      )}
      <Copy kind="small">
        Solo se muestran localidades confirmadas. Se guardan en este dispositivo
        y puedes quitarlas sin cambiar las fuentes.
      </Copy>
      {!!error && (
        <Card tone="warning">
          <Copy accessibilityLiveRegion="polite">{error}</Copy>
          <Button
            secondary
            label="Volver a cargar"
            onPress={() => retry((n) => n + 1)}
          />
        </Card>
      )}
      <Button
        secondary
        icon={listOnly ? "map" : "list"}
        label={listOnly ? "Mostrar mapa" : "Solo lista"}
        onPress={() => toggle(!listOnly)}
      />
      <Choices<Kind | "all" | "pending">
        label="Mostrar"
        choices={[
          ["all", "Todo"],
          ["pending", "Sin ubicar"],
          ...Object.entries(kinds).map(([k, v]) => [k as Kind, v] as const),
        ]}
        value={filter}
        change={(k) => {
          select(k);
          center(undefined);
          edit(undefined);
        }}
      />
      <Copy kind="heading" accessibilityLiveRegion="polite">
        {points.length} {points.length === 1 ? "localidad" : "localidades"} ·{" "}
        {rows.length} {rows.length === 1 ? "entrada" : "entradas"}
      </Copy>
      {!rows.length ? (
        <Copy>
          {!items.length
            ? "En la ficha, abre «Perfil multimedia» para vincular y autorizar recuerdos o fotos."
            : "No hay entradas con este filtro."}
        </Copy>
      ) : (
        !points.length && (
          <Copy>Elige «Revisar lugar» para situar una entrada.</Copy>
        )
      )}
    </Screen>
  );
}

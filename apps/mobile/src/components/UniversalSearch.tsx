import { useMemo, useState } from "react";
import { Pressable } from "react-native";
import { router } from "expo-router";
import { normalizeName } from "@raices/shared";
import {
  categories,
  createUniversalSearch,
  type Hit,
} from "../lib/universal-search";
import { useTreePerspective } from "../state/TreePerspective";
import { useLibrary } from "../state/LibraryProvider";
import { Badge, Button, Card, Copy, Field, Screen, styles } from "./ui";

function open(target: Hit["target"]) {
  const { id } = target;
  if (target.kind === "person")
    return router.push({ pathname: "/person/[id]", params: { id } });
  if (target.kind === "document")
    return router.push({
      pathname: "/document/[id]",
      params: { id, citation: target.citation },
    });
  router.push({
    pathname: "/memory/[id]",
    params: { id, segment: target.segment },
  });
}

export type SearchRow = { key: string; heading?: string; hit: Hit };
export function renderSearchRow({
  item: { heading, hit },
}: {
  item: SearchRow;
}) {
  return (
    <>
      {!!heading && <Copy kind="heading">{heading}</Copy>}
      <Pressable accessibilityRole="button" onPress={() => open(hit.target)}>
        <Card style={{ gap: 4 }}>
          <Copy kind="label">{hit.title}</Copy>
          {!!hit.detail && <Copy kind="small">{hit.detail}</Copy>}
          {hit.pending && <Badge warm>Identidad pendiente de revisar</Badge>}
        </Card>
      </Pressable>
    </>
  );
}

export function useUniversalSearch(query: string) {
  const { data, index } = useLibrary();
  const { perspectiveId, ownId } = useTreePerspective();
  const reference = perspectiveId ?? ownId;
  const search = useMemo(
    () => createUniversalSearch(data, index, reference),
    [data, index, reference],
  );
  const term = normalizeName(query);
  const { groups, role, origin } = useMemo(() => search(term), [term, search]);
  const rows = useMemo(
    () =>
      categories.flatMap((name) =>
        groups[name].map((hit, i) => ({
          key: name + ":" + i,
          heading: i === 0 ? name + " · " + groups[name].length : undefined,
          hit,
        })),
      ),
    [groups],
  );
  return { rows, role, origin, term };
}
export function UniversalSearch({
  query,
  change,
  results,
}: {
  query: string;
  change: (q: string) => void;
  results: ReturnType<typeof useUniversalSearch>;
}) {
  const { demo, syncState } = useLibrary();
  const { role, origin, term, rows } = results;
  const count = rows.length;
  return (
    <>
      <Copy kind="heading">Buscar en toda la biblioteca</Copy>
      <Field
        accessibilityLabel="Búsqueda universal"
        placeholder="Nombre, alias, lugar o parentesco…"
        value={query}
        onChangeText={change}
        style={styles.input}
      />
      <Copy kind="small">
        {origin
          ? "Parentescos desde " + origin + " · Prueba «mi abuela»."
          : "Elige una referencia en Familia para buscar por parentesco."}
      </Copy>
      <Copy kind="small">
        {demo
          ? "Solo se busca en el ejemplo."
          : syncState === "failed"
            ? "Sin actualizar. Solo se busca en la última copia de este dispositivo."
            : "Se busca en los datos de este dispositivo. El audio y los archivos originales pueden necesitar conexión."}
      </Copy>
      {!!term && (
        <>
          <Copy kind="small" accessibilityLiveRegion="polite">
            {count
              ? count === 1
                ? "1 resultado"
                : count + " resultados"
              : "Sin resultados en la biblioteca disponible."}
          </Copy>
          {role && (
            <Copy kind="small">
              Las menciones literales pueden referirse a la familia de quien
              habla.
            </Copy>
          )}
        </>
      )}
    </>
  );
}

export function SearchPanel({
  initial = "",
  close,
}: {
  initial?: string;
  close: () => void;
}) {
  const [query, change] = useState(initial);
  const results = useUniversalSearch(query);
  return (
    <Screen list={{ data: results.rows, renderItem: renderSearchRow }}>
      <Button
        secondary
        icon="arrow-left"
        label="Cerrar búsqueda"
        onPress={close}
      />
      <UniversalSearch query={query} change={change} results={results} />
    </Screen>
  );
}

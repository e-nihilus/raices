import { useMemo, useState } from "react";
import { View } from "react-native";
import type { FamilyGraph, Person } from "@raices/shared";
import {
  initialFilter,
  treeScopes,
  visibleFamily,
  type TreeFilter,
} from "../lib/tree-views";
import { Button, Copy, styles } from "./ui";
import { useLibrary } from "../state/LibraryProvider";
import { PersonPicker } from "./PersonalSettings";

export function TreeViewOptions({
  people,
  graph,
  start,
  filter,
  apply,
}: {
  people: Person[];
  graph: FamilyGraph;
  start: string;
  filter: TreeFilter;
  apply: (value: TreeFilter) => void;
}) {
  const [draft, set] = useState(filter);
  const [picking, pick] = useState(false);
  const { visible, branches, depth } = useMemo(
    () => visibleFamily(people, graph, start, draft),
    [people, graph, start, draft],
  );
  const limit = (generations: number) =>
    set({ ...draft, generations, folded: [] });
  const { index } = useLibrary();
  const root = index.personName(start);
  const folded = new Set(draft.folded);
  const choices = people.filter(
    (p) => branches.has(p.id) && visible.has(p.id) && !folded.has(p.id),
  );
  if (picking)
    return (
      <>
        <Button secondary label="Volver a vistas" onPress={() => pick(false)} />
        <Copy>
          Elige la ficha que quedará visible. Se ocultarán los familiares que
          sigan por esa rama desde {root}.
        </Copy>
        <PersonPicker
          people={choices}
          select={(p) => {
            set({ ...draft, folded: [...draft.folded, p.id] });
            pick(false);
          }}
        />
      </>
    );
  return (
    <>
      <Copy kind="label">Desde {root}</Copy>
      <View style={[styles.row, { flexWrap: "wrap" }]}>
        {(Object.keys(treeScopes) as TreeFilter["scope"][]).map((scope) => (
          <Button
            key={scope}
            label={treeScopes[scope]}
            secondary={scope !== draft.scope}
            onPress={() => set({ ...initialFilter, scope })}
          />
        ))}
      </View>
      {draft.scope === "close" ? (
        <Copy kind="small">
          Progenitores, hermanos, parejas actuales e hijos.
        </Copy>
      ) : (
        <>
          <Copy kind="label">Generaciones visibles</Copy>
          <Copy kind="small">
            Desde la generación de {root}, hacia arriba o hacia abajo según la
            vista.
          </Copy>
          <View style={[styles.row, { flexWrap: "wrap" }]}>
            <Button
              secondary={!!draft.generations}
              label="Todas"
              onPress={() => limit(0)}
            />
            <Button
              secondary={!draft.generations}
              label="Limitar"
              disabled={!depth}
              onPress={() => limit(draft.generations || 1)}
            />
          </View>
          {draft.generations > 0 && (
            <View style={[styles.row, { flexWrap: "wrap" }]}>
              <Button
                secondary
                icon="minus"
                label="Menos"
                disabled={draft.generations <= 1}
                onPress={() => limit(draft.generations - 1)}
              />
              <Copy kind="label">{draft.generations}</Copy>
              <Button
                secondary
                icon="plus"
                label="Más"
                disabled={draft.generations >= depth}
                onPress={() => limit(draft.generations + 1)}
              />
            </View>
          )}
          <Button
            secondary
            icon="git-branch"
            label="Plegar rama"
            disabled={!choices.length}
            onPress={() => pick(true)}
          />
          {people
            .filter((p) => folded.has(p.id))
            .map((p) => (
              <Button
                secondary
                key={p.id}
                label={"Desplegar rama de " + index.personName(p.id)}
                onPress={() =>
                  set({
                    ...draft,
                    folded: draft.folded.filter((id) => id !== p.id),
                  })
                }
              />
            ))}
        </>
      )}
      <Copy kind="small" accessibilityLiveRegion="polite">
        {visible.size} de {people.length} fichas visibles. Solo cambia la vista.
      </Copy>
      <Button label="Aplicar vista" onPress={() => apply(draft)} />
    </>
  );
}

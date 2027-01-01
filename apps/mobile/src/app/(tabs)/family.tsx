import { useTreePerspective } from "../../state/TreePerspective";
import { preference } from "../../lib/preferences";
import { useState } from "react";
import { useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { Button, Copy, Empty, Screen, colors } from "../../components/ui";
import { FamilyQuickActions } from "../../components/FamilyActions";
import { FamilyTreeMap } from "../../components/FamilyTreeMap";
import { ReferencePerson } from "../../components/ManualFamily";
import { useLibrary } from "../../state/LibraryProvider";

function openPerson(id: string) {
  router.push({ pathname: "/person/[id]", params: { id } });
}

export default function Family() {
  const compact = useWindowDimensions().width < 560;
  const { data, index, preferences, demo, user, syncState, refresh } =
    useLibrary();
  const [retrying, setRetrying] = useState(false);

  const { center, setCenter, perspectiveId } = useTreePerspective();
  const focus = index.people.has(center) ? center : "";
  const start =
    focus ||
    perspectiveId ||
    (demo ? "demo-elena" : data.referencePersonId) ||
    data.people[0]?.id;
  return (
    <Screen wide={data.people.length > 0}>
      <Copy
        kind="title"
        style={{
          color: colors.primary,
          fontSize: compact ? 26 : 34,
          lineHeight: compact ? 34 : 41,
        }}
      >
        Árbol familiar
      </Copy>
      {!demo && data.people.length > 0 && <FamilyQuickActions />}
      {!demo && syncState === "pending" && (
        <Copy>Actualizando el árbol y tu ficha…</Copy>
      )}
      {!demo && syncState === "failed" && (
        <>
          <Copy>No se han podido actualizar tu ficha y los parentescos.</Copy>
          <Button
            secondary
            disabled={retrying}
            label={retrying ? "Actualizando…" : "Volver a actualizar"}
            onPress={() => {
              setRetrying(true);
              void refresh()
                .catch(() => {})
                .finally(() => setRetrying(false));
            }}
          />
        </>
      )}
      {!demo && syncState === "ready" && !data.people.length && (
        <ReferencePerson />
      )}
      {!demo &&
        syncState === "ready" &&
        data.people.length > 0 &&
        !data.referencePersonId && (
          <Button
            secondary
            label="Mi lugar en el árbol"
            onPress={() => router.push(preference("reference"))}
          />
        )}
      {data.people.length > 0 && (
        <FamilyTreeMap
          key={JSON.stringify([preferences.treeView, data.referencePersonId])}
          focusId={focus || perspectiveId}
          perspectiveId={perspectiveId}
          explorer={{ data, start, focus, change: setCenter }}
          people={data.people}
          relationships={data.relationships}
          referencePersonId={data.referencePersonId}
          demo={demo}
          onOpenPerson={openPerson}
        />
      )}
      {!demo && data.people.length > 0 && !data.relationships?.length && (
        <Copy kind="small">
          Las conexiones aparecerán cuando se identifiquen parentescos en las
          conversaciones o documentos.
        </Copy>
      )}
      {!!user && !demo && !data.people.length && (
        <Button
          secondary
          icon="users"
          label="Familia y conexiones"
          onPress={() => router.push(preference("connections"))}
        />
      )}
      {!data.people.length && (
        <Empty
          title="Las historias nos conectan"
          text="Cuando proceses una conversación o documento con IA, las personas mencionadas aparecerán aquí con sus fuentes."
        />
      )}
    </Screen>
  );
}

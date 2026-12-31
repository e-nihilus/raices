import { useTreePerspective } from "../../state/TreePerspective";
import {preference} from "../../lib/preferences";
import {useState} from "react";
import { View, useWindowDimensions } from "react-native";
import { router, type Href } from "expo-router";
import { Button, Copy, Empty, Screen } from "../../components/ui";
import { FamilyTreeMap } from "../../components/FamilyTreeMap";
import { ReferencePerson } from "../../components/ManualFamily";
import { useLibrary } from "../../state/LibraryProvider";

function openPerson(id: string) {
  router.push({ pathname: "/person/[id]", params: { id } });
}

export default function Family() {
  const compact = useWindowDimensions().width < 560;
  const { data, preferences, demo,user, recording, syncState, refresh } = useLibrary();
  const [retrying, setRetrying] = useState(false);

  const { center, setCenter, perspectiveId } = useTreePerspective();
  const focus = data.people.some((p) => p.id === center) ? center : "";
  const start =
    focus || perspectiveId ||
    (demo ? "demo-elena" : data.referencePersonId) ||
    data.people[0]?.id;
  return (
    <Screen wide={data.people.length > 0}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <Copy
          kind="title"
          style={{
            color: "#244938",
            fontSize: compact ? 26 : 34,
            lineHeight: compact ? 34 : 41,
          }}
        >
          Árbol familiar
        </Copy>
        {!demo && data.people.length > 0 && (
          <Button
            label={compact ? "Editar con voz" : "Editar árbol con voz"}
            icon="mic"
            disabled={recording}
            style={{
              minHeight: 48,
              paddingVertical: 9,
              paddingHorizontal: compact ? 13 : 22,
            }}
            onPress={() => router.push("/voice-tree" as Href)}
          />
        )}
      </View>
      {!demo && !!user && data.conversations.filter(c=>c.status==="ready"&&c.segments.length).length>1 && (
        <Button secondary label="Revisar parentescos entre conversaciones" icon="git-branch" onPress={()=>router.push(preference("tree"))}/>
      )}
      {!demo && syncState === "pending" && <Copy>Actualizando el árbol y tu ficha…</Copy>}
      {!demo && syncState === "failed" && (
        <>
          <Copy>Falta comprobar tu ficha y los parentescos con el servidor.</Copy>
          <Button secondary disabled={retrying} label={retrying ? "Actualizando…" : "Reintentar sincronización"}
            onPress={() => {
              setRetrying(true);
              void refresh().catch(() => {}).finally(() => setRetrying(false));
            }} />
        </>
      )}
      {!demo && syncState === "ready" && !data.people.length && <ReferencePerson />}
      {!demo && syncState === "ready" && data.people.length > 0 && !data.referencePersonId && (
        <Button secondary label="Elegir mi ficha de referencia" onPress={()=>router.push(preference("reference"))}/>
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
      {!!user&&!demo&&!data.people.length&&<Button secondary icon="users" label="Familia y conexiones" onPress={()=>router.push(preference("connections"))}/>}
      {!data.people.length && (
        <Empty
          title="Las historias nos conectan"
          text="Cuando proceses una conversación o documento con IA, las personas mencionadas aparecerán aquí con sus fuentes."
        />
      )}
    </Screen>
  );
}

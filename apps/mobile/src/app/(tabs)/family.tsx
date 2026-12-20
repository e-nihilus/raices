import { useState } from "react";
import { FamilyExplorer } from "../../components/FamilyExplorer";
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
  const { data, demo } = useLibrary();

  const [center, setCenter] = useState("");
  const focus = data.people.some((p) => p.id === center) ? center : "";
  const start =
    focus ||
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
            style={{
              minHeight: 44,
              paddingVertical: 9,
              paddingHorizontal: compact ? 13 : 22,
            }}
            onPress={() => router.push("/voice-tree" as Href)}
          />
        )}
      </View>
      {!demo && !data.people.length && <ReferencePerson />}
      {!demo && data.people.length > 0 && !data.referencePersonId && (
        <Copy kind="small">
          No se ha podido identificar tu ficha de forma inequívoca. Completa tu
          nombre y apellidos en Ajustes para mostrar los parentescos.
        </Copy>
      )}
      {data.people.length > 0 && (
        <FamilyExplorer
          data={data}
          start={start}
          focus={focus}
          change={setCenter}
        />
      )}
      {data.people.length > 0 && (
        <FamilyTreeMap
          key={focus}
          focusId={focus}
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
      {!data.people.length && (
        <Empty
          title="Las historias nos conectan"
          text="Cuando proceses una conversación o documento con IA, las personas mencionadas aparecerán aquí con sus fuentes."
        />
      )}
    </Screen>
  );
}

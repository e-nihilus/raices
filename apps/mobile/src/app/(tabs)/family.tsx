import { router } from "expo-router";
import {
  Badge,
  Copy,
  Empty,
  Screen,
  colors,
} from "../../components/ui";
import { FamilyTreeMap } from "../../components/FamilyTreeMap";
import { useLibrary } from "../../state/LibraryProvider";

function openPerson(id: string) {
  router.push({ pathname: "/person/[id]", params: { id } });
}

export default function Family() {
  const { data, demo } = useLibrary();

  return (
    <Screen wide={data.people.length > 0}>
      <Badge>♧ RECONSTRUCCIÓN CON IA GENEALÓGICA</Badge>
      <Copy kind="title">Árbol Genealógico Vivo</Copy>
      <Copy style={{ color: colors.muted }}>
        {demo
          ? "Una familia ficticia de cuatro generaciones para explorar cómo puede crecer tu árbol."
          : "Construido a partir de vuestras grabaciones, documentos y correcciones familiares."}
      </Copy>
      {data.people.length > 0 && (
        <FamilyTreeMap
          people={data.people}
          relationships={data.relationships}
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


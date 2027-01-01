import { Pressable, View } from "react-native";
import { useState } from "react";
import { router } from "expo-router";
import { useLibrary } from "../state/LibraryProvider";
import { PersonPicker } from "./PersonalSettings";
import { Button, Card, Copy, Icon } from "./ui";

const prompts = {
  personal: "¿Qué ficha quieres editar?",
  matches: "Elige una ficha para revisar sus posibles coincidencias.",
};

export function FamilyEditPicker({
  section,
  close,
}: {
  section: keyof typeof prompts;
  close: () => void;
}) {
  const { data, index } = useLibrary();
  const people =
    section === "matches"
      ? data.people.filter((person) =>
          (person.matches?.map((m) => m.id) ?? person.candidateIds).some((id) =>
            index.people.has(id),
          ),
        )
      : data.people;
  return (
    <>
      {people.length ? (
        <>
          <Copy kind="label">{prompts[section]}</Copy>
          <PersonPicker
            people={people}
            select={({ id }) => {
              close();
              router.push({
                pathname: "/person/[id]",
                params: { id, section },
              });
            }}
          />
        </>
      ) : (
        <Copy>No hay posibles coincidencias para fusionar.</Copy>
      )}
    </>
  );
}

export function FamilyQuickActions() {
  const { recording } = useLibrary();
  const [help, setHelp] = useState(false);
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Button
          secondary
          style={{ flexGrow: 1, flexShrink: 1, paddingHorizontal: 6 }}
          icon="mic"
          label="Editar con voz"
          disabled={recording}
          onPress={() => {
            setHelp(false);
            router.push("/voice-tree");
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Qué puedo editar con voz"
          accessibilityState={{ expanded: help }}
          aria-expanded={help}
          onPress={() => {
            setHelp(!help);
          }}
          style={({ pressed }) => ({
            width: 48,
            height: 48,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon name={help ? "x" : "info"} size={23} />
        </Pressable>
      </View>
      {help && (
        <Card>
          <Copy kind="heading">¿Qué puedo editar con voz?</Copy>
          <Copy>
            Di los nombres y cómo se relacionan. Puedes añadir familiares o
            vincular fichas existentes.
          </Copy>
          <Copy kind="label">Padres, hijos y hermanos</Copy>
          <Copy>«Mi padre se llama Luis. La madre de Luis es Carmen».</Copy>
          <Copy kind="small">
            También puedes indicar adopciones y medios hermanos.
          </Copy>
          <Copy kind="label">Parejas y cambios de estado</Copy>
          <Copy>
            «Ana y Pedro se divorciaron. Ahora Ana es pareja de Rosa».
          </Copy>
          <Copy kind="small">
            Puedes rectificar mientras dictas. Revisarás los cambios antes de
            guardarlos. Para cambiar nombres o fusionar fichas, usa
            «Herramientas del árbol».
          </Copy>
          {recording && <Copy>Termina la grabación para editar con voz.</Copy>}
        </Card>
      )}
    </>
  );
}

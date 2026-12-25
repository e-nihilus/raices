import { useState } from "react";
import { View } from "react-native";
import { Field as TextInput , Button, Copy, styles } from "./ui";
import { normalizeName, type Person } from "@raices/shared";

export function Participants({
  people,
  selected,
  toggle,
}: {
  people: Person[];
  selected: string[];
  toggle: (id: string, selected: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const match = normalizeName(query);
  if (!people.length) return null;
  return (
    <View style={{ gap: 8, width: "100%" }}>
      <Button
        secondary
        icon="users" style={{minHeight:48,paddingVertical:10}}
        label={`Participantes (${selected.length}) · ${open ? "Cerrar" : "Elegir"}`}
        onPress={() => setOpen(!open)}
      />
      {open && (
        <>
          <Copy kind="small">
            Opcional. Puedes elegir varias personas. Las voces se identifican
            por separado en la transcripción.
          </Copy>
          {people
            .filter((p) => selected.includes(p.id))
            .map((p) => (
              <Button
                secondary
                key={p.id}
                label={`Quitar a ${p.name}`}
                onPress={() => toggle(p.id, false)}
              />
            ))}
          <TextInput
            value={query}
            onChangeText={setQuery}
            style={styles.input}
            placeholder="Nombre o apodo"
            accessibilityLabel="Buscar participantes"
          />
          {people
            .filter(
              (p) =>
                !selected.includes(p.id) &&
                [p.name, ...p.aliases].some((n) =>
                  normalizeName(n).includes(match),
                ),
            )
            .slice(0, 5)
            .map((p) => (
              <Button
                key={p.id}
                secondary
                label={`Añadir a ${p.name}`}
                onPress={() => {
                  toggle(p.id, true);
                  setQuery("");
                }}
              />
            ))}
        </>
      )}
    </View>
  );
}

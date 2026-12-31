import { useState } from "react";
import { View } from "react-native";
import { Field as TextInput, Button, Copy, styles } from "./ui";
import { normalizeName, type Person } from "@raices/shared";

export function Participants({
  people,
  selected,
  toggle,
  summary = false,
  disabled = false,
}: {
  summary?: boolean;
  disabled?: boolean;
  people: Person[];
  selected: string[];
  toggle: (id: string, selected: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const match = normalizeName(query);
  if (!people.length) return null;
  const ids = new Set(selected);
  const chosen =
    (open || summary) && ids.size ? people.filter((p) => ids.has(p.id)) : [];
  const names = chosen
    .slice(0, 3)
    .map((p) => p.name)
    .join(", ");
  const more = chosen.length > 3 ? " y " + (chosen.length - 3) + " más" : "";
  return (
    <View style={{ gap: 8, width: "100%" }}>
      <Button
        secondary
        icon="users"
        style={{ minHeight: 48, paddingVertical: 10 }}
        expanded={open}
        label={`Participantes (${selected.length}) · ${open ? "Cerrar" : "Elegir"}`}
        onPress={() => {
          setOpen(!open);
          setQuery("");
        }}
      />
      {summary && !open && (
        <Copy kind="small" accessibilityLiveRegion="polite">
          {names ? names + more : "Puedes añadir participantes cuando quieras."}
        </Copy>
      )}
      {open && (
        <>
          <Copy kind="small">
            Opcional. Puedes elegir varias personas. Las voces se identifican
            por separado en la transcripción.
          </Copy>
          {chosen.map((p) => (
            <Button
              secondary
              key={p.id}
              disabled={disabled}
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
                !ids.has(p.id) &&
                [p.name, ...p.aliases].some((n) =>
                  normalizeName(n).includes(match),
                ),
            )
            .slice(0, 5)
            .map((p) => (
              <Button
                key={p.id}
                secondary
                disabled={disabled}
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

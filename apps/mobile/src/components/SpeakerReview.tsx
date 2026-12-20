import { useState } from "react";
import { TextInput } from "react-native";
import { normalizeName, type Person } from "@raices/shared";
import { Card, Copy, Button, styles } from "./ui";

export function SpeakerReview({
  label,
  people,
  selected,
  preferred = [],
  assign,
}: {
  label: string;
  people: Person[];
  selected?: string;
  preferred?: string[];
  assign: (id?: string) => void;
}) {
  const [query, setQuery] = useState("");
  const name = people.find((p) => p.id === selected)?.name;
  const term = normalizeName(query);
  return (
    <Card>
      <Copy kind="label">
        {label} · {name || "Sin identificar"}
      </Copy>
      <TextInput
        style={styles.input}
        placeholder="Buscar participante"
        accessibilityLabel={`Identificar ${label}`}
        value={query}
        onChangeText={setQuery}
      />
      {(term || preferred.length > 0) &&
        people
          .filter((p) =>
            !term
              ? preferred.includes(p.id)
              : [p.name, ...p.aliases].some((n) =>
                  normalizeName(n).includes(term),
                ),
          )
          .slice(0, 5)
          .map((p) => (
            <Button
              secondary
              key={p.id}
              label={p.name}
              onPress={() => {
                assign(p.id);
                setQuery("");
              }}
            />
          ))}
      {name && (
        <Button secondary label="Quitar asignación" onPress={() => assign()} />
      )}
    </Card>
  );
}

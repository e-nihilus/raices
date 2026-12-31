import { Pressable, View } from "react-native";
import { useState } from "react";
import { normalizeName, type Person } from "@raices/shared";
import { Button, Field, Copy, colors, styles } from "./ui";
import { useDevice } from "../state/DevicePreferences";
export function Option({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { palette } = useDevice();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        paddingVertical: 12,
        paddingHorizontal: 10,
        minHeight: 48,
        maxWidth: "100%",
        borderRadius: 12,
        backgroundColor: selected ? colors.primary : palette.soft,
      }}
    >
      <Copy
        kind="small"
        style={{
          fontSize: 14,
          fontFamily: "JakartaSemi",
          color: selected ? "white" : colors.primary,
        }}
      >
        {label}
      </Copy>
    </Pressable>
  );
}
export function Choices<T extends string>({
  label,
  choices,
  value,
  change,
}: {
  label: string;
  choices: readonly (readonly [T, string])[];
  value: T;
  change: (value: T) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Copy kind="small">{label}</Copy>
      <View style={[styles.row, { gap: 8, flexWrap: "wrap" }]}>
        {choices.map(([key, text]) => (
          <Option
            key={key}
            label={text}
            selected={key === value}
            onPress={() => change(key)}
          />
        ))}
      </View>
    </View>
  );
}

export function GuestOptions({
  guests,
  value,
  change,
}: {
  guests: Person[];
  value: string;
  change: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(8);
  const term = normalizeName(query);
  const matches = term
    ? guests.filter((p) =>
        [p.name, ...p.aliases].some((name) =>
          normalizeName(name).includes(term),
        ),
      )
    : guests;
  const visible = matches.slice(0, limit);
  const selected = guests.find((p) => p.id === value);
  if (selected && !visible.includes(selected)) visible.unshift(selected);
  return (
    <View style={{ gap: 8 }}>
      {guests.length > 8 && (
        <Field
          accessibilityLabel="Buscar participante"
          placeholder="Buscar participante…"
          style={styles.input}
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            setLimit(8);
          }}
        />
      )}
      <Choices<string>
        label="Entrevistado · participantes de la grabación"
        choices={[
          ["", "Cualquiera"],
          ...visible.map((p) => [p.id, p.name] as const),
        ]}
        value={value}
        change={change}
      />
      {!matches.length && (
        <Copy kind="small">No encontramos participantes con ese nombre.</Copy>
      )}
      {matches.length > limit && (
        <Button
          secondary
          label="Más participantes"
          onPress={() => setLimit(limit + 8)}
        />
      )}
    </View>
  );
}

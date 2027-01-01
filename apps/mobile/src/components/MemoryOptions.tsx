import { selectionColors } from "./theme";
import { Pressable, View } from "react-native";
import { createContext, useContext, useState } from "react";
import { normalizeName, type Person } from "@raices/shared";
import { Button, Field, Copy, styles } from "./ui";
import { useDevice } from "../state/DevicePreferences";
export const CompactOptions = createContext(false);

export function Option({
  grid,
  label,
  selected,
  onPress,
}: {
  grid?: boolean;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const compact = useContext(CompactOptions);
  const { palette } = useDevice();
  const { color, backgroundColor } = selectionColors(palette, selected);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        justifyContent: "center",
        paddingVertical: compact ? 4 : 12,
        paddingHorizontal: grid ? 4 : 10,
        ...(grid && {
          flexGrow: 1,
          flexBasis: "29%" as const,
          alignItems: "center" as const,
        }),
        minHeight: compact ? 40 : 48,
        maxWidth: "100%",
        borderRadius: 12,
        backgroundColor,
      }}
    >
      <Copy
        kind="small"
        style={{
          textAlign: "center",
          fontSize: compact ? 13 : 14,
          fontFamily: "JakartaSemi",
          color,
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
  required = false,
  label = "Entrevistado · participantes de la grabación",
  value,
  change,
}: {
  guests: Person[];
  required?: boolean;
  label?: string;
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
        label={label}
        choices={[
          ...(required ? [] : [["", "Cualquiera"] as const]),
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

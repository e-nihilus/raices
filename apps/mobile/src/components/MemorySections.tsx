import { selectionColors } from "./theme";
import { Pressable, View } from "react-native";
import { useDevice } from "../state/DevicePreferences";
import { Copy, Icon } from "./ui";

const sections = [
  ["summary", "Resumen"],
  ["transcript", "Texto"],
  ["people", "Personas"],
  ["facts", "Datos"],
  ["tools", "Más"],
] as const;
export type MemorySection = (typeof sections)[number][0];

export function MemorySections({
  value,
  change,
}: {
  value: MemorySection;
  change: (tab: MemorySection) => void;
}) {
  const { palette } = useDevice();
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 3,
        backgroundColor: palette.soft,
        borderRadius: 14,
        padding: 3,
      }}
    >
      {sections.map(([key, label]) => {
        const selected = key === value;
        const { color, backgroundColor } = selectionColors(palette, selected);
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={
              key === "tools" ? "Más opciones del recuerdo" : label
            }
            accessibilityHint={
              key === "tools"
                ? "Correcciones, historial, permisos y gestión del recuerdo"
                : undefined
            }
            accessibilityState={{ selected }}
            onPress={() => change(key)}
            style={{
              minWidth: 44,
              minHeight: 48,
              paddingHorizontal: 4,
              flexGrow: 1,
              borderRadius: 11,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor,
            }}
          >
            {key === "tools" ? (
              <Icon name="more-horizontal" color={color} />
            ) : (
              <Copy
                kind="label"
                style={{ fontSize: 14, lineHeight: 20, color }}
              >
                {label}
              </Copy>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

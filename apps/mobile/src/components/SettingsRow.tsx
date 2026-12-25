import {useDevice} from "../state/DevicePreferences";
import type { ComponentProps } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { sections, preference, type Section } from "../lib/preferences";
import { Icon, Copy, styles } from "./ui";

export function SettingsRow({
  icon,
  section,
  detail,
  last = false,
}: {
  icon: ComponentProps<typeof Icon>["name"];
  section: Section;
  detail?: string;
  last?: boolean;
}) {
  const {palette}=useDevice();
  return (
    <Pressable
      onPress={() => router.push(preference(section))}
      accessibilityLabel={sections[section]}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        {
          gap: 12,
          minHeight: 64,
          borderBottomWidth: last ? 0 : 1,
          borderColor: palette.line,
          paddingVertical: 14,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: palette.mint,
        }}
      >
        <Icon name={icon} size={21} />
      </View>
      <View style={{ flex: 1 }}>
        <Copy kind="label">{sections[section]}</Copy>
        {!!detail && <Copy kind="small">{detail}</Copy>}
      </View>
      <Icon name="chevron-right" size={18} color={palette.primary} />
    </Pressable>
  );
}

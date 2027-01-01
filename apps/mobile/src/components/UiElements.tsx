import Feather from "@expo/vector-icons/Feather";
import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ColorValue,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from "react-native";
import { useDevice } from "../state/DevicePreferences";
import { colors, textFamily, toneColors, type Tone } from "./theme";
import { styles } from "./ui-styles";

function useInk() {
  const { palette } = useDevice();
  return (color: ColorValue | undefined) => {
    if (color === colors.primary) return palette.primary;
    if (color === colors.muted) return palette.muted;
    if (color === colors.ink) return palette.ink;

    for (const key of [
      "warning",
      "info",
      "recording",
      "error",
      "success",
      "pending",
      "conflict",
      "danger",
    ] as const)
      if (color === colors[key]) return palette[key];
    return color;
  };
}
export function Field({ style, ...props }: TextInputProps) {
  const { prefs, palette } = useDevice();
  const base = StyleSheet.flatten(style);
  const size = base?.fontSize ?? 16;
  return (
    <TextInput
      accessibilityLabel={props.accessibilityLabel ?? props.placeholder}
      {...props}
      placeholderTextColor={palette.muted}
      style={[
        style,
        {
          fontSize: size * prefs.scale,
          fontFamily: textFamily(base?.fontFamily, prefs.simpleFont),
          color: palette.ink,
          backgroundColor: palette.card,
          borderColor: prefs.contrast ? palette.ink : palette.control,
        },
      ]}
    />
  );
}
export function Copy({
  fixed = false,
  children,
  kind = "body",
  style,
  ...props
}: TextProps & {
  fixed?: boolean;
  kind?: "body" | "title" | "heading" | "small" | "label";
}) {
  const { prefs } = useDevice();
  const ink = useInk();
  const base: import("react-native").TextStyle = StyleSheet.flatten([
    styles[kind],
    style,
  ]);
  const factor = fixed ? 1 : prefs.scale;
  return (
    <Text
      accessibilityRole={
        kind === "heading" || kind === "title" ? "header" : undefined
      }
      {...props}
      style={[
        base,
        !fixed && {
          color: ink(base.color),
          fontSize: (base.fontSize ?? 16) * factor,
          lineHeight: (base.lineHeight ?? 25) * factor,
          flexShrink: base.flexShrink ?? 1,
        },
        prefs.simpleFont && { fontFamily: textFamily(base.fontFamily, true) },
      ]}
    >
      {children}
    </Text>
  );
}
export function Icon({
  name,
  size = 22,
  color = colors.primary,
}: {
  name: React.ComponentProps<typeof Feather>["name"];
  size?: number;
  color?: ColorValue;
}) {
  const ink = useInk();
  return (
    <Feather
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      name={name}
      size={size}
      color={ink(color)}
    />
  );
}
export function Button({
  label,
  onPress,
  icon,
  expanded,
  secondary = false,
  destructive = false,
  disabled = false,
  loading = false,
  style,
}: {
  label: string;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Feather>["name"];
  expanded?: boolean;
  secondary?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}) {
  const { palette, prefs } = useDevice();
  const foreground = secondary
    ? destructive
      ? palette.danger
      : palette.primary
    : palette.onAccent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{
        disabled: disabled || loading,
        busy: loading,
        expanded,
      }}
      aria-expanded={expanded}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        style,
        {
          backgroundColor: secondary
            ? pressed
              ? palette.mint
              : palette.card
            : destructive
              ? pressed
                ? palette.dangerPressed
                : palette.dangerFill
              : pressed
                ? palette.pressed
                : (style?.backgroundColor ?? palette.accent),
          ...(secondary && {
            borderWidth: 1,
            borderColor: destructive ? palette.danger : palette.control,
          }),
        },
        secondary &&
          prefs.contrast && { borderWidth: 1, borderColor: foreground },
        !secondary &&
          prefs.contrast && {
            borderWidth: 1,
            borderColor: destructive ? palette.danger : palette.primary,
          },
        { opacity: disabled || loading ? 0.66 : pressed ? 0.94 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        icon && <Icon name={icon} color={foreground} />
      )}
      <Copy
        kind="label"
        style={{
          color: foreground,
          fontSize: 17,
          lineHeight: 24,
          textAlign: "center",
          flexShrink: 1,
        }}
      >
        {label}
      </Copy>
    </Pressable>
  );
}
export function Card({
  children,
  style,
  tone,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  tone?: Tone;
}) {
  const { prefs, palette } = useDevice();
  const surface = tone
    ? toneColors(palette, tone).backgroundColor
    : (style?.backgroundColor ?? palette.card);
  return (
    <View
      style={[
        styles.card,
        style,
        {
          backgroundColor: surface,
          borderColor: prefs.contrast
            ? palette.ink
            : (style?.borderColor ?? palette.line),
        },
        prefs.contrast && { borderWidth: 1 },
      ]}
    >
      {children}
    </View>
  );
}
export function Badge({
  children,
  warm = false,
  tone,
}: {
  children: React.ReactNode;
  warm?: boolean;
  tone?: Tone;
}) {
  const { palette } = useDevice();
  const { color, backgroundColor } = tone
    ? toneColors(palette, tone)
    : warm
      ? toneColors(palette, "warning")
      : { color: palette.primary, backgroundColor: palette.mint };
  return (
    <View style={[styles.badge, { backgroundColor }]}>
      <Copy
        kind="small"
        style={{
          fontFamily: "JakartaSemi",
          fontSize: 14,
          lineHeight: 20,
          color,
        }}
      >
        {children}
      </Copy>
    </View>
  );
}
export function Empty({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  const { palette } = useDevice();
  return (
    <Card style={{ alignItems: "center", paddingVertical: 36, gap: 14 }}>
      <View style={[styles.logo, { backgroundColor: palette.mint }]}>
        <Icon name="book-open" />
      </View>
      <Copy kind="heading" style={{ textAlign: "center" }}>
        {title}
      </Copy>
      <Copy style={{ textAlign: "center", color: colors.muted }}>{text}</Copy>
      {action}
    </Card>
  );
}

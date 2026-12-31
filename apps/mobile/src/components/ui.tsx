import { useDevice } from "../state/DevicePreferences";
import React from "react";
import { formatTime } from "@raices/shared";
import {
  ActivityIndicator,
  FlatList,
  type FlatListProps,
  useWindowDimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type TextProps,
  type ViewStyle,
  type ColorValue,
} from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { router, useIsFocused } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLibrary } from "../state/LibraryProvider";
import { colors, space, radius } from "./theme";
import { OriginsMark } from "./OriginsMark";
export { colors };
function useInk() {
  const { palette } = useDevice();
  return (color: ColorValue | undefined) => {
    if (
      color === colors.primary ||
      color === colors.sage ||
      color === "#244938"
    )
      return palette.primary;
    if (color === colors.muted) return palette.muted;
    if (color === colors.ink) return palette.ink;
    if (color === colors.terra) return palette.terra;
    for (const key of [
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
  const size = StyleSheet.flatten(style)?.fontSize ?? 16;
  return (
    <TextInput
      accessibilityLabel={props.accessibilityLabel ?? props.placeholder}
      {...props}
      placeholderTextColor={palette.muted}
      style={[
        style,
        {
          fontSize: size * prefs.scale,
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
        prefs.simpleFont &&
          base.fontFamily?.startsWith("Newsreader") && {
            fontFamily: "JakartaSemi",
          },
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
    : colors.white;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading, expanded }}
      aria-expanded={expanded}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondary,
        style,
        {
          backgroundColor: secondary
            ? pressed
              ? palette.mint
              : palette.card
            : destructive
              ? colors.danger
              : pressed
                ? palette.pressed
                : (style?.backgroundColor ?? palette.accent),
          ...(secondary && {
            borderWidth: 1,
            borderColor: destructive ? palette.danger : palette.control,
          }),
        },
        secondary &&
          prefs.contrast && { borderWidth: 1, borderColor: palette.primary },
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
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const { dark, prefs, palette } = useDevice();
  const tint = style?.backgroundColor;
  const surface = dark
    ? tint === "#fff2e7" || tint === "#fff0e8" || tint === "#f5f1eb"
      ? palette.warm
      : tint && tint !== colors.white
        ? palette.soft
        : palette.card
    : (tint ?? palette.card);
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
  tone?: "recording" | "error" | "success" | "pending" | "conflict" | "warning";
}) {
  const { palette, dark } = useDevice();
  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: warm
            ? dark
              ? palette.warm
              : colors.peach
            : dark
              ? palette.mint
              : colors.mint,
        },
      ]}
    >
      <Copy
        kind="small"
        style={{
          fontFamily: "JakartaSemi",
          fontSize: 14,
          lineHeight: 20,
          color: tone ? palette[tone] : warm ? colors.terra : colors.primary,
        }}
      >
        {children}
      </Copy>
    </View>
  );
}
export function RecordingNoticeLine({ quality }: {
  quality: NonNullable<ReturnType<typeof useLibrary>["recordingQuality"]>;
}) {
  const { palette } = useDevice();
  const message = React.useSyncExternalStore(quality.subscribe, quality.snapshot, quality.snapshot);
  return message ? (
    <View style={[styles.row, {paddingHorizontal: 12, paddingVertical: 8, backgroundColor: palette.warm, borderRadius: 12}]}>
      <Icon name="info" size={18} color={palette.warning} />
      <Copy kind="small" accessibilityLiveRegion="polite" style={{flex: 1, color: palette.warning}}>
        {message}
      </Copy>
    </View>
  ) : null;
}

type RecordingBarProps = { beforeOpen?: (open: () => void) => void };

export function RecordingBar(props: RecordingBarProps) {
  const focused = useIsFocused();
  const { recording } = useLibrary();
  return focused && recording ? <RecordingControls {...props} /> : null;
}

function RecordingControls({ beforeOpen }: RecordingBarProps) {
  const lib = useLibrary();
  const { palette } = useDevice();
  const [confirm, setConfirm] = React.useState(false);
  const { subscribe, running, seconds } = lib.recordingClock;
  const isRecording = React.useSyncExternalStore(subscribe, running, running);
  const elapsed = React.useSyncExternalStore(subscribe, seconds, seconds);
  const state = lib.voice.state;
  const ready = !lib.busy && (state === "off" || state === "recording");
  const status =
    state === "starting"
      ? "Preparando…"
      : state === "discarding"
        ? "Cancelando…"
        : !ready
          ? "Guardando…"
          : isRecording
            ? "Grabando"
            : "En pausa";
  const time = formatTime(elapsed);
  const open = () => router.push("/recording");
  const perform = (action: () => void) =>
    beforeOpen ? beforeOpen(action) : action();
  const tint = isRecording ? palette.recording : palette.pending;
  return (
    <View
      style={{
        backgroundColor: palette.card,
        borderBottomWidth: 1,
        borderColor: palette.line,
      }}
    >
      <View
        style={[
          styles.row,
          {
            paddingHorizontal: 12,
            minHeight: 52,
            width: "100%",
            maxWidth: 720,
            alignSelf: "center",
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"Abrir grabación · " + status + " · " + time}
          onPress={() => {
            setConfirm(false);
            perform(open);
          }}
          style={[styles.row, { flex: 1, minHeight: 48 }]}
        >
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: tint,
            }}
          />
          <Copy
            kind="label"
            style={{
              flexShrink: 1,
              fontSize: 15,
              lineHeight: 20,
              color: tint,
              fontVariant: ["tabular-nums"],
            }}
          >
            {status} · {time}
          </Copy>
          <Icon name="chevron-up" size={18} />
        </Pressable>
        {ready && (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                isRecording ? "Pausar grabación" : "Continuar grabación"
              }
              style={[styles.iconButton, { backgroundColor: palette.mint }]}
              onPress={() => (isRecording ? lib.pause() : lib.resume())}
            >
              <Icon name={isRecording ? "pause" : "play"} size={20} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Terminar grabación"
              accessibilityState={{ expanded: confirm }}
              style={styles.iconButton}
              onPress={() => setConfirm(!confirm)}
            >
              <Icon name="square" color={palette.recording} size={21} />
            </Pressable>
          </>
        )}
      </View>
      {ready && !confirm && lib.recordingQuality && <RecordingNoticeLine quality={lib.recordingQuality} />}
      {ready && confirm && (
        <View style={{ padding: 12, gap: 8 }}>
          <Button
            label="Terminar y guardar recuerdo"
            icon="check-circle"
            onPress={() => {
              setConfirm(false);
              perform(() => void lib.run(lib.finish));
            }}
          />
          <Button
            secondary
            label="Volver sin terminar"
            onPress={() => setConfirm(false)}
          />
        </View>
      )}
    </View>
  );
}

function ListSeparator() {
  return <View style={{ height: space.section }} />;
}

export function Screen<T = never>({
  list,
  children,
  back = false,
  title,
  scroll = true,
  wide = false,
  hideSettings = false,
  recordingScreen = false,
}: {
  children: React.ReactNode;
  back?: boolean;
  title?: string;
  scroll?: boolean;
  list?: Pick<
    FlatListProps<T>,
    "data" | "keyExtractor" | "renderItem" | "ListFooterComponent"
  >;
  wide?: boolean;
  hideSettings?: boolean;
  recordingScreen?: boolean;
}) {
  const { palette } = useDevice();
  const insets = useSafeAreaInsets();
  const margin = useWindowDimensions().width < 375 ? space.lg : space.xl;
  const gutter = {
    paddingLeft: margin + insets.left,
    paddingRight: margin + insets.right,
  };
  const library = useLibrary();
  return (
    <View
      style={{ flex: 1, backgroundColor: palette.bg, paddingTop: insets.top }}
    >
      {library.recording && !recordingScreen && <RecordingBar />}
      <View
        style={[
          styles.header,
          gutter,
          {
            backgroundColor: palette.card,
            borderBottomWidth: 1,
            borderColor: palette.line,
          },
          wide && { maxWidth: 1280 },
        ]}
      >
        <View style={[styles.row, { flex: 1 }]}>
          {back ? (
            <Pressable
              accessibilityLabel="Volver"
              accessibilityRole="button"
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/")
              }
              style={styles.iconButton}
            >
              <Icon name="arrow-left" />
            </Pressable>
          ) : (
            !title && <OriginsMark color={palette.primary} />
          )}
          <Copy
            kind="heading"
            style={{
              flexShrink: 1,
              color: colors.primary,
              ...(!title && {
                fontSize: 30,
                lineHeight: 36,
                letterSpacing: -1,
                paddingTop: 6,
              }),
            }}
          >
            {title || "Origins"}
          </Copy>
        </View>
        {!hideSettings && (
          <Pressable
            accessibilityLabel="Ajustes"
            accessibilityRole="button"
            onPress={() => router.push("/settings")}
            style={styles.iconButton}
          >
            <Icon name="settings" />
          </Pressable>
        )}
      </View>
      {library.demo && (
        <Pressable
          disabled={library.recording}
          onPress={() => library.setDemo(false)}
          accessibilityRole="button"
          style={[styles.demo, { backgroundColor: palette.warm }]}
        >
          <Copy
            kind="small"
            style={{ textAlign: "center", color: colors.terra }}
          >
            {library.recording
              ? "Vista de ejemplo"
              : "Vista de ejemplo · Toca para volver a tus recuerdos"}
          </Copy>
        </Pressable>
      )}
      {list ? (
        <FlatList
          {...list}
          style={{ flex: 1 }}
          contentContainerStyle={[
            styles.content,
            gutter,
            wide && { maxWidth: 1280 },
            { gap: 0, paddingBottom: 32 + insets.bottom },
          ]}
          ListHeaderComponent={
            <View style={{ gap: space.section }}>{children}</View>
          }
          ListHeaderComponentStyle={{ marginBottom: space.section }}
          ItemSeparatorComponent={ListSeparator}
          ListFooterComponentStyle={{ marginTop: space.section }}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={5}
          removeClippedSubviews={false}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
        />
      ) : scroll ? (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            gutter,
            wide && { maxWidth: 1280 },
            { paddingBottom: 32 + insets.bottom },
          ]}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View
          style={[
            styles.content,
            gutter,
            wide && { maxWidth: 1280 },
            { flex: 1 },
          ]}
        >
          {children}
        </View>
      )}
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
export const styles = StyleSheet.create({
  body: {
    fontFamily: "Jakarta",
    fontSize: 17,
    lineHeight: 26,
    color: colors.ink,
  },
  title: {
    fontFamily: "Newsreader",
    fontSize: 31,
    lineHeight: 38,
    color: colors.ink,
  },
  heading: {
    fontFamily: "Newsreader",
    fontSize: 25,
    lineHeight: 31,
    color: colors.ink,
  },
  small: {
    fontFamily: "Jakarta",
    fontSize: 16,
    lineHeight: 24,
    color: colors.muted,
  },
  label: {
    fontFamily: "JakartaSemi",
    fontSize: 16,
    lineHeight: 24,
    color: colors.ink,
  },
  content: {
    padding: space.lg,
    gap: space.section,
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
  },
  header: {
    minHeight: 60,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: space.md,
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
  },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  logo: {
    width: 38,
    height: 38,
    borderRadius: 20,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  iconButton: {
    minWidth: space.target,
    minHeight: space.target,
    alignItems: "center",
    justifyContent: "center",
  },
  button: {
    minHeight: 56,
    maxWidth: "100%",
    borderRadius: radius.control,
    paddingHorizontal: space.md,
    paddingVertical: 14,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
  },
  secondary: { backgroundColor: colors.card },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.card,
    padding: space.lg,
    gap: 12,
    borderWidth: 1,
    borderColor: colors.line,
  },
  badge: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    flexShrink: 1,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: colors.mint,
  },
  input: {
    minHeight: 56,
    backgroundColor: colors.soft,
    borderRadius: radius.control,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: "Jakarta",
    fontSize: 16,
    color: colors.ink,
    borderWidth: 1,
    borderColor: colors.control,
  },
  demo: {
    backgroundColor: colors.warm,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  divider: { height: 1, backgroundColor: colors.line },
});

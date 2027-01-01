import { router } from "expo-router";
import React from "react";
import {
  FlatList,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type FlatListProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";
import { OriginsMark } from "./OriginsMark";
import { RecordingBar } from "./RecordingBar";
import { colors, space } from "./theme";
import { styles } from "./ui-styles";
import { Copy, Icon } from "./UiElements";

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
            style={{ textAlign: "center", color: colors.warning }}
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

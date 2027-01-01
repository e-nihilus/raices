import { formatTime } from "@raices/shared";
import { router, useIsFocused } from "expo-router";
import React from "react";
import { Pressable, View } from "react-native";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";
import { styles } from "./ui-styles";
import { Button, Copy, Icon } from "./UiElements";

export function RecordingNoticeLine({
  quality,
}: {
  quality: NonNullable<ReturnType<typeof useLibrary>["recordingQuality"]>;
}) {
  const { palette } = useDevice();
  const message = React.useSyncExternalStore(
    quality.subscribe,
    quality.snapshot,
    quality.snapshot,
  );
  return message ? (
    <View
      style={[
        styles.row,
        {
          paddingHorizontal: 12,
          paddingVertical: 8,
          backgroundColor: palette.warm,
          borderRadius: 12,
        },
      ]}
    >
      <Icon name="info" size={18} color={palette.warning} />
      <Copy
        kind="small"
        accessibilityLiveRegion="polite"
        style={{ flex: 1, color: palette.warning }}
      >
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
      {ready && !confirm && lib.recordingQuality && (
        <RecordingNoticeLine quality={lib.recordingQuality} />
      )}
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

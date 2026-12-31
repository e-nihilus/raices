import { useDeviceLocked } from "./DeviceLock";
import { useIsFocused } from "expo-router";
import { releaseAudio } from "../lib/audio-files";
import { useDevice } from "../state/DevicePreferences";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { formatTime, type Conversation } from "@raices/shared";
import { audioUrl } from "../lib/api";
import { Button, Copy, Icon, colors, styles } from "./ui";
import { useLibrary } from "../state/LibraryProvider";
export function AudioPlayer({
  conversation,
  position,
  seek,
}: {
  conversation: Conversation;
  position?: number;
  seek?: { time: number; nonce: number };
}) {
  const { palette } = useDevice();
  const [sourceState, setSource] = useState<{
    uri: string;
    key: string;
  } | null>(null);
  const [failedKey, setFailedKey] = useState<string>();
  const [attempt, retry] = useState(0);
  const visible = useIsFocused();
  const locked = useDeviceLocked();
  const sourceKey = JSON.stringify([
    attempt,
    conversation.id,
    conversation.audioUri,
    position,
  ]);
  const uri =
    visible && !locked && sourceState?.key === sourceKey
      ? sourceState.uri
      : null;
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const { run } = useLibrary();
  const { id, audioUri, demo } = conversation;
  const lastSeek = useRef<number | null>(null);
  useEffect(() => {
    if (!visible || locked) return;
    let active = true;
    let source: string | undefined;
    void audioUrl({ id, audioUri, demo }, position)
      .then((url) => {
        source = url;
        if (active) setSource({ uri: url, key: sourceKey });
        else releaseAudio(url);
      })
      .catch(() => {
        if (active && !demo) setFailedKey(sourceKey);
      });
    return () => {
      active = false;
      if (source) releaseAudio(source);
      setSource(null);
    };
  }, [id, audioUri, demo, position, visible, locked, sourceKey]);
  useEffect(() => {
    // Buffering and library refreshes must not replay an old seek request.
    if (!uri || !seek || lastSeek.current === seek.nonce) return;
    // Expo Web initially reports a loaded status even before the signed
    // audio URL has arrived. Wait for the actual media's loadeddata event.
    if (!status.isLoaded || (Platform.OS === "web" && !player.isLoaded)) return;
    lastSeek.current = seek.nonce;
    void run(async () => {
      await player.seekTo(seek.time);
      player.play();
    });
  }, [uri, seek, player, status, run]);
  if (failedKey === sourceKey && !uri)
    return (
      <View style={{ gap: 8 }}>
        <Copy kind="small">No se pudo abrir el audio.</Copy>
        <Button
          secondary
          label="Reintentar reproducción"
          onPress={() => retry((n) => n + 1)}
        />
      </View>
    );
  return (
    <View
      style={{
        backgroundColor: palette.mint,
        borderRadius: 18,
        padding: 16,
        gap: 12,
      }}
    >
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            status.playing ? "Pausar audio" : "Escuchar audio"
          }
          disabled={
            !uri ||
            !status.isLoaded ||
            (Platform.OS === "web" && !player.isLoaded)
          }
          onPress={() =>
            void run(async () => {
              if (status.playing) player.pause();
              else {
                if (status.didJustFinish) await player.seekTo(0);
                player.play();
              }
            })
          }
          style={{
            width: 60,
            height: 60,
            borderRadius: 30,
            backgroundColor: colors.primary,
            alignItems: "center",
            justifyContent: "center",
            opacity: uri ? 1 : 0.4,
          }}
        >
          <Icon name={status.playing ? "pause" : "play"} color="white" />
        </Pressable>
        <View style={{ flex: 1, gap: 4 }}>
          <Copy kind="label">
            {position
              ? "Respuesta " + position
              : conversation.originalCount
                ? "Entrevista completa"
                : "La voz original"}
          </Copy>
          <Copy kind="small">
            {uri
              ? `${formatTime(status.currentTime)} / ${formatTime(status.duration || conversation.duration)}`
              : conversation.demo
                ? "Ejemplo sin audio real"
                : "Cargando audio…"}
          </Copy>
        </View>
      </View>
      <View
        style={{
          height: 8,
          borderRadius: 4,
          backgroundColor: palette.card,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            height: 8,
            backgroundColor: palette.primary,
            width: `${Math.min(100, status.duration ? (status.currentTime / status.duration) * 100 : 0)}%`,
          }}
        />
      </View>
      <View
        style={[
          styles.row,
          { justifyContent: "space-between", flexWrap: "wrap" },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retroceder 15 segundos"
          onPress={() =>
            void run(() => player.seekTo(Math.max(0, status.currentTime - 15)))
          }
          disabled={!status.isLoaded}
          style={[
            styles.row,
            {
              minHeight: 48,
              paddingHorizontal: 10,
              backgroundColor: palette.card,
              borderRadius: 12,
            },
          ]}
        >
          <Icon name="rotate-ccw" size={18} />
          <Copy kind="label">15 s</Copy>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Avanzar 15 segundos"
          onPress={() =>
            void run(() =>
              player.seekTo(Math.min(status.duration, status.currentTime + 15)),
            )
          }
          disabled={!status.isLoaded}
          style={[
            styles.row,
            {
              minHeight: 48,
              paddingHorizontal: 10,
              backgroundColor: palette.card,
              borderRadius: 12,
            },
          ]}
        >
          <Copy kind="label">15 s</Copy>
          <Icon name="rotate-cw" size={18} />
        </Pressable>
      </View>
    </View>
  );
}

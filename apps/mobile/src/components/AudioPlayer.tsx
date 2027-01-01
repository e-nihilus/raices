import { useDeviceLocked } from "./DeviceLock";
import { useIsFocused } from "expo-router";
import { releaseAudio } from "../lib/audio-files";
import { useDevice } from "../state/DevicePreferences";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { formatTime, type Conversation } from "@raices/shared";
import { audioUrl } from "../lib/api";
import { Button, Copy, Icon, styles } from "./ui";
import { useLibrary } from "../state/LibraryProvider";
import { resumeTime, transcriptIndex } from "../lib/playback";
import {
  playbackRecord,
  usePlaybackProgress,
} from "../state/usePlaybackProgress";

// The complete interview and its individual answers share the audio output.
let playing: ReturnType<typeof useAudioPlayer> | undefined;
export function AudioPlayer({
  conversation,
  compact = false,
  onSegment,
  onDuration,
  position,
  seek,
}: {
  conversation: Conversation;
  compact?: boolean;
  onSegment?: (id?: string) => void;
  onDuration?: (seconds: number) => void;
  position?: number;
  seek?: { time: number; nonce: number };
}) {
  const { palette } = useDevice();
  const [sourceState, setSource] = useState<{
    uri: string;
    saved: string | null;
    key: string;
  } | null>(null);
  const [failedKey, setFailedKey] = useState<string>();
  const [attempt, retry] = useState(0);
  const visible = useIsFocused();
  const locked = useDeviceLocked();
  const { run, user } = useLibrary();
  const record = useMemo(
    () => playbackRecord(user ?? "local", conversation.id, position),
    [user, conversation.id, position],
  );
  const sourceKey = JSON.stringify([
    user,
    attempt,
    conversation.id,
    conversation.audioUri,
    position,
  ]);
  const uri =
    visible && !locked && sourceState?.key === sourceKey
      ? sourceState.uri
      : null;
  const player = useAudioPlayer(uri, { updateInterval: 200 });
  const status = useAudioPlayerStatus(player);
  const playAudio = useCallback(() => {
    if (playing && playing !== player) playing.pause();
    playing = player;
    player.play();
  }, [player]);
  useEffect(
    () => () => {
      if (playing === player) playing = undefined;
    },
    [player],
  );
  const loaded =
    !!uri && status.isLoaded && (Platform.OS !== "web" || player.isLoaded);
  useEffect(() => {
    if (loaded && Number.isFinite(status.duration) && status.duration > 0)
      onDuration?.(status.duration);
  }, [loaded, status.duration, onDuration]);
  const restored = useRef<typeof sourceState>(null);
  const [readySource, setReadySource] = useState<typeof sourceState>(null);
  const ready = loaded && readySource === sourceState;
  usePlaybackProgress(record, uri, status, ready, sourceState?.saved ?? null);
  const findSegment = useMemo(
    () => (onSegment ? transcriptIndex(conversation.segments) : undefined),
    [onSegment, conversation.segments],
  );
  const active =
    ready && (status.playing || status.currentTime > 0) && !status.didJustFinish
      ? findSegment?.(status.currentTime)
      : undefined;
  useEffect(() => {
    onSegment?.(active);
  }, [onSegment, active]);
  const { id, audioUri, demo } = conversation;
  const lastSeek = useRef<number | null>(null);
  useEffect(() => {
    if (!visible || locked) return;
    let active = true;
    let source: string | undefined;
    void Promise.all([
      audioUrl({ id, audioUri, demo }, position),
      record.read(),
    ])
      .then(([url, saved]) => {
        source = url;
        if (active) setSource({ uri: url, saved, key: sourceKey });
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
  }, [id, audioUri, demo, position, visible, locked, sourceKey, record]);
  useEffect(() => {
    if (!loaded || !sourceState) return;
    const explicit = seek && lastSeek.current !== seek.nonce;
    if (!explicit && restored.current === sourceState) return;
    const time = explicit
      ? seek.time
      : resumeTime(sourceState.saved, status.duration || conversation.duration);
    restored.current = sourceState;
    if (explicit) lastSeek.current = seek.nonce;
    if (!explicit && !time) {
      setReadySource(sourceState);
      return;
    }
    void run(async () => {
      try {
        await player.seekTo(time);
        if (
          explicit &&
          restored.current === sourceState &&
          lastSeek.current === seek.nonce
        )
          playAudio();
      } finally {
        if (restored.current === sourceState) setReadySource(sourceState);
      }
    });
  }, [
    loaded,
    sourceState,
    seek,
    player,
    status.duration,
    conversation.duration,
    run,
    playAudio,
  ]);
  useEffect(
    () => () => {
      restored.current = null;
    },
    [sourceState],
  );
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
  const play = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={status.playing ? "Pausar audio" : "Escuchar audio"}
      aria-disabled={!ready}
      disabled={!ready}
      onPress={() =>
        void run(async () => {
          if (status.playing) player.pause();
          else {
            if (status.didJustFinish) await player.seekTo(0);
            playAudio();
          }
        })
      }
      style={{
        width: compact ? 48 : 60,
        height: compact ? 48 : 60,
        borderRadius: 30,
        backgroundColor: palette.accent,
        alignItems: "center",
        justifyContent: "center",
        opacity: uri ? 1 : 0.4,
      }}
    >
      <Icon name={status.playing ? "pause" : "play"} color={palette.onAccent} />
    </Pressable>
  );
  const progress = (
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
  );
  const time = ready
    ? `${formatTime(status.currentTime)} / ${formatTime(status.duration || conversation.duration)}`
    : conversation.demo
      ? "Ejemplo sin audio real"
      : "Cargando audio…";
  function skip(forward: boolean) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          forward ? "Avanzar 15 segundos" : "Retroceder 15 segundos"
        }
        aria-disabled={!ready}
        disabled={!ready}
        onPress={() =>
          void run(() =>
            player.seekTo(
              forward
                ? Math.min(
                    status.duration || conversation.duration,
                    status.currentTime + 15,
                  )
                : Math.max(0, status.currentTime - 15),
            ),
          )
        }
        style={[
          styles.row,
          {
            justifyContent: "center",
            minWidth: 48,
            minHeight: 48,
            paddingHorizontal: compact ? 0 : 10,
            backgroundColor: palette.card,
            borderRadius: 12,
          },
        ]}
      >
        {compact ? (
          <Copy kind="label">{forward ? "+15" : "−15"}</Copy>
        ) : (
          <>
            {!forward && <Icon name="rotate-ccw" size={18} />}
            <Copy kind="label">15 s</Copy>
            {forward && <Icon name="rotate-cw" size={18} />}
          </>
        )}
      </Pressable>
    );
  }
  if (compact)
    return (
      <View
        style={[
          styles.row,
          {
            backgroundColor: palette.mint,
            borderRadius: 16,
            padding: 8,
            gap: 6,
          },
        ]}
      >
        {play}
        <View style={{ flex: 1, gap: 6, marginHorizontal: 3 }}>
          <Copy
            kind="label"
            style={{
              fontSize: 14,
              lineHeight: 20,
              fontVariant: ["tabular-nums"],
            }}
          >
            {time}
          </Copy>
          {progress}
        </View>
        {skip(false)}
        {skip(true)}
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
        {play}
        <View style={{ flex: 1, gap: 4 }}>
          <Copy kind="label">
            {position
              ? "Respuesta " + position
              : conversation.originalCount
                ? "Entrevista completa"
                : "La voz original"}
          </Copy>
          <Copy kind="small">{time}</Copy>
        </View>
      </View>
      {progress}
      <View
        style={[
          styles.row,
          { justifyContent: "space-between", flexWrap: "wrap" },
        ]}
      >
        {skip(false)}
        {skip(true)}
      </View>
    </View>
  );
}

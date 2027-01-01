import { useEffect, useMemo } from "react";
import { AppState, Platform } from "react-native";
import type { AudioStatus } from "expo-audio";
import { cleanup } from "../lib/cleanup-device";
import { readPrivate } from "../lib/private-store";
import { playbackKey } from "../lib/playback";

const pending = new Map<string, Promise<void>>();

export function playbackRecord(user: string, id: string, turn?: number) {
  const key = playbackKey(user, id, turn);
  return {
    async read() {
      await pending.get(key);
      return readPrivate(key).catch(() => null);
    },
    save(time: number) {
      // A full or unavailable store must never interrupt listening.
      const task = cleanup
        .write(user, key, String(time))
        .catch(() => {})
        .finally(() => {
          if (pending.get(key) === task) pending.delete(key);
        });
      pending.set(key, task);
    },
  };
}

export function usePlaybackProgress(
  record: ReturnType<typeof playbackRecord>,
  uri: string | null,
  status: AudioStatus,
  ready: boolean,
  saved: string | null,
) {
  const progress = useMemo(() => {
    if (!uri) return;
    let last = Number(saved) || 0,
      current = last;
    function flush() {
      if (last === current) return;
      record.save(current);
      last = current;
    }
    return {
      flush,
      update(time: number, playing: boolean, finished: boolean) {
        if (!Number.isFinite(time) || time < 0) return;
        current = finished ? 0 : time;
        if (finished) {
          last = -1;
          flush();
        } else if (!playing || Math.abs(current - last) >= 5) flush();
      },
    };
  }, [record, uri, saved]);
  useEffect(() => {
    if (!progress) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") progress.flush();
    });
    if (Platform.OS === "web")
      window.addEventListener("pagehide", progress.flush);
    return () => {
      sub.remove();
      if (Platform.OS === "web")
        window.removeEventListener("pagehide", progress.flush);
      progress.flush();
    };
  }, [progress]);
  useEffect(() => {
    if (ready)
      progress?.update(
        status.currentTime,
        status.playing,
        status.didJustFinish,
      );
  }, [
    progress,
    ready,
    status.currentTime,
    status.playing,
    status.didJustFinish,
  ]);
}

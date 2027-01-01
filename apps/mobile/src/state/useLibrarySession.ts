import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { apiUrl, request, type Account } from "../lib/api";
import { libraryKey, draftKey } from "../lib/local-cleanup";
import { watchDeletion } from "../lib/cleanup-device";
import type { LibraryStore } from "../lib/library-store";
import type { CachedLibrary } from "../lib/library-sync";
import type { useAudioSave } from "./useAudioSave";
import { verifyAudio } from "../lib/verify-audio";
import { readTake } from "../lib/audio-recovery";
import { migratePrivate, readPrivate } from "../lib/private-store";
const empty: CachedLibrary = { conversations: [], people: [], documents: [] };

type SessionOptions = {
  account: Account | null;
  store: LibraryStore;
  recording: boolean;
  restore: ReturnType<typeof useAudioSave>["restore"];
  setParticipantIds: (ids: string[]) => void;
  setError: (error: string) => void;
  setLastSync: (time?: string) => void;
  setDemo: (value: boolean) => void;
  identity: string | null | undefined;
  setIdentity: (id: string | null) => void;
};
export function useLibrarySession({
  account,
  store,
  recording,
  restore,
  setParticipantIds,
  setError,
  setLastSync,
  setDemo,
  identity: user,
  setIdentity,
}: SessionOptions) {
  const { scope, open, close, replace } = store;
  const [loadError, setLoadError] = useState(false);
  const [attempt, retryLoad] = useState(0);
  // A revoked device may have an idle, cached tree with no sync jobs.
  useEffect(() => {
    if (!apiUrl || !user || recording) return;
    let pending = false;
    const validate = async () => {
      if (pending) return;
      pending = true;
      try {
        await request("/auth/me", {}, 10000);
      } catch {
        // Only a definitive 401 clears the session. Offline work stays local.
      } finally {
        pending = false;
      }
    };
    const foreground = AppState.addEventListener("change", (state) => {
      if (state === "active") void validate();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void validate();
    }, 60000);
    return () => {
      foreground.remove();
      clearInterval(timer);
    };
  }, [user, recording]);
  useEffect(() => {
    const identity = account?.id ?? null;
    const owner = identity ?? "local";
    const key = libraryKey(owner);
    const generation = open(identity);
    async function load() {
      // The signed-out shell must not migrate or decrypt a local library.
      let saved = null;
      let pending;
      let draft = false;
      if (identity || !apiUrl) {
        await migratePrivate(owner, verifyAudio);
        saved = await readPrivate(key);
        pending = await readTake(owner);
        if (identity) draft = !!(await readPrivate(draftKey(owner)));
      }
      if (generation !== scope.current) return;
      setParticipantIds([]);
      const library: CachedLibrary = saved ? JSON.parse(saved) : empty;
      if (pending) restore(pending, library);
      if (draft)
        setError(
          "Hay una entrevista pendiente en esta cuenta. Abre Entrevistar y elige «Recuperar entrevista por turnos».",
        );
      setLastSync(library.syncedAt);
      replace(library);
      if (identity) setDemo(false);
      setIdentity(identity);
      if (identity) void watchDeletion(identity).catch(() => {});
    }
    void load().catch(() => {
      if (generation === scope.current) setLoadError(true);
    });
    return () => close(generation);
  }, [
    account,
    attempt,
    restore,
    scope,
    open,
    close,
    replace,
    setParticipantIds,
    setError,
    setLastSync,
    setDemo,
    setIdentity,
  ]);

  return {
    loadError,
    retryLoad: () => {
      setLoadError(false);
      retryLoad((n) => n + 1);
    },
  };
}

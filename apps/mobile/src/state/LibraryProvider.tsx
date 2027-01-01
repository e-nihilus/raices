import React, { createContext, useCallback, useContext, useState } from "react";
import type { Library } from "@raices/shared";
import { apiUrl, type Account } from "../lib/api";
import { cleanup } from "../lib/cleanup-device";
import { createLibraryStore } from "../lib/library-store";
import { useLibrarySync } from "./useLibrarySync";
import { useLibrarySession } from "./useLibrarySession";
import { useLibraryActions } from "./useLibraryActions";
import { useLibraryRecording } from "./useLibraryRecording";
import { libraryExports } from "./libraryExports";
import { useReviewDeferrals } from "./useReviewDeferrals";
import { usePreferences } from "./usePreferences";
import { demoLibrary } from "../lib/demo";
const empty: Library = { conversations: [], people: [], documents: [] };
function useLibraryState(account: Account | null, initialError: string) {
  const [data, setData] = useState<Library>(empty),
    [identity, setIdentity] = useState<string | null>(),
    loaded = identity !== undefined,
    user = identity ?? null,
    [demo, setDemo] = useState(
      process.env.EXPO_PUBLIC_DEMO_MODE === "true" ||
        !process.env.EXPO_PUBLIC_API_URL,
    ),
    [error, setError] = useState(initialError),
    username = account?.username ?? null;

  const [store] = useState(() =>
    createLibraryStore(
      empty,
      (owner, key, json) => cleanup.write(owner, key, json),
      setData,
    ),
  );
  const accountPreferences = usePreferences(user);
  const deferrals = useReviewDeferrals(
    loaded && !demo ? (user ?? (apiUrl ? null : "local")) : null,
  );
  const run = useCallback(async (work: () => Promise<void>) => {
    setError("");
    try {
      await work();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo completar la acción",
      );
    }
  }, []);

  const sync = useLibrarySync(store, data, loaded, user);
  const { actions, send, uploading } = useLibraryActions(store, sync, user);
  const recorder = useLibraryRecording({
    store,
    data,
    user,
    demo,
    loaded,
    autoSend: accountPreferences.preferences.autoSend,
    setDemo,
    setError,
    run,
    send,
  });
  const session = useLibrarySession({
    account,
    store,
    recording: recorder.recording,
    restore: recorder.audioSave.restore,
    setParticipantIds: recorder.setParticipantIds,
    setError,
    setLastSync: sync.setLastSync,
    setDemo,
    identity,
    setIdentity,
  });
  const {
    syncState,
    syncError,
    setSyncError,
    lastSync,
    aiConfigured,
    refresh,
    refreshAfterSave,
  } = sync;
  return {
    ...accountPreferences,
    deferrals,
    data: demo ? demoLibrary : data,
    index: store.indexesFor(user, demo ? demoLibrary : data),
    actualData: data,
    demo,
    setDemo,
    loaded,
    error,
    setError,
    user,
    username,
    aiConfigured,
    run,
    refreshForReview: sync.refreshForReview,
    refresh,
    refreshAfterSave,

    syncState,
    syncError,
    setSyncError,
    lastSync,
    ...actions,
    ...recorder,
    ...session,
    ...libraryExports(store, uploading, user, demo, recorder.recording),
  };
}
type Context = ReturnType<typeof useLibraryState>;
const LibraryContext = createContext<Context | null>(null);
export function LibraryProvider({
  account,
  initialError,
  children,
}: {
  account: Account | null;
  initialError: string;
  children: React.ReactNode;
}) {
  const value = useLibraryState(account, initialError);
  return (
    <LibraryContext.Provider value={value}>
      {value.voice.bridge}
      {children}
    </LibraryContext.Provider>
  );
}
export function useLibrary() {
  const value = useContext(LibraryContext);
  if (!value) throw new Error("Biblioteca no disponible");
  return value;
}

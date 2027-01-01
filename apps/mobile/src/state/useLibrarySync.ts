import { useCallback, useEffect, useMemo, useState } from "react";
import type { Library, SyncReply } from "@raices/shared";
import { ApiError, apiUrl, request } from "../lib/api";
import { cleanup } from "../lib/cleanup-device";
import { applySync, offlineRequest, retiredCopies } from "../lib/library-sync";
import { withProcessingChanges } from "../lib/library-changes";
import type { LibraryStore } from "../lib/library-store";
import { checkProcessing, hasActiveJobs } from "../lib/processing-status";
import { syncMessage } from "../lib/sync-error";
import { syncConfirmedSave, type ConfirmedSave } from "../lib/confirmed-save";

export function useLibrarySync(
  store: LibraryStore,
  data: Library,
  loaded: boolean,
  user: string | null,
) {
  const {
    scope,
    loadedIdentity,
    current,
    commit,
    indexesFor,
    refreshSequence,
    invalidateRefresh,
    settled,
    transient,
  } = store;
  const [syncState, setSyncState] = useState<"pending" | "ready" | "failed">(
      "pending",
    ),
    [lastSync, setLastSync] = useState<string>(),
    [syncError, setSyncError] = useState(""),
    [aiConfigured, setAiConfigured] = useState<boolean>();
  const refreshLibrary = useCallback(
    async (afterSave = false) => {
      if (!apiUrl) return;
      const generation = scope.current;
      const sequence = invalidateRefresh();
      const owner = loadedIdentity.current;
      const stale = () =>
        generation !== scope.current || sequence !== refreshSequence.current;
      let phase = "request";
      try {
        await settled();
        if (stale()) return;
        let reply: SyncReply;
        try {
          reply = await request<SyncReply>("/library/sync", {
            method: "POST",
            body: JSON.stringify(offlineRequest(current.current)),
          });
        } catch (error) {
          if (stale()) return;
          // A server deployed before incremental sync still serves GET /library.
          if (
            !(error instanceof ApiError) ||
            ![404, 405].includes(error.status)
          )
            throw error;
          reply = {
            type: "full",
            revision: "",
            data: await request<Library>("/library"),
          };
        }
        if (stale()) return;
        const syncedAt = new Date().toISOString();
        let retired: string[] = [];
        await commit((previous) => {
          if (stale()) return previous;
          phase = "invalid";
          const value = applySync(
            previous,
            reply,
            syncedAt,
            indexesFor(owner ?? null, previous),
          );
          phase = "storage";
          if (value !== previous) retired = retiredCopies(previous, value);
          return value;
        });
        // Only after the new index is durable. retire also checks drafts, pending
        // takes and other accounts for references to the same physical file.
        if (owner) for (const uri of retired) await cleanup.retire(owner, uri);
        if (stale()) return;
        setLastSync(syncedAt);
        setSyncState("ready");
        setSyncError("");
        return current.current;
      } catch (cause) {
        if (stale()) return;
        const message =
          cause instanceof ApiError
            ? syncMessage(cause.status, cause.code)
            : syncMessage(
                undefined,
                phase !== "request"
                  ? phase
                  : cause instanceof SyntaxError
                    ? "invalid"
                    : cause instanceof Error
                      ? cause.name
                      : undefined,
              );
        setSyncState("failed");
        if (!afterSave)
          setSyncError(
            message +
              (current.current.people.length ||
              current.current.conversations.length ||
              current.current.documents?.length
                ? " Se muestra la última copia guardada."
                : ""),
          );
        throw new Error(message);
      }
    },
    [
      commit,
      indexesFor,
      scope,
      loadedIdentity,
      current,
      refreshSequence,
      invalidateRefresh,
      settled,
    ],
  );
  const refresh = useCallback(async () => {
    await refreshLibrary();
  }, [refreshLibrary]);
  const refreshAfterSave = useCallback(
    (save: ConfirmedSave) =>
      syncConfirmedSave(save, () => refreshLibrary(true)),
    [refreshLibrary],
  );
  useEffect(() => {
    if (!loaded || !apiUrl || !user) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.resolve()
      .then(() => {
        if (!signal.aborted && loadedIdentity.current === user)
          return refresh();
      })
      .catch(() => {}); // refresh reports failures and preserves the local copy.
    void fetch(`${apiUrl}/health`, { signal })
      .then((r) => r.json())
      .then((r) => {
        if (!signal.aborted) setAiConfigured(r.aiConfigured);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [loaded, user, refresh, loadedIdentity]);
  const activeJobs = useMemo(() => hasActiveJobs(data), [data]);
  useEffect(() => {
    if (!activeJobs || !loaded || !apiUrl || !user) return;
    let running = false;
    let failedAt: number | undefined;
    const controller = new AbortController();
    const poll = async () => {
      if (running || loadedIdentity.current !== user) return;
      running = true;
      const snapshot = current.current;
      const sequence = refreshSequence.current;
      const stale = () =>
        controller.signal.aborted ||
        loadedIdentity.current !== user ||
        sequence !== refreshSequence.current ||
        snapshot !== current.current;
      try {
        const result = await checkProcessing(
          snapshot,
          (batch) =>
            request(
              "/library/status",
              {
                method: "POST",
                body: JSON.stringify(batch),
                signal: controller.signal,
              },
              10000,
            ),
          stale,
        );
        if (stale()) return;
        if (result === "refresh") {
          await refresh();
          return;
        }
        if (failedAt === sequence) {
          failedAt = undefined;
          setSyncState("ready");
          setSyncError("");
        }
        if (result === "unchanged") return;
        // Transient stages are visible immediately, but never rewrite the vault.
        // Serialize them with local saves and drop any superseded snapshot.

        await transient((previous) =>
          stale() ? previous : withProcessingChanges(snapshot, result),
        );
      } catch (error) {
        if (stale()) return;
        if (error instanceof ApiError && [404, 405].includes(error.status)) {
          // Compatibility with servers deployed before the status endpoint.
          await refresh().catch(() => {});
          return;
        }
        failedAt = sequence;
        setSyncState("failed");
        setSyncError(
          error instanceof ApiError
            ? syncMessage(error.status, error.code)
            : syncMessage(
                undefined,
                error instanceof Error ? error.name : undefined,
              ),
        );
      } finally {
        running = false;
      }
    };
    const timer = setInterval(() => void poll(), 5000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [
    activeJobs,
    loaded,
    user,
    refresh,
    loadedIdentity,
    current,
    refreshSequence,
    transient,
  ]);

  return {
    syncState,
    setSyncState,
    syncError,
    setSyncError,
    lastSync,
    setLastSync,
    aiConfigured,
    refresh,
    refreshForReview: () => refreshLibrary(),
    refreshAfterSave,
  };
}

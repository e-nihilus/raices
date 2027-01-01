import { canRetryJob, type Job } from "../lib/activity";
import { chapterTitlesKey } from "../lib/local-cleanup";
import { removePrivate } from "../lib/private-store";
import { removePlan } from "../lib/interview-storage";
import { useCallback, useRef, useState } from "react";
import {
  preferencesSchema,
  type Conversation,
  type CoupleType,
  type Relationship,
} from "@raices/shared";
import { request, uploadConversation } from "../lib/api";
import { cleanup } from "../lib/cleanup-device";
import { markChanged } from "../lib/library-sync";
import {
  withParticipant,
  withCouple,
  withUpload,
} from "../lib/library-changes";
import type { LibraryStore } from "../lib/library-store";
import type { useLibrarySync } from "./useLibrarySync";

export function useLibraryActions(
  store: LibraryStore,
  sync: ReturnType<typeof useLibrarySync>,
  user: string | null,
) {
  const {
    scope,
    loadedIdentity,
    invalidateRefresh,
    current,
    commit,
    indexesFor,
    settled,
  } = store;
  const { refresh, setSyncError, setSyncState } = sync;
  const [uploadingIds, setUploadingIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const uploading = useRef(new Set<string>());
  const send = useCallback(
    async (c: Conversation, automatic = false) => {
      if (uploading.current.has(c.id)) return;
      uploading.current.add(c.id);
      setUploadingIds(new Set(uploading.current));
      const generation = scope.current;
      try {
        // Confirm the current account setting before transmitting any audio.
        if (automatic) {
          const prefs = preferencesSchema.parse(
            await request("/preferences", {}, 8000),
          );
          if (
            generation !== scope.current ||
            prefs.aiConsent !== "v1" ||
            !prefs.autoSend
          )
            return;
        }
        // Include participant edits queued just before the upload lock.
        await settled();
        if (generation !== scope.current) return;
        const pending = indexesFor(
          loadedIdentity.current ?? null,
          current.current,
        ).conversations.get(c.id);
        if (pending?.status !== "local") return;
        const result = await uploadConversation(pending);
        if (generation !== scope.current) return;
        const latest = indexesFor(
          loadedIdentity.current ?? null,
          current.current,
        ).conversations.get(c.id);
        if (latest && latest.title !== c.title)
          await request(`/conversations/${c.id}`, {
            method: "PATCH",
            body: JSON.stringify({ title: latest.title }),
          });
        if (generation !== scope.current) return;
        // A snapshot taken before the upload may omit the newly queued recording.
        invalidateRefresh();

        await commit((previous) => withUpload(previous, c.id, result.status));
        await refresh();
      } finally {
        uploading.current.delete(c.id);
        setUploadingIds(new Set(uploading.current));
      }
    },
    [
      commit,
      refresh,
      indexesFor,
      scope,
      loadedIdentity,
      current,
      invalidateRefresh,
      settled,
    ],
  );
  const changeParticipant = async (
    id: string,
    personId: string,
    selected: boolean,
  ) => {
    if (uploading.current.has(id))
      throw Error("Espera a que termine la subida.");
    const generation = scope.current;
    const c = indexesFor(
      loadedIdentity.current ?? null,
      current.current,
    ).conversations.get(id);
    if (!c || c.demo) throw Error("Recuerdo no disponible.");
    if (c.status !== "local") {
      await request(`/conversations/${id}/review`, {
        method: "PUT",
        body: JSON.stringify({ kind: "participant", personId, selected }),
      });
      if (generation === scope.current) await refresh();
      return;
    }
    await commit((previous) => {
      const index = indexesFor(loadedIdentity.current ?? null, previous);
      return withParticipant(previous, index, id, personId, selected);
    });
  };
  const rename = async (id: string, title: string) => {
    const c = indexesFor(
      loadedIdentity.current ?? null,
      current.current,
    ).conversations.get(id);
    if (!c) return;
    const generation = scope.current;
    const name = title.trim();
    if (!name) return;
    if (c.status !== "local")
      await request(`/conversations/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ title: name }),
      });
    if (generation !== scope.current) return;
    if (c.status !== "local") invalidateRefresh();
    await commit((previous) => ({
      ...(c.status === "local" ? previous : markChanged(previous, [id])),
      conversations: previous.conversations.map((c) =>
        c.id === id ? { ...c, title: name } : c,
      ),
    }));
  };
  const remove = async (id: string) => {
    if (uploading.current.has(id))
      throw new Error(
        "Espera a que termine la subida antes de eliminar el recuerdo",
      );
    const c = indexesFor(
      loadedIdentity.current ?? null,
      current.current,
    ).conversations.get(id);
    if (!c) return;
    const generation = scope.current;
    const owner = loadedIdentity.current;
    if (c.status !== "local")
      await request(`/conversations/${id}`, { method: "DELETE" });
    if (generation !== scope.current) return;
    if (c.status !== "local") invalidateRefresh();
    await commit((previous) => ({
      ...(c.status === "local" ? previous : markChanged(previous, [id])),
      conversations: previous.conversations.filter((c) => c.id !== id),
    }));
    await Promise.all([
      owner && removePlan(owner, id),
      removePrivate(chapterTitlesKey(owner ?? "local", id)),
      c.audioUri && cleanup.retire(owner ?? "local", c.audioUri),
    ]);
  };
  const retrying = useRef(new Set<string>());
  const retry = async (c: Job) => {
    if (c.status === "local") {
      if (!user || loadedIdentity.current !== user)
        throw Error(
          "La sesión ha cambiado. Revisa las grabaciones pendientes.",
        );
      const latest = indexesFor(
        loadedIdentity.current ?? null,
        current.current,
      ).conversations.get(c.id);
      if (latest?.status !== "local" || uploading.current.has(c.id))
        throw Error("La lista ha cambiado. Revisa las grabaciones pendientes.");
      await send(latest);
    } else {
      const kind = "segments" in c ? "conversations" : "documents";
      const path = `/${kind}/${c.id}/retry`;
      if (!canRetryJob(c) || retrying.current.has(path)) return;
      const generation = scope.current;
      retrying.current.add(path);
      try {
        const data = await sync.refreshForReview();
        if (generation !== scope.current) return;
        if (!data) throw Error("Actualiza la actividad antes de reintentar.");
        const latest = indexesFor(user, data)[kind].get(c.id);
        if (!latest || !canRetryJob(latest)) return;
        await request(path, { method: "POST" });
        if (generation === scope.current) await refresh();
      } finally {
        retrying.current.delete(path);
      }
    }
  };
  const merge = async (id: string, targetId: string) => {
    await request(`/people/${id}/merge`, {
      method: "POST",
      body: JSON.stringify({ targetId }),
    });
    await refresh();
  };
  const saveCouple = async (fromId: string, toId: string, type: CoupleType) => {
    const generation = scope.current;
    const { relationship } = await request<{ relationship?: Relationship }>(
      "/family/relationships/status",
      { method: "PUT", body: JSON.stringify({ fromId, toId, type }) },
    );
    if (generation !== scope.current) return;
    // Older servers only acknowledge the write. Never invent a local relationship ID.
    if (!relationship) return refresh();
    invalidateRefresh();
    try {
      await commit((previous) => withCouple(previous, relationship));
    } catch {
      if (generation !== scope.current) return;
      setSyncState("failed");
      setSyncError(
        "Relación guardada en el servidor. No se pudo actualizar la copia local. Reintenta la sincronización en Familia.",
      );
      return;
    }
    // Refresh derived data without keeping the editor locked.
    if (generation === scope.current) void refresh().catch(() => {});
  };
  const distinct = async (id: string) => {
    await request(`/people/${id}/distinct`, { method: "POST" });
    await refresh();
  };

  return {
    send,
    uploading,
    actions: {
      changeParticipant,
      rename,
      remove,
      retry,
      merge,
      distinct,
      saveCouple,
      networkBusy: uploadingIds.size > 0,
      uploadingIds,
    },
  };
}

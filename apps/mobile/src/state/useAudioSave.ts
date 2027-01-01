import type { InterviewPlan } from "../lib/interview-plan";
import { storePlan } from "../lib/interview-storage";
import { useCallback, useRef, useState } from "react";
import {
  checkMetadata,
  rememberTake,
  type AudioItem,
  type PendingTake,
} from "../lib/audio-recovery";
import { verifyAudio } from "../lib/verify-audio";
import { cleanup } from "../lib/cleanup-device";
import { readPrivate } from "../lib/private-store";
import { libraryKey } from "../lib/local-cleanup";
import { randomUUID } from "expo-crypto";
import { router } from "expo-router";
import type { Conversation, Library } from "@raices/shared";
import {
  persistAudio,
  retireOriginal,
  audioSize,
  recoverySource,
} from "../lib/audio-files";

type Source = string | ((discard?: boolean) => Promise<string>);
type Phase =
  | "idle"
  | "finalizing"
  | "protecting"
  | "protected"
  | "saving"
  | "pending"
  | "saved"
  | "discarding"
  | "cleanup";

type Take = {
  source: Source;
  item: AudioItem;
  subject?: string;
  guide?: InterviewPlan;
  generation: number;
  staged: boolean;
  planned?: string;
  recovered?: boolean;
  indexed?: boolean;
  indexAttempted?: boolean;
  copy?: string;
  committed: boolean;
  discarding: boolean;
};
type Options = {
  owner: string;
  scope: { current: number };
  commit: (update: (library: Library) => Library) => Promise<void>;
  saved: (item: Conversation, allowSend: boolean) => void;
  discarded: () => void;
  warn: (message: string) => void;
};

function withAudio(
  library: Library,
  item: Conversation,
  audioUri: string,
): Library {
  const found = library.conversations.some((c) => c.id === item.id);
  return {
    ...library,
    conversations: found
      ? library.conversations.map((c) =>
          c.id === item.id ? { ...c, audioUri } : c,
        )
      : [{ ...item, audioUri }, ...library.conversations],
  };
}

// DeviceLock mounts one provider per unlocked account.
export function useAudioSave({
  owner,
  scope,
  commit,
  saved,
  discarded,
  warn,
}: Options) {
  const active = useRef<Take | null>(null);
  const locked = useRef(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("");
  const [restored, setRestored] = useState(false);
  const [postponed, setPostponed] = useState(false);
  const current = (take: Take) =>
    scope.current === take.generation && active.current === take;
  const restore = useCallback(
    (data: PendingTake, library: Library) => {
      const existing = library.conversations.find((c) => c.id === data.id);
      active.current = {
        source: data.source,
        item: data.item,
        subject: data.subject,
        guide: data.guide,
        generation: scope.current,
        staged: true,
        planned: data.planned,
        recovered: true,
        indexed: !!existing,
        indexAttempted: !!existing,
        committed: false,
        discarding: data.discarding,
      };
      setRestored(true);
      setPhase(data.discarding ? "cleanup" : "pending");
      setMessage(
        data.discarding
          ? "Quedó pendiente una eliminación."
          : existing
            ? "El recuerdo ya está en la biblioteca. Comprueba el audio para terminar la limpieza."
            : "Encontramos una grabación pendiente de esta cuenta. Comprueba el audio y completa el guardado.",
      );
    },
    [scope],
  );
  function close() {
    active.current = null;
    setRestored(false);
    setPostponed(false);
    setMessage("");
    setPhase("idle");
  }
  function open(take: Take) {
    try {
      router.replace({
        pathname: "/saved",
        params: { id: take.item.id, subject: take.subject },
      });
      close();
    } catch {
      setPhase("saved");
      setMessage("El recuerdo ya está guardado. No se pudo abrir su ficha.");
    }
  }
  async function resume(discard = false, defer = false) {
    const take = active.current;
    if (!take || !current(take) || locked.current) return;
    if (take.committed) {
      open(take);
      return;
    }
    locked.current = true;
    setMessage("");
    try {
      if (typeof take.source === "function") {
        setPhase("finalizing");
        take.source = await take.source(discard);
        if (!current(take)) return;
      }
      const uri = take.source;
      const item = take.item;
      if (discard || take.discarding) {
        setPhase("discarding");
        if (take.staged && !take.discarding) {
          await rememberTake(
            owner,
            item,
            uri,
            take.subject,
            take.planned,
            true,
          );
          if (!current(take)) return;
        }
        take.discarding = true;
        if (take.indexAttempted) {
          await commit((prev) => ({
            ...prev,
            conversations: prev.conversations.filter(
              (c) =>
                c.id !== item.id ||
                c.status !== "local" ||
                c.audioUri !== take.planned,
            ),
          }));
          if (!current(take)) return;
        }
        if (take.staged) await cleanup.finishTake(owner, item.id);
        if (uri && (!take.staged || !recoverySource(uri)))
          await retireOriginal(uri);
        if (!current(take)) return;
        close();
        try {
          discarded();
        } catch {
          warn("Grabación descartada. No se pudo volver al inicio.");
        }
        return;
      }
      if (!take.staged) {
        setPhase("protecting");
        await rememberTake(
          owner,
          item,
          uri,
          take.subject,
          undefined,
          false,
          take.guide,
        );
        if (!current(take)) return;
        take.staged = true;
      }
      if (take.planned && !take.copy && (await audioSize(take.planned)))
        take.copy = take.planned;
      if (take.indexed && !take.copy && uri) take.indexed = false;
      if (!current(take)) return;
      if (!take.copy) {
        if (!uri) throw Error("El audio temporal ya no está disponible.");
        setPhase("protecting");
        take.copy = await persistAudio(
          uri,
          item.id,
          item.mimeType,
          owner,
          async (ref) => {
            if (!current(take)) throw Error("Sesión cerrada");
            await rememberTake(
              owner,
              item,
              uri,
              take.subject,
              ref,
              false,
              take.guide,
            );
            take.planned = ref;
          },
        );
        if (!current(take)) return;
      }
      if (defer) {
        setPhase("pending");
        setMessage(
          "La entrevista se interrumpió. Guarda lo grabado o confirma que deseas descartarlo.",
        );
        return;
      }
      const audioUri = take.copy;
      setPhase("protected");
      const duration = await verifyAudio(audioUri, item.duration);
      if (!current(take)) return;
      if (item.duration === 0) item.duration = duration;
      checkMetadata(item, item);
      if (!take.indexed) {
        setPhase("saving");
        take.indexAttempted = true;
        await commit((prev) => withAudio(prev, item, audioUri));
        if (!current(take)) return;
        take.indexed = true;
      }
      const raw = await readPrivate(libraryKey(owner));
      const entry: Conversation | undefined = raw
        ? (JSON.parse(raw) as Library).conversations.find(
            (c) => c.id === item.id,
          )
        : undefined;
      if (!current(take)) return;
      if (!entry || entry.audioUri !== audioUri)
        throw Error("Falta la ficha guardada.");
      checkMetadata(item, entry);
      if (take.guide) {
        await storePlan(owner, item.id, take.guide).catch(() =>
          warn("No se pudo conservar el guion en este dispositivo."),
        );
        if (!current(take)) return;
      }
      await cleanup.finishTake(owner, item.id);
      if (!current(take)) return;
      take.committed = true;
      setPhase("saved");
      if (uri && !recoverySource(uri))
        await retireOriginal(uri).catch(() =>
          warn("Queda una copia temporal pendiente de limpieza."),
        );
      if (!current(take)) return;
      saved(entry, !take.recovered);
      open(take);
    } catch {
      if (!current(take)) return;
      setPhase(
        take.committed ? "saved" : take.discarding ? "cleanup" : "pending",
      );
      setMessage(
        take.committed
          ? "El recuerdo ya está guardado."
          : take.discarding
            ? "No se pudo completar la eliminación."
            : typeof take.source === "function"
              ? "No se ha podido confirmar el final de la grabación. Reintenta sin salir."
              : take.copy || !take.source
                ? !take.source && !take.copy
                  ? "No se encuentra el archivo temporal de esta grabación."
                  : "No se pudo verificar el audio o su ficha. Reintenta sin salir. Se conserva la operación."
                : "No se pudo proteger el audio. Comprueba el espacio disponible y reintenta sin salir.",
      );
    } finally {
      locked.current = false;
    }
  }
  function begin(
    source: Source,
    item: Omit<AudioItem, "id" | "createdAt">,
    subject?: string,
    defer = false,
    guide?: InterviewPlan,
  ) {
    if (active.current) return Promise.resolve();
    active.current = {
      source,
      item: { ...item, id: randomUUID(), createdAt: new Date().toISOString() },
      subject,
      guide,
      generation: scope.current,
      staged: false,
      committed: false,
      discarding: false,
    };
    return resume(false, defer);
  }
  return {
    phase,
    restore,
    message,
    begin,
    restored,
    postponed,
    postpone: () => {
      if (restored && !locked.current) setPostponed(true);
    },
    showPending: () => {
      if (!active.current) return false;
      setPostponed(false);
      return true;
    },
    retry: () => resume(),
    discard: () => resume(true),
    dismiss: () => {
      if (active.current?.committed && !locked.current) close();
    },
  };
}

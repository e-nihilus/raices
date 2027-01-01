import type { InterviewPlan } from "../lib/interview-plan";
import { storePlan } from "../lib/interview-storage";
import { useAudioPlayer } from "expo-audio";
import { randomUUID } from "expo-crypto";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Platform } from "react-native";
import { apiUrl, request, requireAccount } from "../lib/api";
import {
  audioSize,
  recoverySource,
  releaseAudio,
  resolveAudio,
} from "../lib/audio-files";
import { cleanup } from "../lib/cleanup-device";
import { draftKey } from "../lib/local-cleanup";
import { readPrivate } from "../lib/private-store";
import { verifyAudio } from "../lib/verify-audio";
import { useLibrary } from "./LibraryProvider";

import {
  useInterviewAudio,
  type Clip,
  type Phase,
  type Prompt,
  type Turn,
} from "./useInterviewAudio";
export function useInterviewSession(
  account: string,
  selected: string[],
  plan?: InterviewPlan,
) {
  const guide = useRef(plan?.items.length ? plan : undefined);
  const lib = useLibrary();
  const storage = draftKey(account);
  const [finalizing, setFinalizing] = useState(false);
  const [draftError, setDraftError] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const [notice, setNotice] = useState("");
  const participants = useRef(selected);
  const player = useAudioPlayer(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState<Clip | null>(null);
  const [count, setCount] = useState(0);
  const [error, setError] = useState("");
  const clips = useRef<Clip[]>([]);
  const conversationId = useRef(randomUUID());
  const starting = useRef(false);
  const turnLock = useRef(false);
  const pendingClip = useRef<Clip | undefined>(undefined);
  const originals = useRef(new Set<string>());
  const saveDraft = useCallback(
    async (
      question: string,
      history: Turn[],
      waiting: boolean,
      finishing = false,
    ) => {
      try {
        await cleanup.write(
          account,
          storage,
          JSON.stringify({
            id: conversationId.current,
            question,
            history,
            waiting,
            finishing,
            clips: clips.current,
            pendingClip: pendingClip.current,
            participants: participants.current,
            guide: guide.current,
          }),
        );
        if (originals.current.size) {
          const saved = JSON.parse((await readPrivate(storage)) ?? "null");
          if (
            saved?.id !== conversationId.current ||
            JSON.stringify(saved.clips) !== JSON.stringify(clips.current) ||
            JSON.stringify(saved.participants) !==
              JSON.stringify(participants.current)
          )
            throw Error("No se pudo comprobar el borrador.");
        }
        for (const uri of originals.current) {
          try {
            await cleanup.retire(account, uri);
            originals.current.delete(uri);
          } catch {
            /* Retry after next saved turn. */
          }
        }
      } catch {
        setNotice(
          "No se pudo guardar la recuperación local. Guarda la entrevista sin salir.",
        );
      }
    },
    [account, storage],
  );
  const loadFirst = useCallback(async () => {
    setPhase("loading");
    setError("");
    try {
      const next = await request<Prompt>("/interview/question", {
        method: "POST",
        body: JSON.stringify({
          history: [],
          prepared: guide.current?.items[0]?.text,
        }),
      });
      setPrompt(next);
      setPhase("speaking");
      player.replace(`${apiUrl}${next.speechUrl}`);
      player.play();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo iniciar la entrevista",
      );
      setPhase("ready");
    }
  }, [player]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => true,
    );
    if (!starting.current) {
      starting.current = true;
      void readPrivate(storage)
        .then(async (raw) => {
          if (!raw) return loadFirst();
          const draft = JSON.parse(raw);
          guide.current = draft.guide;
          conversationId.current = draft.id;
          clips.current = draft.clips;
          participants.current = draft.participants ?? [];
          const planned: Clip | undefined = draft.pendingClip;
          if (planned && (await audioSize(planned.uri))) {
            const last = clips.current.at(-1);
            const original = last && recoverySource(last.uri);
            if (original) {
              originals.current.add(original);
              clips.current = clips.current.slice(0, -1);
            }
            clips.current = [...clips.current, planned];
          } else if (planned && Platform.OS === "web") {
            setNotice(
              "Se cerró la pestaña antes de guardar la última respuesta. Puedes volver a grabarla.",
            );
            draft.waiting = false;
          }
          if (!clips.current.length) return loadFirst();
          for (const clip of clips.current) {
            await verifyAudio(clip.uri, clip.duration);
          }
          if (planned)
            await saveDraft(
              draft.question,
              draft.history,
              draft.waiting,
              !!draft.finishing,
            );
          setTurns(draft.history);
          setCount(clips.current.length);
          setFinalizing(!!draft.finishing);
          if (draft.waiting) setPending(clips.current.at(-1) ?? null);
          setPrompt({ question: draft.question, speechUrl: "" });
          setRecovered(true);
          setPhase("ready");
        })
        .catch(() => {
          setDraftError(true);
          setError(
            "No se pudo verificar el borrador. Se ha conservado para reintentar.",
          );
          setPhase("ready");
        });
    }
    return () => subscription.remove();
  }, [loadFirst, storage, saveDraft]);

  const addAudio = useCallback(
    async (data: FormData, clip: Clip, temps: string[]) => {
      if (Platform.OS === "web") {
        const url = await resolveAudio(clip.uri);
        try {
          data.append(
            "audio",
            await (await fetch(url)).blob(),
            "respuesta.webm",
          );
        } finally {
          if (clip.uri.startsWith("idb:")) URL.revokeObjectURL(url);
        }
      } else {
        const uri = await resolveAudio(clip.uri);
        temps.push(uri);
        data.append("audio", {
          uri,
          name: "respuesta.m4a",
          type: "audio/mp4",
        } as unknown as Blob);
      }
    },
    [],
  );

  const processAnswer = useCallback(
    async (clip: Clip) => {
      if (!prompt) return;
      setPhase("processing");
      setError("");
      const temps: string[] = [];
      try {
        const data = new FormData();
        data.append("history", JSON.stringify(turns));
        data.append("question", prompt.question);
        const prepared = guide.current?.items[turns.length + 1];
        if (prepared) data.append("prepared", prepared.text);
        await addAudio(data, clip, temps);
        requireAccount(account);
        const next = await request<Prompt & { answer: string }>(
          "/interview/turn",
          { method: "POST", body: data },
          300_000,
        );
        setTurns((previous) => [
          ...previous,
          { question: prompt.question, answer: next.answer },
        ]);
        await saveDraft(
          next.question,
          [...turns, { question: prompt.question, answer: next.answer }],
          false,
        );
        setRecovered(false);
        setPending(null);
        setPrompt(next);
        setPhase("speaking");
        player.replace(`${apiUrl}${next.speechUrl}`);
        player.play();
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : "No se pudo preparar la pregunta",
        );
        setPhase("ready");
      } finally {
        temps.forEach(releaseAudio);
      }
    },
    [prompt, turns, addAudio, player, saveDraft, account],
  );

  const { unfinished, stopAnswer, ...audio } = useInterviewAudio({
    account,
    phase,
    setPhase,
    prompt,
    turns,
    pending,
    count,
    error,
    finalizing,
    setError,
    setNotice,
    setCount,
    setPending,
    turnLock,
    clips,
    pendingClip,
    originals,
    saveDraft,
    processAnswer,
    player,
  });
  const [discardPending, setDiscardPending] = useState(false);
  const [savedId, setSavedId] = useState<string>();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  async function discard() {
    if (turnLock.current || phase === "recording" || finalizing) return;
    turnLock.current = true;
    setPhase("saving");
    try {
      player.pause();
      const take = unfinished.current;
      if (take && !take.staged) {
        const uri = take.original ?? (await take.finish(true));
        if (uri && Platform.OS === "web") URL.revokeObjectURL(uri);
        else if (uri) originals.current.add(uri);
      }
      await cleanup.finish(account, conversationId.current, [
        ...(pendingClip.current ? [pendingClip.current] : []),
        ...clips.current,
        ...Array.from(originals.current, (uri) => ({ uri })),
      ]);
      router.back();
    } catch {
      setDiscardPending(true);
      setError("No se pudo terminar la limpieza. Reintenta el descarte.");
      setPhase("ready");
    } finally {
      turnLock.current = false;
    }
  }
  const finish = async (sendOriginal = false) => {
    if (turnLock.current || savedId) return;
    turnLock.current = true;
    setError("");
    const temps: string[] = [];
    try {
      const wasRecording = phase === "recording";
      setPhase("saving");
      player.pause();
      // When storage is full, allow an explicit online finish. Never write a
      // transient blob URL into a draft or append the staged native clip twice.
      const direct = sendOriginal ? unfinished.current : null;
      if (!direct && (wasRecording || unfinished.current)) await stopAnswer();
      const outgoing =
        direct?.original && !direct.staged
          ? [
              ...clips.current,
              { uri: direct.original, duration: direct.duration },
            ]
          : clips.current;
      if (!outgoing.length)
        throw new Error("Graba al menos una respuesta antes de guardar");
      const data = new FormData();
      data.append("id", conversationId.current);
      data.append(
        "duration",
        String(outgoing.reduce((sum, clip) => sum + clip.duration, 0)),
      );
      data.append("bookmarks", "[]");
      data.append("participantIds", JSON.stringify(participants.current));
      for (const clip of outgoing) await addAudio(data, clip, temps);
      setFinalizing(true);
      if (!direct || direct.staged)
        await saveDraft(prompt?.question ?? "", turns, false, true);
      requireAccount(account);
      await request(
        "/interview/finish",
        { method: "POST", body: data },
        600_000,
      );
      if (guide.current)
        await storePlan(account, conversationId.current, {
          ...guide.current,
          durations: outgoing.map((clip) => clip.duration),
        }).catch(() =>
          lib.setError(
            "Entrevista guardada. No se pudo conservar el guion en este dispositivo.",
          ),
        );
      if (direct?.original && Platform.OS === "web")
        URL.revokeObjectURL(direct.original);
      await cleanup
        .finish(account, conversationId.current, [
          ...clips.current,
          ...(pendingClip.current ? [pendingClip.current] : []),
          ...Array.from(originals.current, (uri) => ({ uri })),
        ])
        .catch(() =>
          lib.setError(
            "Entrevista guardada. Comprueba la limpieza local al volver a abrir Origins.",
          ),
        );
      setSavedId(conversationId.current);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo guardar la entrevista",
      );
      setPhase("ready");
    } finally {
      temps.forEach(releaseAudio);
      turnLock.current = false;
    }
  };

  const keepAudio = lib.preferences.keepAudio;
  return {
    audio,
    notice,
    phase,
    prompt,
    turns,
    pending,
    count,
    error,
    draftError,
    savedId,
    discardPending,
    recovered,
    finalizing,
    confirmDiscard,
    setConfirmDiscard,
    discard,
    finish,
    processAnswer,
    loadFirst,
    keepAudio,
  };
}

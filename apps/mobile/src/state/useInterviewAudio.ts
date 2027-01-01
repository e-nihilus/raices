import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { persistAudio } from "../lib/audio-files";
import { finalizeRecorder } from "../lib/audio-finalization";
import { monitorInterruption } from "../lib/interrupt";
import { initialWindow, voiceWindow } from "../lib/interview-flow";
import { verifyAudio } from "../lib/verify-audio";
import { useLibrary } from "./LibraryProvider";

export type Clip = { uri: string; duration: number };
export type Turn = { question: string; answer: string };
export type Prompt = { question: string; speechUrl: string };
export type Phase =
  "loading" | "speaking" | "ready" | "recording" | "processing" | "saving";

type AudioOptions = {
  account: string;
  phase: Phase;
  setPhase: React.Dispatch<React.SetStateAction<Phase>>;
  prompt: Prompt | null;
  turns: Turn[];
  pending: Clip | null;
  count: number;
  error: string;
  finalizing: boolean;
  setError: (s: string) => void;
  setNotice: (s: string) => void;
  setCount: (n: number) => void;
  setPending: (clip: Clip) => void;
  turnLock: React.RefObject<boolean>;
  clips: React.RefObject<Clip[]>;
  pendingClip: React.RefObject<Clip | undefined>;
  originals: React.RefObject<Set<string>>;
  saveDraft: (
    question: string,
    history: Turn[],
    waiting: boolean,
  ) => Promise<void>;
  processAnswer: (clip: Clip) => Promise<void>;
  player: ReturnType<typeof useAudioPlayer>;
};
export function useInterviewAudio({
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
  turnLock: turnLockRef,
  clips: clipsRef,
  pendingClip: pendingClipRef,
  originals: originalsRef,
  saveDraft,
  processAnswer,
  player,
}: AudioOptions) {
  const lib = useLibrary();
  const [natural, enable] = useState(false);
  const [pause, setPause] = useState<number>(lib.preferences.silenceSeconds);
  const [hold, setHold] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const meter = useRef(initialWindow());
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    numberOfChannels: 1,
    bitRate: 64000,
    sampleRate: 32000,
    web: { ...RecordingPresets.HIGH_QUALITY.web, bitsPerSecond: 64000 },
    directory: "document",
    isMeteringEnabled: true,
  });
  const recorderState = useAudioRecorderState(recorder, 250);
  const silenceSince = useRef<number | null>(null);
  const autoAdvance = useRef(false);
  useEffect(() => {
    const subscription = player.addListener(
      "playbackStatusUpdate",
      (status) => {
        if (status.didJustFinish)
          setPhase((current) => (current === "speaking" ? "ready" : current));
      },
    );
    return () => subscription.remove();
  }, [player, setPhase]);

  // Keep the take separate from completed turns until it has a readable
  // protected copy. A retry reuses both the recorder result and the clip ID.
  const unfinished = useRef<{
    finish: ReturnType<typeof finalizeRecorder>;
    duration: number;
    id: string;
    original?: string;
    staged?: boolean;
    copy?: string;
  } | null>(null);
  const [retryAnswer, setRetryAnswer] = useState<"finalize" | "protect" | null>(
    null,
  );
  const stopAnswer = useCallback(async (): Promise<Clip> => {
    const take = unfinished.current ?? {
      duration: recorderState.durationMillis / 1000,
      finish: finalizeRecorder(recorder, () => {}, setNotice),
      id: randomUUID(),
    };
    unfinished.current = take;
    setPhase("saving");
    try {
      const original = take.original ?? (await take.finish());
      take.original = original;
      if (Platform.OS !== "web" && !take.staged) {
        clipsRef.current = [
          ...clipsRef.current,
          { uri: original, duration: take.duration },
        ];
        take.staged = true;
        await saveDraft(prompt?.question ?? "", turns, true);
      }
      const uri =
        take.copy ??
        (await persistAudio(
          original,
          take.id,
          Platform.OS === "web" ? "audio/webm" : "audio/mp4",
          account,
          async (ref) => {
            pendingClipRef.current = { uri: ref, duration: take.duration };
            await saveDraft(prompt?.question ?? "", turns, true);
          },
        ));
      take.copy = uri;
      await verifyAudio(uri, take.duration);
      pendingClipRef.current = undefined;
      originalsRef.current.add(original);
      const clip = { uri, duration: take.duration };
      clipsRef.current = [
        ...(take.staged ? clipsRef.current.slice(0, -1) : clipsRef.current),
        clip,
      ];
      unfinished.current = null;
      setRetryAnswer(null);
      setCount(clipsRef.current.length);
      setPending(clip);
      await saveDraft(prompt?.question ?? "", turns, true);
      return clip;
    } catch {
      setRetryAnswer(take.original ? "protect" : "finalize");
      throw Error(
        "Respuesta pendiente. Comprueba el espacio disponible y reintenta sin salir.",
      );
    }
  }, [
    recorder,
    recorderState.durationMillis,
    saveDraft,
    prompt,
    turns,
    account,
    setNotice,
    setPhase,
    setPending,
    setCount,
    clipsRef,
    pendingClipRef,
    originalsRef,
  ]);

  const record = useCallback(async () => {
    if (turnLockRef.current) return;
    turnLockRef.current = true;
    setError("");
    try {
      if (phase === "recording" || unfinished.current) {
        const clip = await stopAnswer();
        await processAnswer(clip);
        return;
      }
      player.pause();
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted)
        throw new Error("Activa el permiso del micrófono para responder");
      player.pause();
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        allowsBackgroundRecording: Platform.OS !== "web",
        interruptionMode: "doNotMix",
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
      meter.current = initialWindow();
      setRemaining(null);
      setHold(false);
      silenceSince.current = null;
      autoAdvance.current = false;
      setPhase("recording");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo grabar");
      setPhase("ready");
    } finally {
      turnLockRef.current = false;
    }
  }, [
    phase,
    player,
    recorder,
    stopAnswer,
    processAnswer,
    turnLockRef,
    setError,
    setPhase,
  ]);

  useEffect(() => {
    if (phase !== "recording" || turnLockRef.current || autoAdvance.current)
      return;
    if (recorderState.durationMillis >= 10 * 60_000) {
      autoAdvance.current = true;
      setTimeout(() => void record(), 0);
      return;
    }
    if (natural) {
      const step = voiceWindow(
        meter.current,
        recorderState.durationMillis,
        recorderState.metering,
        pause * 1000,
      );
      meter.current = step.next;
      const timer = setTimeout(() => {
        setRemaining(step.remaining);
        if (
          !hold &&
          step.advance &&
          !turnLockRef.current &&
          !autoAdvance.current
        ) {
          autoAdvance.current = true;
          void record();
        }
      }, 0);
      return () => clearTimeout(timer);
    }
    if (recorderState.durationMillis < 8000 || recorderState.metering == null)
      return;
    if (recorderState.metering > -48) {
      silenceSince.current = null;
      return;
    }
    if (silenceSince.current === null) silenceSince.current = Date.now();
    else if (Date.now() - silenceSince.current >= 3000) {
      silenceSince.current = null;
      autoAdvance.current = true;
      setTimeout(() => void record(), 0);
    }
  }, [
    phase,
    recorderState.durationMillis,
    recorderState.metering,
    record,
    natural,
    pause,
    hold,
    turnLockRef,
  ]);

  useEffect(() => {
    if (finalizing || !natural || !prompt || pending || error || count >= 20)
      return;
    if (phase === "speaking" && handsFree)
      return monitorInterruption(
        () => void record(),
        () => {
          setHandsFree(false);
          setNotice(
            "Interrumpe con el botón. El navegador no ha confirmado la cancelación de eco.",
          );
        },
      );
    if (phase !== "ready") return;
    const timer = setTimeout(() => void record(), 450);
    return () => clearTimeout(timer);
  }, [
    phase,
    natural,
    handsFree,
    prompt,
    pending,
    error,
    count,
    record,
    finalizing,
    setNotice,
  ]);

  async function replay() {
    await player.seekTo(0);
    setPhase("speaking");
    player.play();
  }
  function changePause() {
    meter.current.quietSince = null;
    setPause(pause === 8 ? 15 : 8);
  }
  function toggleHold() {
    meter.current.quietSince = null;
    setHold(!hold);
  }
  const durationMillis = recorderState.durationMillis;
  return {
    unfinished,
    stopAnswer,
    natural,
    enable,
    pause,
    changePause,
    hold,
    toggleHold,
    handsFree,
    setHandsFree,
    remaining,
    record,
    replay,
    durationMillis,
    retryAnswer,
  };
}

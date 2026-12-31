import { verifyAudio } from "../lib/verify-audio";
import { RecordingNotice } from "../components/RecordingNotice";
import { finalizeRecorder } from "../lib/audio-finalization";
import { cleanup } from "../lib/cleanup-device";
import { draftKey } from "../lib/local-cleanup";
import { LiveInterview } from "../components/LiveInterview";
import { readPrivate } from "../lib/private-store";
import { initialWindow, voiceWindow } from "../lib/interview-flow";
import { monitorInterruption } from "../lib/interrupt";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Platform } from "react-native";
import { router } from "expo-router";
import { randomUUID } from "expo-crypto";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { formatTime } from "@raices/shared";
import { Badge, Button, Card, Copy, Screen, colors } from "../components/ui";
import { apiUrl, request, requireAccount } from "../lib/api";
import {
  persistAudio,
  resolveAudio,
  releaseAudio,
  audioSize,
  recoverySource,
} from "../lib/audio-files";
import { useLibrary } from "../state/LibraryProvider";
import { SavedUpdate } from "../components/SavedUpdate";

type Clip = { uri: string; duration: number };
type Turn = { question: string; answer: string };
type Prompt = { question: string; speechUrl: string };
type Phase =
  "loading" | "speaking" | "ready" | "recording" | "processing" | "saving";

export default function Interview() {
  const lib = useLibrary();
  if (lib.audioSave.postponed)
    return (
      <Screen back title="Grabación pendiente">
        <Button
          label="Revisar grabación"
          onPress={() => lib.audioSave.showPending()}
        />
      </Screen>
    );
  if (lib.recording)
    return (
      <Screen back title="Entrevista">
        <Copy>Termina la grabación antes de empezar una entrevista.</Copy>
      </Screen>
    );
  if (!lib.user || lib.demo)
    return (
      <Screen back>
        <Copy>Inicia sesión para hacer una entrevista.</Copy>
      </Screen>
    );
  return <InterviewSession key={lib.user} account={lib.user} />;
}

function InterviewSession({ account }: { account: string }) {
  const { participantIds, setParticipantIds } = useLibrary();
  const [selected] = useState(participantIds);
  const [classic, setClassic] = useState(false);
  // Both interview modes share this selection, even after leaving Home.
  useEffect(() => { setParticipantIds([]); }, [setParticipantIds]);
  if (!classic)
    return <LiveInterview participants={selected} onClassic={() => setClassic(true)} />;
  return <Session account={account} selected={selected} />;
}
function Session({ account, selected }: { account: string; selected: string[] }) {
  const lib = useLibrary();
  const storage = draftKey(account);
  const [natural, enable] = useState(false);
  const [pause, setPause] = useState<number>(lib.preferences.silenceSeconds);
  const [hold, setHold] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const meter = useRef(initialWindow());
  const [finalizing, setFinalizing] = useState(false);
  const [draftError, setDraftError] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const [notice, setNotice] = useState("");
  const participants = useRef(selected);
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
  const silenceSince = useRef<number | null>(null);
  const turnLock = useRef(false);
  const autoAdvance = useRef(false);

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
        body: JSON.stringify({ history: [] }),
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

  useEffect(() => {
    const subscription = player.addListener(
      "playbackStatusUpdate",
      (status) => {
        if (status.didJustFinish)
          setPhase((current) => (current === "speaking" ? "ready" : current));
      },
    );
    return () => subscription.remove();
  }, [player]);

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
        clips.current = [
          ...clips.current,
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
            pendingClip.current = { uri: ref, duration: take.duration };
            await saveDraft(prompt?.question ?? "", turns, true);
          },
        ));
      take.copy = uri;
      await verifyAudio(uri, take.duration);
      pendingClip.current = undefined;
      originals.current.add(original);
      const clip = { uri, duration: take.duration };
      clips.current = [
        ...(take.staged ? clips.current.slice(0, -1) : clips.current),
        clip,
      ];
      unfinished.current = null;
      setRetryAnswer(null);
      setCount(clips.current.length);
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
  ]);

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

  const record = useCallback(async () => {
    if (turnLock.current) return;
    turnLock.current = true;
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
      turnLock.current = false;
    }
  }, [phase, player, recorder, stopAnswer, processAnswer]);

  useEffect(() => {
    if (phase !== "recording" || turnLock.current || autoAdvance.current)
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
          !turnLock.current &&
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
  ]);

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

  if (draftError)
    return (
      <Screen title="Entrevista pendiente">
        <Copy>{error}</Copy>
        <Button
          label="Volver sin modificar el borrador"
          onPress={() => router.back()}
        />
      </Screen>
    );
  if (savedId)
    return (
      <Screen title="Entrevista familiar">
        <SavedUpdate
          save={{ kind: "interview", id: savedId }}
          onReady={() =>
            router.replace({ pathname: "/saved", params: { id: savedId } })
          }
        />
        <Button
          secondary
          label="Volver al inicio"
          onPress={() => router.replace("/")}
        />
      </Screen>
    );
  if (discardPending)
    return (
      <Screen title="Eliminar entrevista">
        <Copy>{error}</Copy>
        <Button
          destructive
          label="Reintentar eliminación"
          disabled={phase === "saving"}
          onPress={() => void discard()}
        />
      </Screen>
    );
  const busy =
    phase === "loading" || phase === "processing" || phase === "saving";
  if (retryAnswer)
    return (
      <Screen title="Respuesta pendiente">
        <Copy>{error || "Guardando la respuesta…"}</Copy>
        {confirmDiscard ? (
          <Card>
            <Copy>Se eliminarán todas las respuestas de esta entrevista.</Copy>
            <Button
              destructive
              label="Eliminar respuestas"
              disabled={busy}
              onPress={() => void discard()}
            />
            <Button
              secondary
              label="Cancelar"
              disabled={busy}
              onPress={() => setConfirmDiscard(false)}
            />
          </Card>
        ) : (
          <>
            {!finalizing && (
              <Button
                label="Reintentar y seguir la entrevista"
                disabled={busy}
                onPress={() => void record()}
              />
            )}
            <Button
              label="Reintentar y guardar entrevista"
              disabled={busy}
              onPress={() => void finish()}
            />
            {retryAnswer === "protect" && (
              <Button
                secondary
                label="Enviar entrevista sin proteger la última respuesta en el dispositivo"
                disabled={busy}
                onPress={() => void finish(true)}
              />
            )}
            {!finalizing && (
              <Button
                secondary
                label="Descartar entrevista"
                disabled={busy}
                onPress={() => setConfirmDiscard(true)}
              />
            )}
          </>
        )}
      </Screen>
    );
  return (
    <Screen title="Entrevista familiar">
      <Card>
        <Copy kind="heading">
          {natural ? "Entrevista natural · Prueba" : "Entrevista por turnos"}
        </Copy>
        {recovered && !finalizing && (
          <Copy>
            Se han recuperado las respuestas terminadas en este dispositivo.
            Puedes continuar o guardar.
          </Copy>
        )}
        <Copy kind="small">
          El borrador solo está en este dispositivo hasta que guardes la
          entrevista. En modo natural el micrófono se abre después de cada
          pregunta. Actívalo solo si todos están de acuerdo.
        </Copy>
        <RecordingNotice />
        <Button
          secondary
          disabled={busy || phase === "recording" || !!pending || finalizing}
          label={natural ? "Volver a los turnos" : "Activar entrevista natural"}
          onPress={() => {
            enable(!natural);
            setHandsFree(false);
          }}
        />
        {natural && (
          <>
            <Button
              secondary
              label={"Pausa de " + pause + " segundos · Cambiar"}
              onPress={() => {
                meter.current.quietSince = null;
                setPause(pause === 8 ? 15 : 8);
              }}
            />
            {Platform.OS === "web" && (
              <>
                <Copy kind="small">
                  Opcional con auriculares. El micrófono detecta sonido mientras
                  habla Origins. Di «espera» y aguarda a que indique que está
                  grabando. El ruido puede interrumpir la pregunta.
                </Copy>
                <Button
                  secondary
                  label={
                    handsFree
                      ? "Desactivar interrupción por voz"
                      : "Activar interrupción por voz"
                  }
                  onPress={() => setHandsFree(!handsFree)}
                />
              </>
            )}
          </>
        )}
        {!!notice && <Copy>{notice}</Copy>}
      </Card>
      <Badge warm>
        {phase === "recording"
          ? "● Grabando respuesta"
          : phase === "speaking"
            ? "✦ Origins está hablando"
            : "✦ Origins acompaña la charla"}
      </Badge>
      <Copy kind="small">
        Al guardar, envías las respuestas a Origins para unirlas incluso en
        modo manual. {lib.preferences.keepAudio
          ? "Se conservarán los originales y el audio unido hasta que elimines la entrevista."
          : "Con Solo transcripción, el servidor eliminará los audios tras procesarlos."}
      </Copy>
      <Card style={{ backgroundColor: "#fff2e7", borderWidth: 0 }}>
        <Copy kind="small" style={{ color: colors.terra }}>
          PREGUNTA DE ORIGINS
        </Copy>
        <Copy kind="heading">
          {prompt?.question || "Preparando la primera pregunta…"}
        </Copy>
        <Copy style={{ color: colors.muted }}>
          {phase === "speaking"
            ? "Escucha la pregunta y responde cuando termine."
            : phase === "processing"
              ? "Transcribiendo la respuesta y preparando otra pregunta…"
              : "Podéis responder con calma. La voz de Origins no se añadirá al audio guardado."}
        </Copy>
        {!finalizing && !!prompt?.speechUrl && phase !== "recording" && (
          <Button
            secondary
            label="Volver a escuchar"
            icon="play"
            disabled={busy}
            onPress={() =>
              void (async () => {
                await player.seekTo(0);
                setPhase("speaking");
                player.play();
              })()
            }
          />
        )}
      </Card>
      {phase === "recording" && (
        <Card>
          <Copy kind="heading">
            {formatTime(recorderState.durationMillis / 1000)}
          </Copy>
          {natural ? (
            <>
              <Copy>
                {hold
                  ? "Pausas automáticas suspendidas."
                  : remaining !== null
                    ? "Siguiente pregunta en " +
                      Math.max(0, remaining) +
                      " segundos."
                    : "Te escucho. Puedes hacer pausas."}
              </Copy>
              <Button
                secondary
                label={
                  hold ? "Reactivar avance automático" : "Necesito más tiempo"
                }
                onPress={() => {
                  meter.current.quietSince = null;
                  setHold(!hold);
                }}
              />
            </>
          ) : (
            <Copy>
              Contad el recuerdo con naturalidad. Tras una pausa de unos
              segundos, Origins propondrá otra pregunta. También puedes terminar
              la respuesta manualmente.
            </Copy>
          )}
        </Card>
      )}
      {turns.length > 0 && (
        <Card>
          <Copy kind="small">ÚLTIMA RESPUESTA</Copy>
          <Copy>{turns.at(-1)?.answer}</Copy>
        </Card>
      )}
      {!!error && <Copy style={{ color: colors.terra }}>{error}</Copy>}
      {!prompt && (
        <Button
          label="Reintentar inicio"
          disabled={busy}
          onPress={() => void loadFirst()}
        />
      )}
      {finalizing ? (
        <Copy>
          Se conservan las respuestas hasta confirmar el guardado. Reintentar
          usa la misma entrevista.
        </Copy>
      ) : pending ? (
        <Button
          label="Reintentar siguiente pregunta"
          disabled={busy}
          onPress={() => void processAnswer(pending)}
        />
      ) : (
        <Button
          label={
            phase === "recording"
              ? "Terminar respuesta"
              : phase === "speaking"
                ? "Interrumpir y responder"
                : "Grabar respuesta"
          }
          icon="mic"
          disabled={busy || !prompt || (count >= 20 && phase !== "recording")}
          onPress={() => void record()}
        />
      )}
      {count > 0 && (
        <Copy kind="small" style={{ textAlign: "center" }}>
          {count} {count === 1 ? "respuesta grabada" : "respuestas grabadas"}
        </Copy>
      )}
      <Button
        secondary
        label={
          finalizing ? "Reintentar guardado" : "Terminar y guardar entrevista"
        }
        icon="check-circle"
        disabled={busy || (!count && phase !== "recording")}
        onPress={() => void finish()}
      />
      {count > 0 &&
        !finalizing &&
        phase === "ready" &&
        (confirmDiscard ? (
          <Card>
            <Copy>
              Se eliminarán todas las respuestas de esta entrevista del
              dispositivo. Esta acción es irreversible.
            </Copy>
            <Button
              destructive
              label="Eliminar respuestas"
              onPress={() => void discard()}
            />
            <Button
              secondary
              label="Cancelar"
              onPress={() => setConfirmDiscard(false)}
            />
          </Card>
        ) : (
          <Button
            secondary
            label="Descartar entrevista"
            onPress={() => {
              setHandsFree(false);
              setConfirmDiscard(true);
            }}
          />
        ))}
      {!count && phase !== "recording" && (
        <Button
          secondary
          label="Salir de la entrevista"
          disabled={busy}
          onPress={() => router.back()}
        />
      )}
      <Copy kind="small" style={{ textAlign: "center" }}>
        En cada turno, ElevenLabs transcribe tu respuesta y lee la pregunta.
        OpenAI recibe texto de los últimos turnos para preparar la siguiente.
        Descartar el borrador no retira lo enviado.
      </Copy>
    </Screen>
  );
}

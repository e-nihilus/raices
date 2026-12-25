import { LiveInterview } from "../components/LiveInterview";
import AsyncStorage from "@react-native-async-storage/async-storage";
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
import { apiUrl, request } from "../lib/api";
import { persistAudio, removeAudio, resolveAudio } from "../lib/audio-files";
import { useLibrary } from "../state/LibraryProvider";

type Clip = { uri: string; duration: number };
type Turn = { question: string; answer: string };
type Prompt = { question: string; speechUrl: string };
type Phase =
  "loading" | "speaking" | "ready" | "recording" | "processing" | "saving";

export default function Interview() {
  const [classic, setClassic] = useState(false);
  const lib = useLibrary();
  if (!lib.user || lib.demo)
    return (
      <Screen back>
        <Copy>Inicia sesión para hacer una entrevista.</Copy>
      </Screen>
    );
  if (!classic) return <LiveInterview key={lib.user} onClassic={() => setClassic(true)} />;
  return <Session key={lib.user} account={lib.user} />;
}
function Session({ account }: { account: string }) {
  const lib = useLibrary();
  const storage = "origins-interview-v1/" + account;
  const [natural, enable] = useState(false);
  const [pause, setPause] = useState<number>(lib.preferences.silenceSeconds);
  const [hold, setHold] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const meter = useRef(initialWindow());
  const [finalizing, setFinalizing] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const [notice, setNotice] = useState("");
  const participants = useRef(lib.participantIds);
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

  const saveDraft = useCallback(
    async (
      question: string,
      history: Turn[],
      waiting: boolean,
      finishing = false,
    ) => {
      try {
        await AsyncStorage.setItem(
          storage,
          JSON.stringify({
            id: conversationId.current,
            question,
            history,
            waiting,
            finishing,
            clips: clips.current,
            participants: participants.current,
          }),
        );
      } catch {
        setNotice(
          "No se pudo guardar la recuperación local. Guarda la entrevista sin salir.",
        );
      }
    },
    [storage],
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
      void AsyncStorage.getItem(storage)
        .then((raw) => {
          if (!raw) return loadFirst();
          const draft = JSON.parse(raw);
          conversationId.current = draft.id;
          clips.current = draft.clips;
          participants.current = draft.participants;
          setTurns(draft.history);
          setCount(draft.clips.length);
          setFinalizing(!!draft.finishing);
          if (draft.waiting) setPending(draft.clips.at(-1));
          setPrompt({ question: draft.question, speechUrl: "" });
          setRecovered(true);
          setPhase("ready");
        })
        .catch(() => {
          setError("No se pudo abrir la entrevista local. Inténtalo de nuevo.");
          setPhase("ready");
        });
    }
    return () => subscription.remove();
  }, [loadFirst, storage]);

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

  const stopAnswer = useCallback(async (): Promise<Clip> => {
    const duration = recorderState.durationMillis / 1000;
    await recorder.stop();
    await setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
    });
    if (!recorder.uri) throw new Error("No se encuentra la respuesta grabada");
    let uri = recorder.uri;
    try {
      uri = await persistAudio(
        uri,
        randomUUID(),
        Platform.OS === "web" ? "audio/webm" : "audio/mp4",
      );
    } catch {
      setNotice(
        "No hay espacio para recuperar esta respuesta tras una recarga. Guarda sin salir.",
      );
    }
    const clip = { uri, duration };
    clips.current = [...clips.current, clip];
    setCount(clips.current.length);
    setPending(clip);
    await saveDraft(prompt?.question ?? "", turns, true);
    return clip;
  }, [recorder, recorderState.durationMillis, saveDraft, prompt, turns]);

  const addAudio = useCallback(async (data: FormData, clip: Clip) => {
    if (Platform.OS === "web") {
      const url = await resolveAudio(clip.uri);
      try {
        data.append("audio", await (await fetch(url)).blob(), "respuesta.webm");
      } finally {
        if (clip.uri.startsWith("idb:")) URL.revokeObjectURL(url);
      }
    } else
      data.append("audio", {
        uri: clip.uri,
        name: "respuesta.m4a",
        type: "audio/mp4",
      } as unknown as Blob);
  }, []);

  const processAnswer = useCallback(
    async (clip: Clip) => {
      if (!prompt) return;
      setPhase("processing");
      setError("");
      try {
        const data = new FormData();
        data.append("history", JSON.stringify(turns));
        data.append("question", prompt.question);
        await addAudio(data, clip);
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
      }
    },
    [prompt, turns, addAudio, player, saveDraft],
  );

  const record = useCallback(async () => {
    if (turnLock.current) return;
    turnLock.current = true;
    setError("");
    try {
      if (phase === "recording") {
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

  const finish = async () => {
    if (turnLock.current) return;
    turnLock.current = true;
    setError("");
    try {
      const wasRecording = phase === "recording";
      setPhase("saving");
      player.pause();
      if (wasRecording) await stopAnswer();
      if (!clips.current.length)
        throw new Error("Graba al menos una respuesta antes de guardar");
      const data = new FormData();
      data.append("id", conversationId.current);
      data.append(
        "duration",
        String(clips.current.reduce((sum, clip) => sum + clip.duration, 0)),
      );
      data.append("bookmarks", "[]");
      data.append("participantIds", JSON.stringify(participants.current));
      for (const clip of clips.current) await addAudio(data, clip);
      setFinalizing(true);
      await saveDraft(prompt?.question ?? "", turns, false, true);
      await request(
        "/interview/finish",
        { method: "POST", body: data },
        600_000,
      );
      lib.setParticipantIds([]);
      await lib.refresh();
      await AsyncStorage.removeItem(storage);
      for (const clip of clips.current) {
        if (clip.uri.startsWith("blob:")) URL.revokeObjectURL(clip.uri);
        else await removeAudio(clip.uri).catch(() => {});
      }
      router.replace({
        pathname: "/saved",
        params: { id: conversationId.current },
      });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo guardar la entrevista",
      );
      setPhase("ready");
    } finally {
      turnLock.current = false;
    }
  };

  const busy =
    phase === "loading" || phase === "processing" || phase === "saving";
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
          En modo natural el micrófono se abre después de cada pregunta.
          Actívalo solo si todos están de acuerdo.
        </Copy>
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
        Al guardar, tu espacio familiar conservará las respuestas originales y
        el audio unido. Al eliminar la entrevista se borrarán ambos.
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
      {!count && phase !== "recording" && (
        <Button
          secondary
          label="Salir de la entrevista"
          disabled={busy}
          onPress={() => router.back()}
        />
      )}
      <Copy kind="small" style={{ textAlign: "center" }}>
        La entrevista necesita conexión. ElevenLabs transcribe las respuestas y
        OpenAI prepara preguntas. Las respuestas se reúnen en un solo recuerdo
        al guardarlas.
      </Copy>
    </Screen>
  );
}

import type { InterviewPlan } from "../lib/interview-plan";
import { formatTime } from "@raices/shared";
import { router } from "expo-router";
import { Platform } from "react-native";
import { RecordingNotice } from "./RecordingNotice";
import { SavedUpdate } from "./SavedUpdate";
import { Badge, Button, Card, Copy, Screen, colors } from "./ui";

import { useInterviewSession } from "../state/useInterviewSession";
export function InterviewTurns({
  account,
  selected,
  plan,
}: {
  account: string;
  selected: string[];
  plan?: InterviewPlan;
}) {
  const {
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
  } = useInterviewSession(account, selected, plan);
  const {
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
  } = audio;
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
              onPress={changePause}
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
        Al guardar, envías las respuestas a Origins para unirlas incluso en modo
        manual.{" "}
        {keepAudio
          ? "Se conservarán los originales y el audio unido hasta que elimines la entrevista."
          : "Con Solo transcripción, el servidor eliminará los audios tras procesarlos."}
      </Copy>
      <Card tone="warning" style={{ borderWidth: 0 }}>
        <Copy kind="small" style={{ color: colors.warning }}>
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
            onPress={() => void replay()}
          />
        )}
      </Card>
      {phase === "recording" && (
        <Card>
          <Copy kind="heading">{formatTime(durationMillis / 1000)}</Copy>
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
                onPress={toggleHold}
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
      {!!error && <Copy style={{ color: colors.error }}>{error}</Copy>}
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

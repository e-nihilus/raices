import { assistantName, followSeconds } from "../lib/voice-dialogue";
import { wakePhrase } from "../lib/wake-phrase";
import { useEffect, useState } from "react";
import { BackHandler, Platform, View } from "react-native";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { formatTime } from "@raices/shared";
import {
  Badge,
  Button,
  Card,
  Copy,
  Icon,
  Screen,
  colors,
  styles,
} from "../components/ui";
import { useLibrary } from "../state/LibraryProvider";

const waveSize = 48;

function MicrophoneWave({
  level,
  elapsed,
  paused,
}: {
  level?: number;
  elapsed: number;
  paused: boolean;
}) {
  const [wave, setWave] = useState({ at: -1, samples: [] as number[] });
  const { samples } = wave;
  if (
    !paused &&
    elapsed !== wave.at &&
    level != null &&
    Number.isFinite(level)
  ) {
    // Add one sample per recorder tick, even when the level stays constant.
    const amplitude = Math.min(1, Math.max(0, (level + 65) / 55));
    setWave({
      at: elapsed,
      samples: [...samples.slice(1 - waveSize), amplitude],
    });
  }
  if (!samples.length) return null;
  return (
    <View
      accessible
      accessibilityLabel={
        paused ? "Onda de sonido en pausa" : "Nivel de sonido del micrófono"
      }
      style={{
        height: 36,
        width: "100%",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        opacity: paused ? 0.45 : 1,
      }}
    >
      {Array.from({ length: waveSize }, (_, index) => {
        const sample = samples[index + samples.length - waveSize];
        return (
          <View
            key={index}
            style={{
              height: 3 + Math.round(33 * (sample ?? 0)),
              width: "1.1%",
              maxWidth: 5,
              borderRadius: 3,
              backgroundColor: sample == null ? colors.line : colors.primary,
            }}
          />
        );
      })}
    </View>
  );
}

export default function Recording() {
  const lib = useLibrary();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const { mode } = useLocalSearchParams<{ mode?: "listen" | "interview" }>();
  const interviewing = mode === "interview";
  const paused = !lib.recorderState.isRecording;
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || Platform.OS !== "android" || !confirmDiscard) return;
    const handler = BackHandler.addEventListener("hardwareBackPress", () => {
      setConfirmDiscard(false);
      return true;
    });
    return () => handler.remove();
  }, [focused, confirmDiscard]);
  if (!lib.recording)
    return (
      <Screen title="Grabación">
        <Copy>No hay una grabación en curso.</Copy>
        <Button label="Volver al inicio" onPress={() => router.replace("/")} />
      </Screen>
    );
  const voice = lib.voice;
  const q = voice.query;
  if (
    lib.voice.state === "starting" ||
    lib.voice.state === "saving" ||
    lib.voice.state === "stopping" ||
    lib.voice.state === "discarding" ||
    lib.voice.state === "retry"
  )
    return (
      <Screen recordingScreen title="Grabación" hideSettings>
        <Copy>
          {lib.voice.state === "starting"
            ? "Preparando el micrófono…"
            : lib.voice.state === "retry"
              ? "El audio está pendiente de guardar."
              : voice.state === "discarding"
                ? "Cancelando la grabación…"
                : "Guardando el recuerdo…"}
        </Copy>
        {lib.voice.state === "retry" && (
          <Button
            label="Reintentar guardado"
            onPress={() => void lib.finish()}
          />
        )}
      </Screen>
    );
  const activation = voice.active && !paused && (
    <>
      {voice.wake === "armed" || voice.wake === "off" ? (
        <Button
          secondary
          icon={voice.wake === "armed" ? "mic-off" : "mic"}
          label={
            voice.wake === "armed"
              ? "Desactivar «" + wakePhrase + "»"
              : "Activar «" + wakePhrase + "»"
          }
          onPress={voice.toggle}
        />
      ) : null}
      {voice.wake === "armed" && voice.remember && (
        <>
          <Copy kind="small">
            {voice.incomplete
              ? "Origins no ha podido escuchar toda la charla."
              : "Origins puede consultar esta charla y el archivo familiar."}
          </Copy>
          <Button
            secondary
            label="Dejar de usar esta charla y borrar el texto"
            onPress={voice.disableContext}
          />
        </>
      )}
      {!!voice.wakeHelp && <Copy kind="small">{voice.wakeHelp}</Copy>}
    </>
  );
  const controls = (
    <>
      <View style={[styles.row, { alignItems: "stretch" }]}>
        <Button
          secondary
          style={{ flex: 1, paddingHorizontal: 6 }}
          disabled={lib.busy}
          label={paused ? "Continuar" : "Pausar"}
          icon={paused ? "play" : "pause"}
          onPress={() => {
            if (paused) lib.resume();
            else lib.pause();
          }}
        />
        <Button
          secondary
          label="Minimizar"
          icon="chevron-down"
          disabled={lib.busy}
          style={{ flex: 1, paddingHorizontal: 6 }}
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/")
          }
        />
      </View>
      {!!lib.markMessage && (
        <Copy
          kind="small"
          accessibilityLiveRegion="polite"
          style={{ textAlign: "center" }}
        >
          {lib.markMessage}
        </Copy>
      )}
      {lib.bookmarks.length > 0 && (
        <>
          <Button
            secondary
            label="Deshacer última marca"
            onPress={lib.undoBookmark}
          />
          <Copy kind="small" style={{ textAlign: "center" }}>
            {lib.bookmarks.length === 1
              ? "1 momento marcado"
              : lib.bookmarks.length + " momentos marcados"}
          </Copy>
        </>
      )}
      {confirmDiscard ? (
        <Card>
          <Copy kind="heading">¿Descartar la grabación?</Copy>
          <Copy>
            Se perderán el audio y las marcas de esta grabación. No podrás
            recuperarlos.
          </Copy>
          <Button
            secondary
            label="Volver a la grabación"
            disabled={lib.busy}
            onPress={() => setConfirmDiscard(false)}
          />
          <Button
            destructive
            icon="trash-2"
            label="Descartar grabación"
            loading={lib.busy}
            onPress={() => void lib.run(lib.discardRecording)}
          />
        </Card>
      ) : (
        <>
          <Button
            label="Terminar y guardar recuerdo"
            icon="check-circle"
            onPress={() => {
              void lib.run(lib.finish);
            }}
            loading={lib.busy}
          />
          <Button
            secondary
            destructive
            icon="x-circle"
            label="Cancelar grabación"
            disabled={lib.busy}
            onPress={() => setConfirmDiscard(true)}
          />
        </>
      )}
    </>
  );
  return (
    <Screen
      recordingScreen
      title={interviewing ? "Entrevista en curso" : "Grabación en curso"}
    >
      <View style={{ alignItems: "center", gap: 12 }}>
        <View style={styles.row}>
          <Badge tone={paused ? "pending" : "recording"} warm={!paused}>
            {paused ? "Grabación pausada" : "Grabando"}
          </Badge>
          <Copy kind="label">{interviewing ? "Entrevistar" : "Escuchar"}</Copy>
        </View>
        <Copy
          style={{
            fontFamily: "Newsreader",
            fontSize: 58,
            lineHeight: 72,
            color: colors.primary,
            fontVariant: ["tabular-nums"],
          }}
        >
          {formatTime(lib.recorderState.durationMillis / 1000)}
        </Copy>
        {!!lib.participantIds.length && (
          <Copy kind="small">
            Participantes ·{" "}
            {lib.data.people
              .filter((p) => lib.participantIds.includes(p.id))
              .map((p) => p.name)
              .join(", ")}
          </Copy>
        )}
        <MicrophoneWave
          level={lib.recorderState.metering}
          elapsed={lib.recorderState.durationMillis}
          paused={paused}
        />
      </View>
      {controls}
      {!interviewing && !paused && voice.active && (
        <Card>
          {q.turn === "idle" ? (
            <>
              {voice.wake === "armed" && (
                <Copy kind="heading">Di «{wakePhrase}» y haz tu pregunta</Copy>
              )}
              {!!q.notice && <Copy>{q.notice}</Copy>}
            </>
          ) : (
            <>
              <Copy kind="heading" accessibilityLiveRegion="polite">
                {q.turn === "waiting"
                  ? "Puedes seguir preguntando"
                  : q.turn === "listening"
                    ? "Escuchando pregunta…"
                    : q.turn === "processing"
                      ? "Consultando el archivo…"
                      : "Respondiendo en voz alta…"}
              </Copy>
              {q.turn === "waiting" && (
                <Copy kind="small">
                  Tienes {followSeconds} segundos. Para cerrar, di «Gracias,{" "}
                  {assistantName}».
                </Copy>
              )}
              {!!q.question && <Copy>{q.question}</Copy>}
              {q.reply && (
                <>
                  <Copy kind="label">
                    {q.reply.origin === "both"
                      ? "Conversación y archivo familiar"
                      : q.reply.origin === "recent"
                        ? "Conversación actual"
                        : q.reply.origin === "archive"
                          ? "Archivo familiar"
                          : "Asistente"}
                  </Copy>
                  <Copy>{q.reply.spoken}</Copy>
                  {!!q.reply.source && (
                    <Copy kind="small">{q.reply.source}</Copy>
                  )}
                </>
              )}
              {q.turn === "listening" && (
                <Button label="Enviar pregunta" onPress={q.submit} />
              )}
              <Button
                secondary
                label={
                  q.turn === "waiting"
                    ? "Cerrar conversación"
                    : q.turn === "speaking"
                      ? "Detener voz"
                      : "Cancelar consulta"
                }
                onPress={q.cancel}
              />
            </>
          )}
          {activation}
        </Card>
      )}
      {interviewing && (
        <Card style={{ backgroundColor: "#fff2e7", borderWidth: 0 }}>
          <Copy kind="small" style={{ color: colors.terra }}>
            PRÓXIMA PREGUNTA SUGERIDA
          </Copy>
          <Copy kind="heading">¿Qué recuerdas de aquella casa?</Copy>
          <Copy style={{ color: colors.muted }}>
            Origins espera un momento natural para preguntar, sin interrumpir.
          </Copy>
        </Card>
      )}
      <Card style={{ backgroundColor: "#eaf0e9", borderWidth: 0 }}>
        <View style={[styles.row, { alignItems: "flex-start" }]}>
          <Icon name="coffee" />
          <View style={{ flex: 1, gap: 8 }}>
            <Copy kind="label">Puedes apoyar el móvil sobre la mesa</Copy>
            <Copy style={{ color: colors.muted }}>
              No hace falta sostenerlo. Haz una pausa cuando queráis descansar o
              recordar con calma.
            </Copy>
          </View>
        </View>
      </Card>
      <Copy kind="small" style={{ textAlign: "center" }}>
        El audio se conserva en este dispositivo al terminar.
      </Copy>
    </Screen>
  );
}

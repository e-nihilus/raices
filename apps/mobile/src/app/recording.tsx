import {
  assistantName,
  followSeconds,
  recentSeconds,
} from "../lib/voice-dialogue";
import { wakePhrase } from "../lib/wake-phrase";
import { RecordingArchive } from "../components/RecordingArchive";
import { useEffect, useState } from "react";
import { BackHandler, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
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
export default function Recording() {
  const lib = useLibrary();
  const [asking, setAsking] = useState(false);
  const { mode } = useLocalSearchParams<{ mode?: "listen" | "interview" }>();
  const interviewing = mode === "interview";
  const paused = !lib.recorderState.isRecording;
  const cancel = lib.voice.query.cancel;
  useEffect(() => {
    const handler = BackHandler.addEventListener("hardwareBackPress", () => {
      cancel();
      setAsking(false);
      return true;
    });
    return () => handler.remove();
  }, [cancel]);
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
    voice.state === "starting" &&
    (voice.wake === "first" || voice.wake === "second")
  ) {
    return (
      <Screen title="Ajustar activación" hideSettings>
        <Badge warm>
          MICRÓFONO ACTIVO · {voice.wake === "first" ? "1 DE 2" : "2 DE 2"}
        </Badge>
        <Copy kind="title">
          {voice.wake === "first" ? "Di" : "Repite"} «{wakePhrase}»
        </Copy>
        <Copy>
          Habla con naturalidad y deja un segundo de silencio al terminar. La
          grabación del recuerdo empezará después del ajuste.
        </Copy>
        {!!voice.wakeHelp && <Copy>{voice.wakeHelp}</Copy>}
        <Copy kind="small">
          Las muestras se analizan aquí y no se añaden al recuerdo.
        </Copy>
        <Button
          secondary
          label="Grabar sin activación por frase"
          onPress={voice.skip}
        />
      </Screen>
    );
  }
  if (
    lib.voice.state === "starting" ||
    lib.voice.state === "saving" ||
    lib.voice.state === "stopping" ||
    lib.voice.state === "retry"
  )
    return (
      <Screen title="Grabación" hideSettings>
        <Copy>
          {lib.voice.state === "starting"
            ? "Preparando el micrófono…"
            : lib.voice.state === "retry"
              ? "El audio está pendiente de guardar."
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
  const activation = voice.handsFree && !paused && (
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
      {voice.wake === "armed" && q.turn === "idle" && (
        <>
          <Copy kind="small">
            {voice.remember
              ? "Contexto reciente activo."
              : "Contexto reciente desactivado."}{" "}
            Con permiso de todos, al preguntar por lo recién dicho se enviarán a
            ElevenLabs hasta {recentSeconds} segundos anteriores para
            transcribirlos. El fragmento temporal se conserva solo en memoria
            durante la consulta.
          </Copy>
          <Button
            secondary
            label={
              voice.remember
                ? "Desactivar contexto reciente"
                : "Permitir contexto reciente"
            }
            onPress={voice.changeRecent}
          />
        </>
      )}
      {!!voice.wakeHelp && <Copy kind="small">{voice.wakeHelp}</Copy>}
    </>
  );
  const controls = (
    <>
      <View style={styles.row}>
        <Button
          secondary
          label={paused ? "Continuar" : "Pausar"}
          icon={paused ? "play" : "pause"}
          onPress={() => {
            setAsking(false);
            if (paused) lib.resume();
            else lib.pause();
          }}
          style={{ flex: 1, paddingHorizontal: 6 }}
        />
        <Button
          secondary
          label="Hito clave"
          icon="bookmark"
          onPress={lib.bookmark}
          style={{ flex: 1, paddingHorizontal: 6 }}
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
      <Button
        label="Terminar y guardar recuerdo"
        icon="check-circle"
        onPress={() => {
          setAsking(false);
          void lib.run(lib.finish);
        }}
        loading={lib.busy}
      />
    </>
  );
  const canAsk = !interviewing && lib.pilot.text && !paused;
  if (asking && canAsk)
    return (
      <Screen key="archive" title="Grabación en curso" hideSettings>
        <Badge warm>
          ● Grabando · {formatTime(lib.recorderState.durationMillis / 1000)}
        </Badge>
        <RecordingArchive
          key={lib.user}
          close={() => {
            cancel();
            setAsking(false);
          }}
        >
          {activation}
          {controls}
        </RecordingArchive>
      </Screen>
    );
  return (
    <Screen title={interviewing ? "Entrevista en curso" : "Grabación en curso"}>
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
        {typeof lib.recorderState.metering === "number" &&
          Number.isFinite(lib.recorderState.metering) && (
            <View
              accessibilityLabel="Indicador del nivel de micrófono"
              style={{
                height: 8,
                width: "100%",
                backgroundColor: colors.line,
                borderRadius: 6,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  height: 8,
                  backgroundColor: colors.primary,
                  width: `${paused ? 0 : Math.min(100, Math.max(0, (lib.recorderState.metering + 80) * 1.25))}%`,
                }}
              />
            </View>
          )}
      </View>
      {controls}
      {canAsk && voice.handsFree && (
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
                    {q.reply.origin === "recent"
                      ? "Conversación actual"
                      : q.reply.origin === "archive"
                        ? "Archivo familiar"
                        : "Asistente"}
                  </Copy>
                  <Copy>{q.reply.spoken}</Copy>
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
      {canAsk && lib.voice.active && q.turn === "idle" && (
        <Button
          label="Preguntar por voz"
          icon="mic"
          onPress={() => {
            setAsking(true);
            lib.voice.query.ask();
          }}
        />
      )}
      {canAsk && q.turn === "idle" && (
        <Button
          label="Preguntar ahora"
          icon="message-circle"
          secondary
          onPress={() => setAsking(true)}
        />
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

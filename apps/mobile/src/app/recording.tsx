import { assistantName, followSeconds } from "../lib/voice-dialogue";
import { wakePhrase } from "../lib/wake-phrase";
import { useEffect, useState, useSyncExternalStore } from "react";
import { BackHandler, Platform, View } from "react-native";
import { router, useIsFocused } from "expo-router";
import { formatTime } from "@raices/shared";
import {
  Badge,
  Button,
  Card,
  Copy,
  Screen,
  RecordingNoticeLine,
  colors,
  styles,
} from "../components/ui";
import { NoteEditor } from "../components/RecordingNotes";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";

const waveSize = 48;

function RecordingTime() {
  const { subscribe, seconds } = useLibrary().recordingClock;
  const elapsed = useSyncExternalStore(subscribe, seconds, seconds);
  return (
    <Copy
      style={{
        fontFamily: "Newsreader",
        fontSize: 58,
        lineHeight: 72,
        color: colors.primary,
        fontVariant: ["tabular-nums"],
      }}
    >
      {formatTime(elapsed)}
    </Copy>
  );
}

function MicrophoneWave() {
  const { palette } = useDevice();
  const { subscribe, sample } = useLibrary().recordingClock;
  const {
    metering: level,
    durationMillis: elapsed,
    isRecording,
  } = useSyncExternalStore(subscribe, sample, sample);
  const paused = !isRecording;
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
  if (!samples.length && (paused || elapsed > 1000))
    return (
      <Copy kind="small">
        {paused
          ? "Micrófono en pausa"
          : "Micrófono activo · Nivel no disponible"}
      </Copy>
    );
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
              backgroundColor: sample == null ? palette.line : palette.primary,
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
  const { palette, prefs } = useDevice();
  const [allMarks, setAllMarks] = useState(false);
  const actionStyle = {
    flexGrow: 1,
    flexBasis: 136 * prefs.scale,
    paddingHorizontal: 6,
  };
  const { subscribe, running } = lib.recordingClock;
  const paused = !useSyncExternalStore(subscribe, running, running);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || Platform.OS !== "android" || !confirmDiscard) return;
    const handler = BackHandler.addEventListener("hardwareBackPress", () => {
      setConfirmDiscard(false);
      return true;
    });
    return () => handler.remove();
  }, [focused, confirmDiscard]);
  if (!focused) return null;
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
    lib.voice.state === "discarding"
  )
    return (
      <Screen recordingScreen title="Grabación" hideSettings>
        <Copy>
          {lib.voice.state === "starting"
            ? "Preparando el micrófono…"
            : voice.state === "discarding"
              ? "Cancelando la grabación…"
              : "Guardando el recuerdo…"}
        </Copy>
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
  const marks = [...lib.bookmarks].reverse();
  return (
    <Screen
      recordingScreen
      title="Grabación en curso"
      hideSettings={confirmDiscard}
    >
      <View style={{ alignItems: "center", gap: 6 }}>
        <View>
          <Badge tone={paused ? "pending" : "recording"} warm={!paused}>
            {paused ? "Grabación pausada" : "Grabando"}
          </Badge>
        </View>
        <RecordingTime />
        <MicrophoneWave />
      </View>
      {confirmDiscard ? (
        <Card>
          <Copy kind="heading">¿Descartar la grabación?</Copy>
          <Copy>
            Se perderán el audio, las notas y las marcas de esta grabación. No
            podrás recuperarlos.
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
          <View style={{ gap: 10 }}>
            <View
              style={[styles.row, { flexWrap: "wrap", alignItems: "stretch" }]}
            >
              <Button
                secondary
                style={actionStyle}
                disabled={lib.busy}
                label={paused ? "Continuar" : "Pausar"}
                icon={paused ? "play" : "pause"}
                onPress={paused ? lib.resume : lib.pause}
              />
              <Button
                secondary
                label="Minimizar"
                icon="chevron-down"
                disabled={lib.busy}
                style={actionStyle}
                onPress={() =>
                  router.canGoBack() ? router.back() : router.replace("/")
                }
              />
            </View>
            <Button
              label="Terminar y guardar recuerdo"
              icon="check-circle"
              onPress={() => void lib.run(lib.finish)}
              loading={lib.busy}
            />
            {lib.recordingQuality && (
              <RecordingNoticeLine quality={lib.recordingQuality} />
            )}
            {!!lib.markMessage && (
              <Copy
                kind="small"
                accessibilityLiveRegion="polite"
                style={{ textAlign: "center" }}
              >
                {lib.markMessage}
              </Copy>
            )}
          </View>
          {!paused && voice.active && (
            <Card>
              {q.turn === "idle" ? (
                <>
                  {voice.wake === "armed" && (
                    <Copy kind="heading">
                      Di «{wakePhrase}» y haz tu pregunta
                    </Copy>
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
          <NoteEditor />
          {marks.length > 0 && (
            <Card>
              <Copy kind="label">
                {marks.length === 1
                  ? "1 momento marcado"
                  : marks.length + " momentos marcados"}
              </Copy>
              {(allMarks ? marks : marks.slice(0, 3)).map((at) => (
                <Button
                  key={at}
                  secondary
                  icon="corner-up-left"
                  label={"Deshacer marca de " + formatTime(at)}
                  disabled={lib.busy}
                  onPress={() => lib.removeBookmark(at)}
                />
              ))}
              {marks.length > 3 && (
                <Button
                  secondary
                  expanded={allMarks}
                  label={
                    allMarks
                      ? "Mostrar las tres últimas"
                      : "Ver todas las marcas"
                  }
                  onPress={() => setAllMarks(!allMarks)}
                />
              )}
            </Card>
          )}
          {!!lib.participantIds.length && (
            <Copy kind="small">
              Participantes ·{" "}
              {lib.data.people
                .filter((p) => lib.participantIds.includes(p.id))
                .map((p) => p.name)
                .join(", ")}
            </Copy>
          )}
          <View
            style={{
              gap: 14,
              paddingTop: 18,
              borderTopWidth: 1,
              borderColor: palette.line,
            }}
          >
            <Copy kind="small" style={{ textAlign: "center" }}>
              {lib.preferences.autoSend
                ? "Al guardar, Origins intentará enviar el audio automáticamente."
                : "El audio se guarda en este dispositivo hasta que lo envíes."}
            </Copy>
            <Button
              secondary
              destructive
              icon="trash-2"
              label="Cancelar grabación"
              disabled={lib.busy}
              onPress={() => setConfirmDiscard(true)}
            />
          </View>
        </>
      )}
    </Screen>
  );
}

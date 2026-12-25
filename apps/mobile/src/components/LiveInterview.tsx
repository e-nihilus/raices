import { useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Platform } from "react-native";
import { AudioModule } from "expo-audio";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { formatTime } from "@raices/shared";
import { request } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";
import type { VoiceCommand, VoiceEvent } from "../lib/live-audio";
import { VoiceBridge } from "./VoiceBridge";
import { Badge, Button, Card, Copy, Screen } from "./ui";

const labels = {
  idle: "Una conversación contigo",
  connecting: "Conectando el micrófono…",
  listening: "Te escucho",
  thinking: "Preparando la respuesta…",
  speaking: "Origins está hablando",
  stopping: "Terminando la grabación…",
  savedLocally: "Grabación pendiente",
  saving: "Guardando tu recuerdo…",
};
type Phase = keyof typeof labels;
type Recording = { uri: string; seconds: number; mime: string };

export function LiveInterview({ onClassic }: { onClassic: () => void }) {
  const lib = useLibrary();
  const [phase, setPhase] = useState<Phase>("idle");
  const [running, setRunning] = useState(false);
  const [draft, setDraft] = useState(false);
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [question, setQuestion] = useState("");
  const [notice, setNotice] = useState("");
  const controlRef = useRef<((command: VoiceCommand) => void) | null>(null);
  const mime = useRef("");
  const pending = useRef<Recording | null>(null);
  const generation = useRef(0);
  const active =
    phase === "listening" || phase === "thinking" || phase === "speaking";
  useEffect(() => {
    void AsyncStorage.getItem("origins-interview-v1/" + lib.user)
      .then((value) => setDraft(!!value))
      .catch(() => {});
    const invalidate = () => {
      generation.current++;
    };
    return invalidate;
  }, [lib.user]);
  useEffect(() => {
    if (!running) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => true);
    const state = AppState.addEventListener("change", (next) => {
      if (next === "background")
        controlRef.current?.({
          type: "stop",
          reason: "La entrevista terminó al salir de la aplicación.",
        });
    });
    return () => {
      back.remove();
      state.remove();
    };
  }, [running]);
  useEffect(() => {
    if (!active) return;
    const start = Date.now();
    const timer = setInterval(
      () => setSeconds(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [active]);

  async function begin() {
    const attempt = ++generation.current;
    setPhase("connecting");
    setNotice("");
    setQuestion("");
    setMuted(false);
    setSeconds(0);
    try {
      if (
        Platform.OS !== "web" &&
        !(await AudioModule.requestRecordingPermissionsAsync()).granted
      )
        throw Error(
          "Permite el acceso al micrófono desde los ajustes del dispositivo.",
        );
      if (attempt === generation.current) setRunning(true);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "No se pudo acceder al micrófono.",
      );
      setPhase("idle");
    }
  }
  async function save(clip: Recording) {
    pending.current = clip;
    setPhase("saving");
    try {
      await lib.saveLiveInterview(clip.uri, clip.seconds, clip.mime);
      if (Platform.OS === "web") URL.revokeObjectURL(clip.uri);
      pending.current = null;
    } catch {
      setNotice(
        "No se pudo guardar. Comprueba el espacio disponible y reintenta sin salir.",
      );
      setPhase("savedLocally");
    }
  }
  async function receive(event: VoiceEvent) {
    switch (event.type) {
      case "offer": {
        const attempt = generation.current;
        try {
          const answer = await request<{ sdp: string }>(
            "/interview/live",
            { method: "POST", body: JSON.stringify({ sdp: event.sdp }) },
            25000,
          );
          if (attempt === generation.current)
            controlRef.current?.({ type: "answer", sdp: answer.sdp });
        } catch (error) {
          if (attempt === generation.current)
            controlRef.current?.({
              type: "stop",
              reason:
                error instanceof Error ? error.message : "No se pudo conectar.",
            });
        }
        break;
      }
      case "ready":
        mime.current = event.mime;
        setPhase("listening");
        break;
      case "question":
        setQuestion(event.text);
        break;
      case "notice":
        setNotice(event.reason);
        break;
      case "end":
        generation.current++;
        setRunning(false);
        if (event.reason) setNotice(event.reason);
        if (event.uri) {
          const clip = {
            uri: event.uri,
            seconds: event.seconds,
            mime: mime.current,
          };
          if (phase === "stopping") await save(clip);
          else {
            pending.current = clip;
            setPhase("savedLocally");
          }
        } else {
          if (event.seconds)
            setNotice(
              "No se recibió audio del micrófono. Prueba la entrevista por turnos.",
            );
          setPhase("idle");
        }
        break;
      default:
        setPhase((current) => (current === "stopping" ? current : event.type));
    }
  }
  return (
    <Screen title="Entrevista familiar" back={phase === "idle"} hideSettings>
      {running && <VoiceBridge controlRef={controlRef} onEvent={receive} />}
      <Card>
        <Badge>VOZ EN DIRECTO</Badge>
        <Copy kind="title">
          {muted && active && phase !== "speaking"
            ? "Micrófono silenciado"
            : labels[phase]}
        </Copy>
        {phase === "idle" && (
          <>
            <Copy>
              Cuéntame un recuerdo. Te haré preguntas sobre lo que me cuentes y
              puedes interrumpirme en cualquier momento.
            </Copy>
            <Copy kind="small">
              Al empezar, OpenAI recibe el audio en directo y responde con voz
              de IA. Origins guarda el sonido del micrófono al terminar. Pide
              permiso a quienes participen.
            </Copy>
            <Copy kind="small">
              Usa auriculares para evitar que se cuele mi voz. Mantén esta
              pantalla abierta. La sesión dura hasta 59 minutos.
            </Copy>
          </>
        )}
        {active && (
          <>
            <Copy>
              {formatTime(seconds)} ·{" "}
              {muted ? "Micrófono apagado" : "Grabando tu voz"}
            </Copy>
            {question !== "" && <Copy>{question}</Copy>}
          </>
        )}
        {notice !== "" && <Copy>{notice}</Copy>}
      </Card>
      {phase === "idle" && (
        <>
          <Button
            label="Empezar en directo"
            icon="mic"
            onPress={() => void begin()}
          />
          <Button
            secondary
            label={
              draft
                ? "Recuperar entrevista por turnos"
                : "Entrevista por turnos"
            }
            onPress={onClassic}
          />
        </>
      )}
      {phase === "connecting" && (
        <Button
          secondary
          label="Cancelar"
          onPress={() => {
            generation.current++;
            setRunning(false);
            setPhase("idle");
          }}
        />
      )}
      {active && (
        <>
          <Button
            secondary
            label={muted ? "Activar micrófono" : "Silenciar micrófono"}
            icon={muted ? "mic" : "mic-off"}
            onPress={() => {
              controlRef.current?.({ type: "mute", muted: !muted });
              setMuted(!muted);
            }}
          />
          <Button
            label="Terminar y guardar"
            icon="check-circle"
            onPress={() => {
              setPhase("stopping");
              controlRef.current?.({ type: "stop" });
            }}
          />
        </>
      )}
      {phase === "savedLocally" && (
        <Button
          label="Guardar lo grabado"
          onPress={() => {
            if (pending.current) void save(pending.current);
          }}
        />
      )}
    </Screen>
  );
}

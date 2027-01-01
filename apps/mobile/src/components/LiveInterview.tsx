import type { InterviewPlan } from "../lib/interview-plan";
import { RecordingNotice } from "./RecordingNotice";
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
  saving: "Guardando tu recuerdo…",
};
type Phase = keyof typeof labels;

export function LiveInterview({ onClassic, participants, plan, prepare }: { plan?: InterviewPlan; prepare: () => void; onClassic: () => void; participants: string[] }) {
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
  const ended = useRef(true);
  const stopping = useRef(false);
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
    if (!ended.current) return;
    ended.current = false;
    stopping.current = false;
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
      if (attempt !== generation.current) return;
      ended.current = true;
      setNotice(
        error instanceof Error
          ? error.message
          : "No se pudo acceder al micrófono.",
      );
      setPhase("idle");
    }
  }
  async function receive(event: VoiceEvent) {
    if (ended.current) return;
    switch (event.type) {
      case "offer": {
        const attempt = generation.current;
        try {
          const answer = await request<{ sdp: string }>(
            "/interview/live",
            { method: "POST", body: JSON.stringify({ sdp: event.sdp, questions: plan?.items.length ? plan.items.map(i => i.text) : undefined }) },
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
        ended.current = true;
        generation.current++;
        setRunning(false);
        if (event.reason) setNotice(event.reason);
        if (event.uri) {
          setPhase("saving");
          await lib.saveLiveInterview(
            event.uri,
            event.seconds,
            mime.current,
            participants,
            !stopping.current,
            plan,
          );
          setPhase("idle");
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
              de IA incluso en modo manual. Silencia el micrófono para dejar
              de enviar tu voz. Al terminar, la copia sigue tu ajuste de envío.
              Pide permiso a quienes participen.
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
          <RecordingNotice />
          {plan && <Card>
            <Copy kind="label">{lib.index.personName(plan.personId)} · {plan.items.length === 1 ? "1 pregunta" : plan.items.length + " preguntas"}</Copy>
            {plan.items.map((item, i) => <Copy key={i}>{i+1}. {item.text}</Copy>)}
            {!!plan.items.length && <Copy kind="small">En directo se envía el guion a OpenAI como guía. Por turnos, ElevenLabs lee las preguntas en orden y OpenAI puede recibirlas en el historial. No se envían las fotos.</Copy>}
          </Card>}
          {draft && plan && (
            <Copy kind="small">El borrador por turnos conserva su propio guion. Si lo recuperas, se usará la preparación del borrador.</Copy>
          )}
          <Button secondary icon="list" label={plan ? "Editar guion" : "Preparar entrevista"} onPress={prepare} />
          <Button
            label="Empezar en directo"
            icon="mic"
            onPress={() => void begin()}
          />
          <Copy kind="small">
            Por turnos, ElevenLabs lee las preguntas y transcribe cada
            respuesta. OpenAI recibe el texto de los últimos turnos.
          </Copy>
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
            ended.current = true;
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
              if (stopping.current) return;
              stopping.current = true;
              setPhase("stopping");
              controlRef.current?.({ type: "stop" });
            }}
          />
        </>
      )}
    </Screen>
  );
}

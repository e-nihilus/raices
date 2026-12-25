import { markCommand, type MarkAction } from "../lib/recording-actions";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import type { AssistantRange, Library } from "@raices/shared";
import { VoiceBridge } from "../components/VoiceBridge";
import type { VoiceCommand, VoiceEvent } from "../lib/live-audio";
import type { ListenEvent, WakeState } from "../lib/listen-audio";
import { apiUrl, request } from "../lib/api";
import { respond, voiceIntent, type Dialogue } from "../lib/voice-dialogue";

type Clip = {
  uri: string;
  seconds: number;
  mime: string;
  ranges: AssistantRange[];
};
type State = "off" | "stopping" | "starting" | "recording" | "saving" | "retry";
type Turn = "waiting" | "idle" | "listening" | "processing" | "speaking";

export function useListenVoice(
  library: Library,
  user: string | null,
  persist: (clip: Clip) => Promise<void>,
  error: (msg: string) => void,
  release: () => void,
  bookmark: (action: MarkAction, at: number) => string,
) {
  const [state, setState] = useState<State>("off");
  const [turn, setTurn] = useState<Turn>("idle");
  const [handsFree, setHandsFree] = useState(false);
  const [wake, setWake] = useState<WakeState>("off");
  const [wakeHelp, setWakeHelp] = useState("");
  const [remember, setRemember] = useState(false);
  const consent = useRef(false);
  const [reply, setReply] = useState<Dialogue>();
  const context = useRef<Dialogue | undefined>(undefined);
  const recentRequest = useRef<{ ticket: number; query: string } | null>(null);
  const [question, setQuestion] = useState("");
  const controlRef = useRef<((c: VoiceCommand) => void) | null>(null);
  const clearDialogue = useCallback(() => {
    context.current = undefined;
    recentRequest.current = null;
    setReply(undefined);
    setQuestion("");
  }, []);
  function allowRecent(enabled: boolean) {
    consent.current = enabled;
    setRemember(enabled);
    controlRef.current?.({ type: "remember", enabled });
  }
  const [notice, setNotice] = useState("");
  const [status, setStatus] = useState({
    durationMillis: 0,
    isRecording: false,
    metering: -80,
  });
  const owner = useRef(user);
  const mime = useRef("");
  const ranges = useRef<AssistantRange[]>([]);
  const pending = useRef<Clip | null>(null);
  const generation = useRef(0);
  const saving = useRef(false);
  const mounted =
    state === "starting" || state === "recording" || state === "stopping";
  const cancel = useCallback(() => {
    generation.current++;
    controlRef.current?.({ type: "cancel" });
    setTurn("idle");
    clearDialogue();
    setNotice("");
  }, [clearDialogue]);
  useEffect(() => {
    if (owner.current !== user) {
      owner.current = user;
      cancel();
      pending.current = null;
      release();
      setState("off");
    }
  }, [user, release, cancel]);
  useEffect(() => {
    if (!mounted) return;
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active") cancel();
      controlRef.current?.({ type: "foreground", enabled: next === "active" });
    });
    return () => sub.remove();
  }, [mounted, cancel]);
  function start(automatic = false) {
    allowRecent(false);
    setHandsFree(automatic);
    setWake("off");
    setWakeHelp("");
    owner.current = user;
    ranges.current = [];
    pending.current = null;
    setStatus({ durationMillis: 0, isRecording: false, metering: -80 });
    cancel();
    setState("starting");
  }
  async function save(clip: Clip) {
    if (saving.current || owner.current !== user) return;
    saving.current = true;
    pending.current = clip;
    setState("saving");
    try {
      await persist(clip);
      if (Platform.OS === "web") URL.revokeObjectURL(clip.uri);
      pending.current = null;
      setState("off");
    } catch {
      setState("retry");
      error("No se pudo guardar. Libera espacio y reintenta sin salir.");
    } finally {
      saving.current = false;
    }
  }
  function event(e: VoiceEvent) {
    if (owner.current !== user) return;
    if (e.type === "ready") {
      mime.current = e.mime;
      setState("recording");
      setStatus({ durationMillis: 0, isRecording: true, metering: -80 });
    }
    if (e.type === "notice") error(e.reason);
    if (e.type === "end") {
      clearDialogue();
      allowRecent(false);
      generation.current++;
      if (!e.uri) {
        release();
        setState("off");
        error(e.reason || "No se recibió audio del micrófono.");
        return;
      }
      void save({
        uri: e.uri,
        seconds: e.seconds,
        mime: mime.current,
        ranges: ranges.current,
      });
    }
  }
  async function listen(e: ListenEvent) {
    if (owner.current !== user) return;
    if (e.type === "wake") {
      setWake(e.state);
      setWakeHelp(e.reason || "");
    } else if (e.type === "clock") {
      setStatus({
        durationMillis: e.ms,
        isRecording: !e.paused,
        metering: e.level,
      });
    } else if (e.type === "ranges") ranges.current = e.ranges;
    else if (e.type === "turn") {
      if (e.state === "idle") {
        generation.current++;
        if (handsFree) clearDialogue();
        else context.current = undefined;
      }
      if (e.state === "listening") {
        setReply(undefined);
        setQuestion("");
        setNotice("");
      }
      setTurn(e.state);
      if (e.reason) setNotice(e.reason);
    } else {
      const current = ++generation.current;
      const valid = () =>
        current === generation.current && owner.current === user;
      try {
        const pendingRecent = recentRequest.current;
        if (
          e.recent &&
          (!consent.current || pendingRecent?.ticket !== e.ticket)
        )
          return;
        let text = "";
        if (e.audio) {
          const body = new FormData();
          body.append("audio", e.audio);
          body.append("mime", e.mime);
          const result = await request<{ text: string }>(
            "/archive/voice/question",
            { method: "POST", body },
            35000,
          );
          if (!valid()) return;
          text = result.text.trim();
        }
        let answer: Dialogue;
        if (e.recent && pendingRecent) {
          if (!consent.current) return;
          recentRequest.current = null;
          answer = respond(library, pendingRecent.query, undefined, text);
        } else {
          if (!text)
            throw Error("No se entendió la pregunta. Inténtalo otra vez.");
          const command = markCommand(text);
          const intent = voiceIntent(text, !!e.follow);
          if (command && e.requestedAt !== undefined) {
            answer = {
              query: text,
              spoken: bookmark(command, e.requestedAt),
              origin: "guide",
            };
          } else {
            if (intent.kind !== "ask") {
              clearDialogue();
              controlRef.current?.({
                type: "dismiss",
                keep: intent.kind === "conversation",
              });
              return;
            }
            if (!e.follow || intent.restart) clearDialogue();
            if (intent.restart) controlRef.current?.({ type: "forgetPrior" });
            const previous = context.current;
            if (
              intent.recent &&
              consent.current &&
              !previous?.recent &&
              !intent.restart
            ) {
              recentRequest.current = { ticket: e.ticket, query: intent.query };
              setQuestion(intent.query);
              controlRef.current?.({ type: "recent", ticket: e.ticket });
              return;
            }
            answer = respond(
              library,
              intent.query,
              previous,
              consent.current
                ? intent.restart
                  ? ""
                  : previous?.recent
                : undefined,
            );
          }
        }
        context.current = answer;
        setReply(answer);
        setQuestion(answer.query);
        const spoken = answer.spoken;
        const { speechUrl } = await request<{ speechUrl: string }>(
          "/archive/voice/read",
          {
            method: "POST",
            body: JSON.stringify({
              text:
                spoken.length > 500
                  ? "Consulta las respuestas y sus fuentes en pantalla."
                  : spoken,
            }),
          },
          35000,
        );
        if (valid())
          controlRef.current?.({ type: "play", url: apiUrl + speechUrl });
      } catch (cause) {
        if (!valid()) return;
        controlRef.current?.({ type: "resetTurn" });
        setTurn("idle");
        setNotice(
          cause instanceof Error
            ? cause.message
            : "No se pudo responder. La grabación continúa.",
        );
      }
    }
  }
  return {
    active: state !== "off",
    wake,
    wakeHelp,
    handsFree,
    remember,
    changeRecent: () => {
      cancel();
      allowRecent(!consent.current);
    },
    skip: () => controlRef.current?.({ type: "skip" }),
    toggle: () => {
      cancel();
      allowRecent(false);
      controlRef.current?.({ type: "wake", enabled: wake !== "armed" });
    },
    state,
    status,
    bridge: mounted ? (
      <VoiceBridge
        listening
        handsFree={handsFree}
        controlRef={controlRef}
        onEvent={event}
        onListen={listen}
      />
    ) : null,
    start,
    pause: () => {
      cancel();
      controlRef.current?.({ type: "pause" });
    },
    resume: () => controlRef.current?.({ type: "resume" }),
    finish: () => {
      if (pending.current) return save(pending.current);
      cancel();
      setState("stopping");
      controlRef.current?.({ type: "stop" });
    },
    query: {
      reply,
      turn,
      notice,
      question,
      cancel,
      ask: () => {
        setNotice("");
        setQuestion("");
        controlRef.current?.({ type: "ask" });
      },
      submit: () => controlRef.current?.({ type: "submit" }),
    },
  };
}

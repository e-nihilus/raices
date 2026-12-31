import { SessionTranscript, type Passage } from "../lib/session-transcript";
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
type State =
  | "off"
  | "discarding"
  | "stopping"
  | "starting"
  | "recording"
  | "saving"
  | "retry";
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
  const [wake, setWake] = useState<WakeState>("off");
  const [wakeHelp, setWakeHelp] = useState("");
  const [remember, setRemember] = useState(false);
  const memory = useRef<SessionTranscript | null>(null);
  const [incomplete, setIncomplete] = useState(false);
  useEffect(() => () => memory.current?.clear(), []);
  const [reply, setReply] = useState<Dialogue>();
  const context = useRef<Dialogue | undefined>(undefined);
  const [question, setQuestion] = useState("");
  const controlRef = useRef<((c: VoiceCommand) => void) | null>(null);
  const clearDialogue = useCallback(() => {
    context.current = undefined;
    setReply(undefined);
    setQuestion("");
  }, []);
  const disableMemory = useCallback(() => {
    memory.current?.clear();
    memory.current = null;
    setRemember(false);
    setIncomplete(false);
    controlRef.current?.({ type: "remember", enabled: false });
  }, []);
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
  const onDiscard = useRef<((uri?: string) => void) | null>(null);
  const mounted =
    state === "starting" ||
    state === "recording" ||
    state === "stopping" ||
    state === "discarding";
  const cancel = useCallback(() => {
    generation.current++;
    controlRef.current?.({ type: "cancel" });
    setTurn("idle");
    clearDialogue();
    setNotice("");
  }, [clearDialogue]);
  useEffect(() => {
    if (owner.current !== user) {
      disableMemory();
      onDiscard.current = null;
      owner.current = user;
      cancel();
      pending.current = null;
      release();
      setState("off");
    }
  }, [user, release, cancel, disableMemory]);
  useEffect(() => {
    if (!mounted) return;
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active") cancel();
      controlRef.current?.({ type: "foreground", enabled: next === "active" });
    });
    return () => sub.remove();
  }, [mounted, cancel]);
  function start(session: boolean) {
    disableMemory();
    if (session) {
      memory.current = new SessionTranscript();
      setRemember(true);
    }
    setWake("off");
    setWakeHelp("");
    onDiscard.current = null;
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
      if (memory.current)
        controlRef.current?.({ type: "remember", enabled: true });
      mime.current = e.mime;
      setState("recording");
      setStatus({ durationMillis: 0, isRecording: true, metering: -80 });
    }
    if (e.type === "notice") error(e.reason);
    if (e.type === "end") {
      clearDialogue();
      disableMemory();
      generation.current++;
      if (onDiscard.current) {
        const discard = onDiscard.current;
        onDiscard.current = null;
        setState("off");
        discard(e.uri);
        return;
      }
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
      if (e.state === "unavailable" || e.state === "off") disableMemory();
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
        clearDialogue();
      }
      if (e.state === "listening") {
        setReply(undefined);
        setQuestion("");
        setNotice("");
      }
      setTurn(e.state);
      if (e.reason) setNotice(e.reason);
    } else if (e.contextAt !== undefined) {
      const session = memory.current;
      if (!session) return;
      await session.append(e.contextAt, async (signal) => {
        if (e.missed || !e.audio) throw Error();
        const body = new FormData();
        body.append("audio", e.audio);
        body.append("mime", e.mime);
        body.append("context", "session");
        const result = await request<{ segments: Passage[] }>(
          "/archive/voice/question",
          { method: "POST", body, signal },
          35000,
        );
        return result.segments;
      });
      if (memory.current === session) setIncomplete(session.incomplete);
    } else {
      const current = ++generation.current;
      const valid = () =>
        current === generation.current && owner.current === user;
      try {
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
            if (intent.kind === "conversation" && e.requestedAt !== undefined) {
              const start = e.requestedAt;
              await memory.current?.append(start, async () => [
                { start: 0, end: 0, text },
              ]);
              if (!valid()) return;
            }
            clearDialogue();
            controlRef.current?.({
              type: "dismiss",
              keep: intent.kind === "conversation",
            });
            return;
          }
          if (!e.follow || intent.restart) clearDialogue();
          const session = memory.current;
          const passages = await session?.read();
          if (!valid() || memory.current !== session) return;
          answer = respond(
            library,
            intent.query,
            context.current,
            passages,
            session?.incomplete,
            e.requestedAt,
          );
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
  function stop() {
    disableMemory();
    cancel();
    setState(onDiscard.current ? "discarding" : "stopping");
    controlRef.current?.({ type: "stop" });
  }
  return {
    active: state !== "off",
    wake,
    wakeHelp,
    remember,
    incomplete,
    disableContext: () => {
      cancel();
      disableMemory();
    },
    toggle: () => {
      cancel();
      disableMemory();
      controlRef.current?.({ type: "wake", enabled: wake !== "armed" });
    },
    state,
    status,
    bridge: mounted ? (
      <VoiceBridge
        listening
        controlRef={controlRef}
        onEvent={event}
        onListen={listen}
      />
    ) : null,
    start,
    pause: () => {
      generation.current++;
      clearDialogue();
      controlRef.current?.({ type: "pause" });
    },
    resume: () => controlRef.current?.({ type: "resume" }),
    discard: (done: (uri?: string) => void) => {
      if (state !== "recording" || onDiscard.current) return;
      onDiscard.current = done;
      stop();
    },
    finish: () => {
      if (pending.current) return save(pending.current);
      stop();
    },
    query: {
      reply,
      turn,
      notice,
      question,
      cancel,
      submit: () => controlRef.current?.({ type: "submit" }),
    },
  };
}

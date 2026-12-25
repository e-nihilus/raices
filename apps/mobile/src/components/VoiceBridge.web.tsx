import { handsFreeDocument, listenDocument } from "../lib/listen-audio";
import { useLayoutEffect, useRef } from "react";
import { liveDocument, type VoiceProps } from "../lib/live-audio";

export function VoiceBridge({
  controlRef,
  onEvent,
  listening,
  handsFree,
  onListen,
}: VoiceProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const listener = useRef(onEvent);
  const extra = useRef(onListen);
  useLayoutEffect(() => {
    extra.current = onListen;
    listener.current = onEvent;
  }, [onEvent, onListen]);
  useLayoutEffect(() => {
    const source = frame.current?.contentWindow;
    const chunks: Blob[] = [];
    let mime = "";
    controlRef.current = (command) =>
      source?.postMessage(command, location.origin);
    function receive(event: MessageEvent) {
      if (event.source !== source || event.origin !== location.origin) return;
      const message = event.data;
      if (message.type === "chunk") {
        chunks.push(message.blob);
        return;
      }
      if (message.type === "ready") mime = message.mime;
      if (message.type === "end" && chunks.length)
        message.uri = URL.createObjectURL(new Blob(chunks, { type: mime }));
      if (["turn", "ranges", "clock", "clip", "wake"].includes(message.type))
        extra.current?.(message);
      else listener.current(message);
    }
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("message", receive);
      controlRef.current = null;
    };
  }, [controlRef]);
  return (
    <iframe
      ref={frame}
      title="Audio de la conversación"
      allow="microphone; autoplay"
      srcDoc={
        handsFree
          ? handsFreeDocument
          : listening
            ? listenDocument
            : liveDocument
      }
      style={{ position: "absolute", width: 1, height: 1, border: 0 }}
    />
  );
}

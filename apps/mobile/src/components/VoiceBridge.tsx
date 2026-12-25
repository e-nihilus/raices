import { handsFreeDocument, listenDocument } from "../lib/listen-audio";
import { useRef, useEffect } from "react";
import { WebView } from "react-native-webview";
import { File, Paths } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { toByteArray } from "base64-js";
import { liveDocument, type VoiceProps } from "../lib/live-audio";
import { apiUrl } from "../lib/api";

const wakeSource = { html: handsFreeDocument, baseUrl: apiUrl + "/" };
const listenSource = { html: listenDocument, baseUrl: apiUrl + "/" };
const source = { html: liveDocument, baseUrl: apiUrl + "/" };
export function VoiceBridge({
  controlRef,
  onEvent,
  listening,
  handsFree,
  onListen,
}: VoiceProps) {
  const view = useRef<WebView>(null);
  const file = useRef<File | null>(null);
  const handle = useRef<ReturnType<File["open"]> | null>(null);
  useEffect(() => {
    controlRef.current = (command) =>
      view.current?.injectJavaScript(
        "window.command(" + JSON.stringify(command) + ");true;",
      );
    return () => {
      controlRef.current = null;
      handle.current?.close();
    };
  }, [controlRef]);
  function receive(raw: string) {
    const event = JSON.parse(raw);
    if (event.type === "ready") {
      try {
        file.current = new File(
          Paths.cache,
          randomUUID() + (event.mime === "audio/webm" ? ".webm" : ".m4a"),
        );
        file.current.create();
        handle.current = file.current.open();
      } catch {
        controlRef.current?.({
          type: "stop",
          reason: "No se pudo crear el archivo de audio.",
        });
        return;
      }
    }
    if (event.type === "chunk") {
      try {
        handle.current?.writeBytes(toByteArray(event.data));
      } catch {
        controlRef.current?.({
          type: "stop",
          reason: "No hay espacio para seguir grabando.",
        });
      }
      return;
    }
    if (event.type === "end") {
      handle.current?.close();
      handle.current = null;
      if (file.current?.size) event.uri = file.current.uri;
    }
    if (["turn", "ranges", "clock", "clip", "wake"].includes(event.type))
      onListen?.(event);
    else onEvent(event);
  }
  return (
    <WebView
      ref={view}
      source={handsFree ? wakeSource : listening ? listenSource : source}
      originWhitelist={["*"]}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
      containerStyle={{ position: "absolute", height: 1, width: 1 }}
      onMessage={(e) => receive(e.nativeEvent.data)}
      onError={() =>
        receive(
          JSON.stringify({
            type: "end",
            seconds: 0,
            reason: "No se pudo abrir la conexión de voz.",
          }),
        )
      }
    />
  );
}

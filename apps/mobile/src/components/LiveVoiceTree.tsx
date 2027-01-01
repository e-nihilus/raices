import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigation } from "expo-router";
import { AppState, View } from "react-native";
import { formatTime, type VoiceDraft, type Person } from "@raices/shared";
import { request } from "../lib/api";
import { useLiveMic } from "../lib/live-mic";
import { liveScribe } from "../lib/live-scribe";
import { liveProjection, liveUpdates } from "../lib/live-tree";
import { useLibrary } from "../state/LibraryProvider";
import { useTreeError } from "../state/useTreeError";
import { Badge, Button, Card, Copy, colors, styles } from "./ui";
import { FamilyTreeMap } from "./FamilyTreeMap";

type Phase = "ready" | "connecting" | "listening" | "finishing";
export function LiveVoiceTree({
  speaker,
  finish,
  cancel,
}: {
  speaker: Person;
  finish: (text: string, interrupted: boolean) => void;
  cancel: () => void;
}) {
  const { data, index } = useLibrary();
  const navigation = useNavigation();
  const [phase, setPhase] = useState<Phase>("ready");
  const [seconds, setSeconds] = useState(0);
  const [draft, setDraft] = useState<VoiceDraft | null>(null);
  const [caption, setCaption] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useTreeError();
  const [focus, setFocus] = useState("");
  const session = useRef<{
    dispose: () => void;
    stop: () => void;
    interrupt: () => void;
    audio: (
      data: Int16Array | Float32Array,
      rate: number,
      channels: number,
    ) => void;
  } | null>(null);
  const mic = useLiveMic((...args) => session.current?.audio(...args));
  const tree = useMemo(
    () => liveProjection(data.people, data.relationships || [], draft),
    [data.people, data.relationships, draft],
  );
  const count = tree.relationships.length - (data.relationships?.length || 0);
  useEffect(() => {
    const blur = navigation.addListener("blur", () =>
      session.current?.interrupt(),
    );
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") session.current?.interrupt();
    });
    return () => {
      blur();
      sub.remove();
      session.current?.dispose();
    };
  }, [navigation]);
  async function begin() {
    if (session.current) return;
    setPhase("connecting");
    setError("");
    setCaption("");
    setDraft(null);
    setStatus("");
    setSeconds(0);
    let closed = false,
      stopping = false,
      transcript = "",
      lastBuffer = Date.now();
    let stream: ReturnType<typeof liveScribe> | undefined;
    let ticker: ReturnType<typeof setInterval> | undefined;
    const updates = liveUpdates(
      async (text) => {
        setStatus("Actualizando árbol…");
        return request<VoiceDraft>(
          "/family/voice/preview",
          {
            method: "POST",
            body: JSON.stringify({ speaker: speaker.id, text, live: true }),
          },
          18000,
        );
      },
      (result) => {
        setDraft(result);
        setStatus(result.question || result.warnings[0] || "");
      },
      () =>
        setStatus("No se pudo actualizar este tramo. Seguiré con el próximo."),
    );
    function release() {
      try {
        mic.stop();
      } catch {
        /* native stream already released */
      }
    }
    function dispose() {
      if (closed) return;
      closed = true;
      session.current = null;
      clearInterval(ticker);
      updates.stop();
      stream?.cancel();
      release();
    }
    function fail(message: string | Error) {
      if (closed) return;
      dispose();
      if (transcript) finish(transcript, true);
      else {
        setPhase("ready");
        setError(message);
      }
    }
    function stop() {
      if (closed || stopping || !stream) return;
      stopping = true;
      clearInterval(ticker);
      updates.stop();
      setPhase("finishing");
      release();
      stream.finish();
    }
    session.current = {
      dispose,
      stop,
      interrupt: () =>
        fail("El directo se interrumpió. Puedes volver a iniciarlo."),
      audio: (data, rate, channels) => {
        if (stopping || closed) return;
        lastBuffer = Date.now();
        try {
          stream?.push(data, rate, channels);
        } catch {
          fail(
            "Este micrófono no admite captura en directo. Usa el dictado por grabación.",
          );
        }
      },
    };
    try {
      await mic.prepare();
      if (closed) return;
      const { token } = await request<{ token: string }>(
        "/family/voice/live-token",
        { method: "POST" },
        15000,
      );
      if (closed) return;
      stream = liveScribe(token, {
        ready: async () => {
          try {
            await mic.start();
            if (closed) {
              release();
              return;
            }
            setPhase("listening");
            const start = Date.now();
            lastBuffer = start;
            ticker = setInterval(() => {
              const elapsed = Math.floor((Date.now() - start) / 1000);
              setSeconds(elapsed);
              if (Date.now() - lastBuffer > 6000)
                fail("El micrófono dejó de enviar audio.");
              else if (elapsed >= 300) stop();
            }, 1000);
          } catch {
            fail(
              "No se pudo iniciar el micrófono. Prueba la grabación normal.",
            );
          }
        },
        text: (confirmed, partial) => {
          transcript = [confirmed, partial].filter(Boolean).join(" ");
          setCaption(transcript);
          if (transcript.length >= 11500) {
            stop();
            return;
          }
          if (
            !stopping &&
            transcript &&
            (!partial || partial.split(/\s+/).length >= 4)
          )
            updates.update(transcript);
        },
        end: (text, interrupted) => {
          if (closed) return;
          if (!text)
            return fail(
              interrupted
                ? "Se cortó la conexión. Vuelve a empezar o usa el dictado por grabación."
                : "No se detectó voz. Vuelve a intentarlo.",
            );
          dispose();
          finish(text, interrupted || text.length > 12000);
        },
      });
    } catch (e) {
      fail(e instanceof Error ? e : "No se pudo iniciar el directo.");
    }
  }
  const active = phase === "listening" || phase === "finishing";
  return (
    <>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Badge warm={active}>
          {phase === "listening"
            ? "EN DIRECTO · " + formatTime(seconds)
            : phase === "connecting"
              ? "CONECTANDO…"
              : phase === "finishing"
                ? "TERMINANDO…"
                : "ÁRBOL EN DIRECTO"}
        </Badge>
        <Copy kind="small">Sin guardar</Copy>
      </View>
      {!active ? (
        <Button
          icon="mic"
          loading={phase === "connecting"}
          label="Empezar directo"
          onPress={() => void begin()}
        />
      ) : (
        <Button
          icon="square"
          disabled={phase === "finishing"}
          label={
            phase === "finishing"
              ? "Recogiendo la última frase…"
              : "Terminar y revisar"
          }
          onPress={() => session.current?.stop()}
        />
      )}
      <FamilyTreeMap
        people={tree.people}
        relationships={tree.relationships}
        previewIds={tree.added}
        liveIds={tree.touched}
        referencePersonId={speaker.id}
        onOpenPerson={setFocus}
      />
      {focus && <Copy>{index.personName(focus) ?? tree.people.find((p) => p.id === focus)?.name}</Copy>}
      <Card>
        {active ? (
          <>
            <Copy kind="label">
              {tree.added.size}{" "}
              {tree.added.size === 1 ? "ficha nueva" : "fichas nuevas"} ·{" "}
              {count} {count === 1 ? "vínculo" : "vínculos"}
              {tree.pending > 0
                ? " · " +
                  tree.pending +
                  (tree.pending === 1 ? " pendiente" : " pendientes")
                : ""}
            </Copy>
            <Copy numberOfLines={4}>
              {caption.length > 210
                ? "…" + caption.slice(-210)
                : caption ||
                  "Habla con naturalidad. Haz una pausa entre familiares."}
            </Copy>
            {!!status && <Copy kind="small">{status}</Copy>}
            <Copy kind="small">
              Verde para nuevas fichas y azul para las existentes que se
              conectan. Puedes rectificar en voz alta. Revisaremos el dictado
              completo al terminar.
            </Copy>
          </>
        ) : (
          <>
            <Copy kind="heading">Habla como {index.personName(speaker.id)}</Copy>
            <Copy>
              Prueba con «Mi madre se llama Ana». Cuando veas el cambio, sigue
              con otra relación o corrígela con tu voz.
            </Copy>
            <Copy kind="small">
              Hasta 5 minutos. ElevenLabs recibe el audio en directo y OpenAI
              interpreta el dictado con tu árbol. Solo se guardará lo que
              confirmes al final.
            </Copy>
          </>
        )}
        {!!error && <Copy style={{ color: colors.error }}>{error}</Copy>}
        <Button
          secondary
          label={active ? "Descartar directo" : "Volver al dictado"}
          onPress={() => {
            session.current?.dispose();
            cancel();
          }}
        />
      </Card>
    </>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { useFocusEffect } from "expo-router";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { request } from "../lib/api";
import { removeAudio } from "../lib/audio-files";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Card, Copy } from "./ui";

type Status = {
  available: boolean;
  personId: string | null;
  compatible: boolean;
};
const path = "/profile/voice";
async function discard(uri: string | null) {
  if (!uri) return;
  if (Platform.OS === "web") URL.revokeObjectURL(uri);
  else await removeAudio(uri).catch(() => {});
}
export function VoiceProfile() {
  const { data, recording } = useLibrary();
  const person = data.people.find((p) => p.id === data.referencePersonId);
  const [status, setStatus] = useState<Status>();
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState<
    "idle" | "consent" | "record" | "delete" | "busy"
  >("idle");
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const active = useRef(false);
  const consentPerson = useRef<string | null>(null);
  const focused = useRef(false);
  const registered = data.people.find((p) => p.id === status?.personId);
  useFocusEffect(
    useCallback(() => {
      let current = true;
      focused.current = true;
      request<Status>(path)
        .then((value) => {
          if (current) setStatus(value);
        })
        .catch(() => {
          if (current) setMessage("No se pudo consultar la huella de voz.");
        });
      return () => {
        current = false;
        focused.current = false;
        if (active.current) {
          active.current = false;
          void recorder
            .stop()
            .then(() => discard(recorder.uri))
            .catch(() => {})
            .finally(() => setAudioModeAsync({ allowsRecording: false }));
        }
        setMode("idle");
      };
    }, [recorder]),
  );

  async function start() {
    setMode("busy");
    setMessage("");
    try {
      if (!person) throw Error("Elige primero tu ficha.");
      consentPerson.current = person.id;
      if (recording) throw Error("Termina antes la grabación en curso.");
      if (!(await AudioModule.requestRecordingPermissionsAsync()).granted)
        throw Error("Permite el acceso al micrófono para registrar tu voz.");
      if (!focused.current) return;
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      if (!focused.current) {
        await setAudioModeAsync({ allowsRecording: false });
        return;
      }
      recorder.record();
      active.current = true;
      setMode("record");
    } catch (error) {
      if (!recording)
        await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      setMessage(
        error instanceof Error
          ? error.message
          : "No se pudo abrir el micrófono.",
      );
      setMode("idle");
    }
  }
  const finish = useCallback(
    async (save: boolean) => {
      if (!active.current) return;
      active.current = false;
      setMode("busy");
      let uri: string | null = null;
      try {
        await recorder.stop();
        uri = recorder.uri;
        await setAudioModeAsync({ allowsRecording: false });
        if (!save || !focused.current || !consentPerson.current) return;
        if (!uri) throw Error("No se pudo leer la muestra.");
        const body = new FormData();
        body.append("personId", consentPerson.current);
        body.append("consent", "owner");
        if (Platform.OS === "web")
          body.append("audio", await (await fetch(uri)).blob(), "voz.webm");
        else
          body.append("audio", {
            uri,
            name: "voz.m4a",
            type: "audio/mp4",
          } as unknown as Blob);
        setStatus(await request<Status>(path, { method: "POST", body }));
        setMessage(
          "Huella guardada. Puedes corregir el hablante en cada recuerdo.",
        );
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "No se pudo guardar la huella.",
        );
      } finally {
        await discard(uri);
        setMode("idle");
      }
    },
    [recorder],
  );
  useEffect(() => {
    if (mode !== "record") return;
    const timer = setTimeout(() => void finish(true), 30000);
    return () => clearTimeout(timer);
  }, [finish, mode]);
  async function erase() {
    setMode("busy");
    try {
      await request(path, { method: "DELETE" });
      setStatus((old) => old && { ...old, personId: null });
      setMessage("Huella eliminada.");
    } catch {
      setMessage("No se pudo eliminar la huella. Vuelve a intentarlo.");
    } finally {
      setMode("idle");
    }
  }
  return (
    <Card>
      <Copy kind="heading">Mi voz</Copy>
      {status?.personId && (
        <Copy>
          Huella vinculada a {registered?.name ?? "una ficha anterior"}.
        </Copy>
      )}
      {status && !status.available && (
        <Copy kind="small">
          El reconocimiento de voz no está disponible en este servidor.
        </Copy>
      )}
      {status?.available && !status.compatible && (
        <Copy>Graba otra muestra para actualizar tu huella.</Copy>
      )}
      {status?.available && !person && (
        <Copy>
          Para registrar tu voz, elige tu ficha en «Mi lugar en el árbol».
        </Copy>
      )}
      {mode === "idle" && status?.available && person && (
        <>
          <Copy kind="small">
            Origins puede identificarte en los nuevos audios que subas. Si hay
            dudas, el hablante quedará sin asignar.
          </Copy>
          <Button
            secondary
            icon="mic"
            label={
              status.personId ? "Reemplazar mi huella" : "Registrar mi voz"
            }
            onPress={() => {
              setMessage("");
              setMode("consent");
            }}
          />
        </>
      )}
      {mode === "idle" && status?.personId && (
        <Button
          destructive
          secondary
          icon="trash-2"
          label="Eliminar huella"
          onPress={() => {
            setMessage("");
            setMode("delete");
          }}
        />
      )}
      {mode === "consent" && (
        <Copy>
          Confirmo que soy {person?.name} y autorizo a Origins a guardar mi
          huella cifrada para reconocerme en grabaciones enviadas. El servidor
          de Origins procesa y elimina la muestra. Este permiso es independiente
          del de IA. Puedo eliminar la huella aquí. Las identificaciones
          anteriores se mantienen.
        </Copy>
      )}
      {(mode === "consent" || mode === "record") && (
        <>
          <Copy kind="small">
            Lee en voz alta, a solas y sin música, durante 15 a 30 segundos. A
            los 30 segundos se guardará automáticamente.
          </Copy>
          <Copy>
            «Me gusta recordar los momentos que he vivido con mi familia. A
            veces basta una fotografía o el olor de una comida para volver a la
            casa de mi infancia. Hoy quiero guardar esas historias para que las
            personas que vengan después puedan conocerlas y compartirlas.»
          </Copy>
          {mode === "consent" ? (
            <Button
              icon="mic"
              label="Acepto y empiezo a grabar"
              onPress={() => void start()}
              disabled={recording || !person}
            />
          ) : (
            <Button
              icon="square"
              label={`Guardar muestra · ${Math.floor(state.durationMillis / 1000)} s`}
              disabled={state.durationMillis < 15000}
              onPress={() => void finish(true)}
            />
          )}
        </>
      )}
      {mode === "delete" && (
        <>
          <Copy>
            Se dejará de reconocer tu voz. Los recuerdos ya identificados
            conservarán sus asignaciones.
          </Copy>
          <Button
            destructive
            label="Confirmar eliminación"
            onPress={() => void erase()}
          />
        </>
      )}
      {mode === "busy" && <Copy>Procesando…</Copy>}
      {mode !== "idle" && mode !== "busy" && (
        <Button
          secondary
          label="Cancelar"
          onPress={() =>
            mode === "record" ? void finish(false) : setMode("idle")
          }
        />
      )}
      {!!message && <Copy accessibilityLiveRegion="polite">{message}</Copy>}
    </Card>
  );
}

import { formatTime, voiceTurnLimit } from "@raices/shared";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { View } from "react-native";
import { LiveVoiceTree } from "../components/LiveVoiceTree";
import { PersonPicker } from "../components/PersonalSettings";
import {
  Badge,
  Button,
  Card,
  Copy,
  Screen,
  Field as TextInput,
  colors,
  styles,
} from "../components/ui";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";
import { useTreeError } from "../state/useTreeError";

import { VoicePreview } from "../components/VoicePreview";
import { useVoiceChanges } from "../state/useVoiceChanges";
import { useVoiceDialogue } from "../state/useVoiceDialogue";
import { useVoiceDictation } from "../state/useVoiceDictation";
export default function VoiceTree() {
  const { recording } = useLibrary();
  if (recording)
    return (
      <Screen back title="Editar con voz">
        <Copy>Termina la grabación antes de editar el árbol con voz.</Copy>
      </Screen>
    );
  return <VoiceTreeEditor />;
}
function VoiceTreeEditor() {
  const { palette } = useDevice();
  const lib = useLibrary();
  const { people, referencePersonId } = lib.data;
  const [live, setLive] = useState(false);
  const [chosenSpeaker, setSpeaker] = useState<string>();
  const speaker = chosenSpeaker ?? referencePersonId ?? "";
  const [busy, setBusy] = useState("");
  const [error, setError] = useTreeError();
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const person = lib.index.people.get(speaker);
  const speakerName = lib.index.personName(speaker);
  const run = async (label: string, work: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setError("");
    setBusy(label);
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e : "No se pudo completar la operación.");
    } finally {
      lock.current = false;
      setBusy("");
    }
  };

  const { latest, confirmUndo, setConfirmUndo, apply, undo } = useVoiceChanges(
    run,
    setError,
    setNotice,
  );
  const {
    text,
    setText,
    draft,
    setDraft,
    history,
    pendingDraft,
    question,
    input,
    updateInput,
    limit,
    player,
    resetDialogue,
    submit,
    listen,
    reviewClearLinks,
    returnToDictation,
    correctTurn,
    clearDraft,
  } = useVoiceDialogue(speaker, run, setConfirmUndo);
  const {
    recording,
    state,
    retry,
    start,
    stop,
    discardPending,
    retryTranscription,
  } = useVoiceDictation(run, updateInput, player);
  if (lib.demo || !people.length)
    return (
      <Screen back title="Editar con voz">
        <Copy>Abre tu árbol y crea tu ficha para empezar.</Copy>
      </Screen>
    );
  if (live && person)
    return (
      <Screen back title="Árbol en directo" wide>
        <LiveVoiceTree
          speaker={person}
          cancel={() => setLive(false)}
          finish={(dictation, interrupted) => {
            setLive(false);
            setText(dictation);
            if (interrupted)
              setError(
                "Se conservó el texto recibido. Revisa la última frase antes de preparar la vista previa.",
              );
            else void submit("", dictation);
          }}
        />
      </Screen>
    );
  return (
    <Screen back title="Editar con voz" wide={!!draft}>
      {!!notice && (
        <Card style={{ backgroundColor: palette.mint }}>
          <Copy kind="heading">{notice}</Copy>
          <Button label="Ver árbol" onPress={() => router.back()} />
        </Card>
      )}
      {!draft ? (
        <>
          <Badge>
            {question
              ? "ACLARACIÓN " + (history.length + 1) + " DE " + voiceTurnLimit
              : "DICTADO FAMILIAR"}
          </Badge>
          {!question && (
            <Card>
              <Copy kind="heading">¿Quién habla?</Copy>
              {person ? (
                <>
                  <Copy>{speakerName}</Copy>
                  <Button
                    secondary
                    disabled={!!busy || recording || retry}
                    label="Cambiar persona"
                    onPress={() => {
                      resetDialogue();
                      setSpeaker("");
                    }}
                  />
                </>
              ) : (
                <PersonPicker showKinship select={(p) => setSpeaker(p.id)} />
              )}
              <Copy kind="small">
                «Mi madre» y «mi hermano» se interpretan desde esta ficha.
              </Copy>
            </Card>
          )}
          {person &&
            !question &&
            !text &&
            !history.length &&
            !recording &&
            !retry && (
              <Button
                icon="radio"
                label="Construir árbol en directo"
                disabled={!!busy || lib.recording}
                onPress={() => {
                  setError("");
                  setSpeaker(person.id);
                  setLive(true);
                }}
              />
            )}
          {person && (
            <Card>
              <Copy kind="heading">
                {recording
                  ? "Escuchando · " +
                    formatTime(Math.floor(state.durationMillis / 1000))
                  : question || "Cuenta quién es quién"}
              </Copy>
              {retry ? (
                <>
                  <Copy>
                    El audio temporal sigue disponible en esta pantalla.
                  </Copy>
                  <Button
                    label="Reintentar transcripción"
                    disabled={!!busy}
                    onPress={() => void retryTranscription()}
                  />
                  <Button
                    secondary
                    label="Descartar audio"
                    disabled={!!busy}
                    onPress={() => {
                      discardPending();
                      setError("");
                    }}
                  />
                </>
              ) : recording ? (
                <>
                  <Button
                    icon="square"
                    label="Terminar y transcribir"
                    disabled={!!busy}
                    onPress={() => void stop(false)}
                  />
                  <Button
                    secondary
                    label="Descartar grabación"
                    disabled={!!busy}
                    onPress={() => void stop(true)}
                  />
                </>
              ) : (
                <>
                  {question ? (
                    <>
                      <Copy kind="small">
                        Habla {speakerName} · {pendingDraft?.links.length}{" "}
                        vínculos propuestos hasta ahora. Aún no se ha guardado
                        nada.
                      </Copy>
                      {pendingDraft?.speech && (
                        <Button
                          secondary
                          icon="volume-2"
                          label="Escuchar pregunta"
                          disabled={!!busy}
                          onPress={() => void listen()}
                        />
                      )}
                    </>
                  ) : (
                    <>
                      <Copy>
                        Por ejemplo, «Mi padre se llama Luis. La madre de Luis
                        es Carmen».
                      </Copy>
                      <Copy kind="small">
                        Si falta algún dato, Origins te preguntará antes de
                        mostrar el árbol. ElevenLabs transcribe el audio
                        temporal y lee las preguntas que elijas escuchar. OpenAI
                        recibe el dictado, las aclaraciones y las fichas del
                        árbol. No se crea un recuerdo.
                      </Copy>
                    </>
                  )}
                  <Button
                    icon="mic"
                    label={
                      question
                        ? "Responder con voz"
                        : text
                          ? "Añadir otro dictado"
                          : "Empezar a grabar"
                    }
                    disabled={!!busy}
                    onPress={() => void start()}
                  />
                  <TextInput
                    accessibilityLabel={
                      question ? "Respuesta editable" : "Dictado editable"
                    }
                    multiline
                    editable={!busy}
                    value={input}
                    onChangeText={updateInput}
                    placeholder={
                      question
                        ? "Escribe o revisa tu respuesta…"
                        : "También puedes escribir o corregir aquí…"
                    }
                    style={[
                      styles.input,
                      { minHeight: 108, textAlignVertical: "top" },
                    ]}
                  />
                  {input.length > limit && (
                    <Copy>Acorta el texto a {limit} caracteres.</Copy>
                  )}
                  <Button
                    icon={question ? "send" : "git-branch"}
                    label={
                      question ? "Enviar respuesta" : "Preparar vista previa"
                    }
                    disabled={!input.trim() || !!busy || input.length > limit}
                    onPress={() => void submit(input)}
                  />
                  {question && (
                    <>
                      <Button
                        secondary
                        label="No lo sé, pasar a otra duda"
                        disabled={!!busy}
                        onPress={() =>
                          void submit("No lo sé. Omite este cambio.")
                        }
                      />
                      {!!pendingDraft?.links.length && (
                        <Button
                          secondary
                          label="Revisar solo los vínculos claros"
                          disabled={!!busy}
                          onPress={reviewClearLinks}
                        />
                      )}
                      <Button
                        secondary
                        label="Volver al dictado"
                        disabled={!!busy}
                        onPress={returnToDictation}
                      />
                    </>
                  )}
                </>
              )}
            </Card>
          )}
          {!recording && !retry && (question || history.length > 0) && (
            <Card>
              <Copy kind="heading">Conversación con {speakerName}</Copy>
              <Copy kind="small">Dictado inicial</Copy>
              <Copy>{text}</Copy>
              {history.map((turn, i) => (
                <View key={i} style={{ gap: 6 }}>
                  <Copy kind="label">{turn.question}</Copy>
                  <Copy>{turn.answer}</Copy>
                  <Button
                    secondary
                    label="Corregir desde aquí"
                    disabled={!!busy}
                    onPress={() => correctTurn(i)}
                  />
                </View>
              ))}
              {history.length > 0 && (
                <Button
                  secondary
                  label="Reiniciar aclaraciones"
                  disabled={!!busy}
                  onPress={resetDialogue}
                />
              )}
            </Card>
          )}
          {latest && !question && !history.length && !recording && !retry && (
            <Card>
              <Copy kind="heading">Última sesión de voz</Copy>
              <Copy>
                {new Date(latest.createdAt).toLocaleString()} · {latest.count}{" "}
                vínculos
              </Copy>
              {confirmUndo ? (
                <>
                  <Copy>
                    Se retirarán los vínculos y las fichas creadas en esa sesión
                    si siguen sin cambios.
                  </Copy>
                  <Button
                    disabled={!!busy}
                    label="Confirmar y deshacer"
                    onPress={() => void undo()}
                  />
                  <Button
                    secondary
                    disabled={!!busy}
                    label="Cancelar"
                    onPress={() => setConfirmUndo(false)}
                  />
                </>
              ) : (
                <Button
                  secondary
                  icon="rotate-ccw"
                  disabled={!!busy}
                  label="Deshacer última sesión"
                  onPress={() => setConfirmUndo(true)}
                />
              )}
            </Card>
          )}
        </>
      ) : (
        <VoicePreview
          initial={draft}
          history={history}
          busy={!!busy}
          apply={(batch) => apply(batch, clearDraft)}
          back={() => {
            setDraft(null);
            setError("");
          }}
        />
      )}
      {!!busy && <Copy accessibilityLiveRegion="polite">{busy}</Copy>}
      {!!error && <Copy style={{ color: colors.error }}>{error}</Copy>}
    </Screen>
  );
}

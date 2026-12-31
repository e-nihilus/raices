import {useDevice} from "../state/DevicePreferences";
import { coupleLabels } from "../components/CoupleEditor";
import { LiveVoiceTree } from "../components/LiveVoiceTree";
import { useEffect, useRef, useState } from "react";
import { Platform, View, Switch, Pressable } from "react-native";
import { Field as TextInput ,
  Badge,
  Button,
  Card,
  Copy,
  Screen,
  colors,
  styles,
} from "../components/ui";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { randomUUID } from "expo-crypto";
import { router } from "expo-router";
import {
  checkVoiceBatch,
  voiceChange,
  previewLinks,
  coupleType,
  formatTime,
  normalizeName,
  voiceMatches,
  voiceTypes,
  type Person,
  type VoiceBatch,
  type VoiceDraft,
  type VoiceTurn,
  voiceTurnLimit,
} from "@raices/shared";
import { familyGraph } from "../components/family-graph";
import { kinshipLabels } from "../components/family-kinship";
import { FamilyTreeMap } from "../components/FamilyTreeMap";
import { useLibrary } from "../state/LibraryProvider";
import { useTreeError } from "../state/useTreeError";
import { apiUrl, request } from "../lib/api";
import { removeAudio } from "../lib/audio-files";

type Session = { id: string; count: number; createdAt: string };
const post = <T,>(path: string, body: unknown) =>
  request<T>("/family/voice/" + path, {
    method: "POST",
    body: JSON.stringify(body),
  });

async function discardAudio(uri: string) {
  if (Platform.OS === "web") URL.revokeObjectURL(uri);
  else await removeAudio(uri).catch(() => {});
}

function PersonChoice({
  people,
  choose,
}: {
  people: Person[];
  choose: (id: string) => void;
}) {
  const { data } = useLibrary();
  const labels = kinshipLabels(
    data.referencePersonId,
    data.relationships || [],
    familyGraph(data.people, data.relationships ?? []),
    data.genderOverrides,
  );
  const [query, setQuery] = useState("");
  const matches = people.filter((p) =>
    normalizeName([p.name, ...p.aliases].join(" ")).includes(
      normalizeName(query),
    ),
  );
  return (
    <View style={{ gap: 8 }}>
      <TextInput
        style={styles.input}
        placeholder="Buscar por nombre"
        accessibilityLabel="Buscar ficha"
        value={query}
        onChangeText={setQuery}
      />
      {matches.slice(0, 8).map((p) => (
        <Button
          secondary
          key={p.id}
          label={[p.name, labels.get(p.id), ...p.aliases, p.id.slice(0, 5)]
            .filter(Boolean)
            .join(" · ")}
          onPress={() => choose(p.id)}
        />
      ))}
      {!matches.length && <Copy>No hay coincidencias.</Copy>}
      {matches.length > 8 && (
        <Copy kind="small">Escribe más letras para acotar la búsqueda.</Copy>
      )}
    </View>
  );
}

export default function VoiceTree() {
  const {recording}=useLibrary();
  if(recording)return <Screen back title="Editar con voz"><Copy>Termina la grabación antes de editar el árbol con voz.</Copy></Screen>;
  return <VoiceTreeEditor/>;
}
function VoiceTreeEditor() {
  const {palette}=useDevice();
  const lib = useLibrary();
  const { people, referencePersonId } = lib.data;
  const [live, setLive] = useState(false);
  const [chosenSpeaker, setSpeaker] = useState<string>();
  const speaker = chosenSpeaker ?? referencePersonId ?? "";
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<VoiceDraft | null>(null);
  const [history, setHistory] = useState<VoiceTurn[]>([]);
  const [pendingDraft, setPendingDraft] = useState<VoiceDraft | null>(null);
  const [answer, setAnswer] = useState("");
  const question = pendingDraft?.question;
  const input = question ? answer : text;
  const updateInput = question ? setAnswer : setText;
  const limit = question ? 2000 : 12000;
  const player = useAudioPlayer(null);
  const [speechUrl, setSpeechUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useTreeError();
  const [latest, setLatest] = useState<Session | null>(null);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [notice, setNotice] = useState("");
  const [recording, setRecording] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 500);
  const active = useRef(false);
  const pending = useRef<string | null>(null);
  const [retry, setRetry] = useState(false);
  const mounted = useRef(true);
  const lock = useRef(false);
  const changed = useRef(false);
  const person = people.find((p) => p.id === speaker);
  useEffect(() => {
    let mounted = true;
    void request<Session | null>("/family/voice/latest")
      .then((s) => {
        if (mounted && !changed.current) setLatest(s);
      })
      .catch(() => {
        if (mounted) setError("No se pudo consultar la última sesión de voz.");
      });
    return () => {
      mounted = false;
    };
  }, [setError]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (pending.current) void discardAudio(pending.current);
      if (active.current) {
        void recorder
          .stop()
          .then(() => {
            if (recorder.uri) return discardAudio(recorder.uri);
          })
          .catch(() => {});
        void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      }
    };
  }, [recorder]);
  const run = async (label: string, work: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setError("");
    setBusy(label);
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError(
        e instanceof Error ? e : "No se pudo completar la operación.",
      );
    } finally {
      lock.current = false;
      setBusy("");
    }
  };
  const start = () =>
    run("Preparando micrófono…", async () => {
      player.pause();
      if (lib.recording)
        throw new Error("Termina antes la grabación en curso.");
      if (!(await AudioModule.requestRecordingPermissionsAsync()).granted)
        throw new Error("Permite el acceso al micrófono para dictar.");
      if (!mounted.current) return;
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      try {
        await recorder.prepareToRecordAsync();
        if (!mounted.current) {
          await setAudioModeAsync({ allowsRecording: false });
          return;
        }
        recorder.record();
        active.current = true;
        setRecording(true);
      } catch (e) {
        await setAudioModeAsync({ allowsRecording: false });
        throw e;
      }
    });
  const transcribePending = async () => {
    const uri = pending.current;
    if (!uri) return;
    try {
      const body = new FormData();
      if (Platform.OS === "web")
        body.append("audio", await (await fetch(uri)).blob(), "arbol.webm");
      else
        body.append("audio", {
          uri,
          name: "arbol.m4a",
          type: "audio/mp4",
        } as unknown as Blob);
      const result = await request<{ text: string }>("/review/transcribe", {
        method: "POST",
        body,
      });
      updateInput((previous) =>
        [previous, result.text].filter(Boolean).join(" "),
      );
    } catch (error) {
      setRetry(true);
      throw error;
    }
    pending.current = null;
    setRetry(false);
    await discardAudio(uri);
  };
  const stop = (discard: boolean) =>
    run(discard ? "Cancelando…" : "Transcribiendo…", async () => {
      try {
        await recorder.stop();
      } finally {
        active.current = false;
        setRecording(false);
        await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      }
      const uri = recorder.uri;
      if (!uri) throw new Error("No se encontró el audio.");
      if (discard || !mounted.current) return discardAudio(uri);
      pending.current = uri;
      await transcribePending();
    });
  const resetDialogue = () => {
    player.pause();
    setPendingDraft(null);
    setHistory([]);
    setAnswer("");
    setSpeechUrl("");
  };
  const submit = (reply: string, dictation = text) =>
    run(
      question ? "Revisando tu respuesta…" : "Interpretando parentescos…",
      async () => {
        player.pause();
        const turns = question
          ? [...history, { question, answer: reply.trim() }]
          : history;
        const result = await post<VoiceDraft>("preview", {
          speaker,
          text: dictation,
          history: turns,
        });
        setHistory(turns);
        setAnswer("");
        setSpeechUrl("");
        setConfirmUndo(false);
        setPendingDraft(result.question ? result : null);
        if (!result.question) setDraft(result);
      },
    );
  const listen = () =>
    run("Preparando lectura…", async () => {
      if (!pendingDraft?.speech || !question) return;
      const url =
        speechUrl ||
        (
          await post<{ speechUrl: string }>("speech", {
            question,
            ...pendingDraft.speech,
          })
        ).speechUrl;
      if (!mounted.current) return;
      setSpeechUrl(url);
      player.replace(apiUrl + url);
      player.play();
    });
  const refresh = async () => {
    try {
      await lib.refresh();
    } catch {
      setError("El cambio se guardó. Actualiza la biblioteca para verlo.");
    }
  };
  const apply = (batch: VoiceBatch) =>
    run("Guardando cambios…", async () => {
      await post("apply", batch);
      changed.current = true;
      setLatest({
        id: batch.id,
        count: batch.links.length,
        createdAt: new Date().toISOString(),
      });
      setDraft(null);
      resetDialogue();
      setText("");
      setConfirmUndo(false);
      setNotice("Cambios guardados en el árbol.");
      await refresh();
    });
  const undo = () =>
    run("Deshaciendo sesión…", async () => {
      if (!latest) return;
      await post(latest.id + "/undo", {});
      changed.current = true;
      setLatest(null);
      setConfirmUndo(false);
      setNotice("Sesión deshecha. Se han retirado sus altas.");
      await refresh();
    });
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
                  <Copy>{person.name}</Copy>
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
                <PersonChoice people={people} choose={setSpeaker} />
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
                    onPress={() =>
                      void run("Transcribiendo…", transcribePending)
                    }
                  />
                  <Button
                    secondary
                    label="Descartar audio"
                    disabled={!!busy}
                    onPress={() => {
                      if (pending.current) void discardAudio(pending.current);
                      pending.current = null;
                      setRetry(false);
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
                        Habla {person.name} · {pendingDraft?.links.length}{" "}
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
                          onPress={() => {
                            player.pause();
                            setDraft(pendingDraft);
                          }}
                        />
                      )}
                      <Button
                        secondary
                        label="Volver al dictado"
                        disabled={!!busy}
                        onPress={() => {
                          player.pause();
                          setPendingDraft(null);
                          setAnswer("");
                          setSpeechUrl("");
                        }}
                      />
                    </>
                  )}
                </>
              )}
            </Card>
          )}
          {!recording && !retry && (question || history.length > 0) && (
            <Card>
              <Copy kind="heading">Conversación con {person?.name}</Copy>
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
                    onPress={() => {
                      player.pause();
                      setHistory(history.slice(0, i));
                      setAnswer(turn.answer);
                      setPendingDraft({
                        question: turn.question,
                        links: [],
                        people: [],
                        warnings: [],
                      });
                      setSpeechUrl("");
                    }}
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
        <Preview
          initial={draft}
          history={history}
          busy={!!busy}
          apply={apply}
          back={() => {
            setDraft(null);
            setError("");
          }}
        />
      )}
      {!!busy && <Copy accessibilityLiveRegion="polite">{busy}</Copy>}
      {!!error && <Copy style={{ color: colors.terra }}>{error}</Copy>}
    </Screen>
  );
}

function Preview({
  initial,
  history,
  busy,
  apply,
  back,
}: {
  initial: VoiceDraft;
  history: VoiceTurn[];
  busy: boolean;
  apply: (b: VoiceBatch) => void;
  back: () => void;
}) {
  const {palette}=useDevice();
  const { data } = useLibrary();
  const [id] = useState(() => randomUUID());
  const [nodes, setNodes] = useState(() =>
    initial.people.map((p, i) => ({
      ...p,
      id: p.existingId || "new-" + i,
      local: "new-" + i,
      allowDuplicate: false,
    })),
  );
  const [links, setLinks] = useState(() =>
    initial.links.map((l) => ({ ...l, selected: true })),
  );
  const [picker, setPicker] = useState("");
  const [focus, setFocus] = useState("");
  const node = (key: string) => nodes.find((n) => n.key === key)!;
  const name = (key: string) =>
    data.people.find((p) => p.id === node(key).id)?.name || node(key).name;
  const change = (key: string, patch: Partial<(typeof nodes)[number]>) =>
    setNodes((old) => old.map((n) => (n.key === key ? { ...n, ...patch } : n)));
  const selected = links.filter((l) => l.selected);
  const batch: VoiceBatch = {
    id,
    people: nodes
      .filter(
        (n) =>
          n.id === n.local &&
          selected.some((l) => l.from === n.key || l.to === n.key),
      )
      .map((n) => ({
        id: n.id,
        name: n.name.trim(),
        allowDuplicate: n.allowDuplicate,
      })),
    links: selected.map((l) =>
      voiceChange(data.relationships ?? [], {
        fromId: node(l.from).id,
        toId: node(l.to).id,
        type: l.type,
      }),
    ),
  };
  const reason =
    batch.people.length > 60
      ? "Divide el dictado en sesiones de hasta 60 personas."
      : !selected.length
        ? "Selecciona al menos un vínculo."
        : checkVoiceBatch(data.people, data.relationships || [], batch);
  const people = [
    ...data.people,
    ...batch.people.map((p) => ({ ...p, aliases: [], candidateIds: [] })),
  ];
  const relationships = previewLinks(data.relationships ?? [], batch.links);
  function label(type: string) {
    const status = coupleType(type);
    return status ? coupleLabels[status] : type;
  }
  return (
    <>
      <Badge>VISTA PREVIA · SIN GUARDAR</Badge>
      <Copy kind="heading">
        {batch.people.length} fichas nuevas · {selected.length} vínculos
      </Copy>
      <Button
        secondary
        disabled={busy}
        label={
          initial.question
            ? "Volver a la pregunta"
            : "Volver y corregir el dictado"
        }
        onPress={back}
      />
      {history.length > 0 && (
        <Card>
          <Copy kind="heading">Aclaraciones utilizadas</Copy>
          {history.map((turn, i) => (
            <View key={i}>
              <Copy kind="small">{turn.question}</Copy>
              <Copy>{turn.answer}</Copy>
            </View>
          ))}
        </Card>
      )}
      {initial.warnings.map((w, i) => (
        <Copy key={i} style={{ color: colors.terra }}>
          {w}
        </Copy>
      ))}
      {!links.length && (
        <Copy>
          No encontré vínculos directos para añadir. Prueba con nombres
          completos y una relación por frase.
        </Copy>
      )}
      {nodes.map((n) => {
        const fresh = n.id === n.local;
        const possible = voiceMatches(n.name, data.people);
        return (
          <Card key={n.key}>
            <Copy kind="label">
              {fresh
                ? "Nueva ficha"
                : n.key === "yo"
                  ? "Quien habla"
                  : "Ficha existente"}{" "}
              · {name(n.key)}
            </Copy>
            {n.key !== "yo" && (
              <>
                {fresh && (
                  <TextInput
                    accessibilityLabel={"Nombre de " + n.name}
                    value={n.name}
                    editable={!busy}
                    maxLength={180}
                    onChangeText={(value) =>
                      change(n.key, { name: value, allowDuplicate: false })
                    }
                    style={styles.input}
                  />
                )}
                {fresh && possible.length > 0 && (
                  <Copy style={{ color: colors.terra }}>
                    Posible coincidencia con{" "}
                    {possible.map((p) => p.name).join(", ")}.
                  </Copy>
                )}
                {fresh &&
                  voiceMatches(
                    n.name,
                    people.filter((p) => p.id !== n.id),
                  ).length > 0 && (
                    <View style={styles.row}>
                      <Switch
                        disabled={busy}
                        value={n.allowDuplicate}
                        onValueChange={(value) =>
                          change(n.key, { allowDuplicate: value })
                        }
                      />
                      <Copy>Es otra persona</Copy>
                    </View>
                  )}
                <Button
                  secondary
                  disabled={busy}
                  label={
                    picker === n.key
                      ? "Cerrar búsqueda"
                      : "Elegir ficha existente"
                  }
                  onPress={() => setPicker(picker === n.key ? "" : n.key)}
                />
                {picker === n.key && !busy && (
                  <PersonChoice
                    people={data.people}
                    choose={(value) => {
                      change(n.key, { id: value });
                      setPicker("");
                    }}
                  />
                )}
                {!fresh && (
                  <Button
                    secondary
                    disabled={busy}
                    label="Crear una ficha distinta"
                    onPress={() =>
                      change(n.key, { id: n.local, allowDuplicate: false })
                    }
                  />
                )}
              </>
            )}
          </Card>
        );
      })}
      {links.map((l, i) => (
        <Card
          key={i}
          style={{ backgroundColor: l.selected ? palette.card : palette.soft }}
        >
          <View style={styles.row}>
            <Switch
              accessibilityLabel={"Incluir vínculo " + (i + 1)}
              disabled={busy}
              value={l.selected}
              onValueChange={(value) =>
                setLinks((old) =>
                  old.map((r, j) => (i === j ? { ...r, selected: value } : r)),
                )
              }
            />
            <Copy kind="heading" style={{ flex: 1 }}>
              {coupleType(l.type)
                ? `${name(l.from)} y ${name(l.to)} · ${label(l.type)}`
                : `${name(l.from)} es ${l.type} de ${name(l.to)}`}
            </Copy>
          </View>
          <Copy kind="small">«{l.quote}»</Copy>
          {l.selected && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {voiceTypes.map((type) => (
                <Pressable
                  key={type}
                  accessibilityRole="button"
                  accessibilityState={{ selected: type === l.type }}
                  disabled={busy}
                  onPress={() =>
                    setLinks((old) =>
                      old.map((r, j) => (i === j ? { ...r, type } : r)),
                    )
                  }
                  style={{
                    borderRadius: 18,
                    padding: 10,
                    backgroundColor:
                      type === l.type ? palette.mint : palette.soft,
                  }}
                >
                  <Copy>{label(type)}</Copy>
                </Pressable>
              ))}
            </View>
          )}
        </Card>
      ))}
      {reason ? (
        <Copy style={{ color: colors.terra }}>{reason}</Copy>
      ) : (
        <>
          <Copy kind="heading">Así quedaría el árbol</Copy>
          <Copy kind="small">
            Las fichas nuevas aparecen en verde. Toca una ficha para ver su
            nombre.
          </Copy>
          <FamilyTreeMap
            people={people}
            relationships={relationships}
            previewIds={new Set(batch.people.map((p) => p.id))}
            referencePersonId={data.referencePersonId}
            onOpenPerson={setFocus}
          />
          {!!focus && <Copy>{people.find((p) => p.id === focus)?.name}</Copy>}
        </>
      )}
      {!!links.length && (
        <Button
          icon="check"
          label={"Aplicar cambios (" + selected.length + ")"}
          disabled={!!reason || busy}
          onPress={() => void apply(batch)}
        />
      )}
      <Button
        secondary
        label="Cancelar sin guardar"
        disabled={busy}
        onPress={() => router.back()}
      />
    </>
  );
}

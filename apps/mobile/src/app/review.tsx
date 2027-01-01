import { audioReview } from "../lib/audio-review";
import { useMemo, useRef, useState } from "react";
import { Platform, View } from "react-native";
import {
  Field as TextInput,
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
  useAudioRecorder,
} from "expo-audio";
import { router, useLocalSearchParams } from "expo-router";
import { useReviewInbox } from "../state/useReviewInbox";
import { reviewQueue } from "../lib/review-queue";
import { confirmClaim } from "../lib/confirm-claim";
import { request } from "../lib/api";
import { Interpretation, Testimony } from "../components/ClaimSource";
import { AudioPlayer } from "../components/AudioPlayer";
import { SavedUpdate } from "../components/SavedUpdate";
import type { Claim } from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";

type Turn = { role: "user" | "assistant"; text: string };
type Proposal = {
  message: string;
  action: "clarify" | "confirm" | "correct" | "skip";
  statement: string | null;
  relationshipType: string | null;
  relationshipId: string | null;
  originalStatement: string;
};

export default function Review() {
  const lib = useLibrary();
  const { deferred, claimId, series, person, branch } = useLocalSearchParams<{
    series?: string;
    person?: string;
    branch?: string;
    deferred?: string;
    claimId?: string;
  }>();
  const [showDeferred, setShowDeferred] = useState(deferred === "1");
  const [priority, setPriority] = useState<string>();
  const [restoring, setRestoring] = useState(false);
  const { deferrals } = lib;
  const { filtered } = useReviewInbox(person, branch === "1", series === "1");
  const queue = useMemo(
    () =>
      deferrals.ids
        ? reviewQueue(lib.data.conversations, deferrals.ids)
        : undefined,
    [lib.data.conversations, deferrals.ids],
  );
  if (!queue)
    return (
      <Screen back title="Revisar recuerdos">
        {lib.demo ? (
          <Copy>La revisión está disponible en tu biblioteca personal.</Copy>
        ) : deferrals.failed ? (
          <>
            <Copy>No se pudieron leer los aplazamientos de esta cuenta.</Copy>
            <Button label="Reintentar carga" onPress={deferrals.retry} />
          </>
        ) : (
          <Copy>Cargando revisión…</Copy>
        )}
      </Screen>
    );
  const included =
    series === "1" ? new Set(filtered.map((t) => t.claim)) : undefined;
  const matches = (c: Claim) =>
    claimId ? c.id === claimId : !included || included.has(c.id);
  const active = queue.active.filter(matches);
  const later = queue.deferred.filter(matches);
  const current = active.find((c) => c.id === priority) ?? active[0];
  const restore = async (id?: string) => {
    setRestoring(true);
    try {
      await lib.run(async () => {
        if (await deferrals.restore(id ?? later.map((c) => c.id))) {
          setPriority(id);
          setShowDeferred(false);
        }
      });
    } finally {
      setRestoring(false);
    }
  };
  if (showDeferred && later.length)
    return (
      <Screen
        key="later"
        back
        title="Datos aplazados"
        list={{
          data: later,
          keyExtractor: (claim) => claim.id,
          renderItem: ({ item }) => (
            <Card>
              <Copy kind="small">
                {lib.index.conversations.get(item.conversationId)?.title}
              </Copy>
              <Copy>{item.statement}</Copy>
              <Button
                secondary
                icon="rotate-ccw"
                label="Revisar ahora"
                disabled={restoring}
                onPress={() => void restore(item.id)}
              />
            </Card>
          ),
        }}
      >
        <Copy>
          Estos datos seguirán aplazados en este dispositivo hasta que los
          recuperes. Recuperarlos no los confirma.
        </Copy>
        {later.length > 1 && (
          <Button
            icon="rotate-ccw"
            label="Recuperar todos"
            disabled={restoring}
            onPress={() => void restore()}
          />
        )}
      </Screen>
    );
  return (
    <Screen key={current?.id ?? "end"} back title="Revisar recuerdos">
      {!current && claimId ? (
        <Card>
          <Copy kind="heading">
            {later.length ? "Dato aplazado" : "Este dato ya no está pendiente"}
          </Copy>
          <Button
            label="Volver a la bandeja"
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/inbox")
            }
          />
        </Card>
      ) : !current ? (
        <Card>
          <Copy kind="heading">
            {later.length
              ? "Fin de esta revisión"
              : "No quedan datos por revisar"}
          </Copy>
          {!!later.length && (
            <>
              <Copy>
                Los datos aplazados se guardan en este dispositivo. Puedes
                recuperarlos desde la bandeja cuando quieras.
              </Copy>
              <Button
                secondary
                label="Ver datos aplazados"
                icon="clock"
                onPress={() => setShowDeferred(true)}
              />
            </>
          )}
          <Button
            label={
              series === "1" ? "Volver a la bandeja" : "Volver a recuerdos"
            }
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace(series === "1" ? "/inbox" : "/memories")
            }
          />
        </Card>
      ) : (
        <ClaimReview
          key={JSON.stringify([
            current.id,
            current.statement,
            current.quote,
            current.certainty,
          ])}
          claim={current}
          count={active.length}
        />
      )}
    </Screen>
  );
}

function ClaimReview({ claim, count }: { claim: Claim; count: number }) {
  const lib = useLibrary();

  const memory = lib.index.conversations.get(claim.conversationId);
  const reason = useMemo(
    () => memory && audioReview(memory).reasons.get(claim.id),
    [memory, claim.id],
  );
  const links = [
    ...(memory?.evidenceLinks ?? []),
    ...(memory?.pendingLinks ?? []),
  ].filter((link) => link.claimId === claim.id);
  const name = (id: string) =>
    lib.index.people.get(id)?.name ??
    memory?.pendingPeople?.find((person) => person.id === id)?.name;
  const [mode, setMode] = useState<"choose" | "correct" | "unsure" | "check">(
    "choose",
  );
  const [seek, setSeek] = useState<{ time: number; nonce: number }>();
  const saving = useRef(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [answer, setAnswer] = useState("");
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  if (saved)
    return (
      <SavedUpdate
        save={{ kind: "review", id: claim.id }}
        onReady={() => setSaved(false)}
      />
    );
  const relationship = links.find(
    (link) => link.id === proposal?.relationshipId,
  );
  const from = relationship && name(relationship.fromId);
  const to = relationship && name(relationship.toId);
  const changesLink = !!proposal?.relationshipType;
  const canApply =
    !changesLink || !!(from && to && relationship && links.length === 1);
  const save = async () => {
    if (saving.current || busy || recording || !canApply) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      if (!proposal) await confirmClaim(claim);
      else
        await request(`/claims/${claim.id}/review/apply`, {
          method: "POST",
          body: JSON.stringify({
            originalStatement: proposal.originalStatement,
            originalQuote: claim.quote,
            statement:
              proposal.action === "confirm"
                ? proposal.originalStatement
                : proposal.statement,
            relationshipId: proposal.relationshipId,
            relationshipType: proposal.relationshipType,
            reviewedRelationship:
              changesLink && relationship
                ? {
                    fromId: relationship.fromId,
                    toId: relationship.toId,
                    type: relationship.type,
                  }
                : undefined,
          }),
        });
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const defer = async () => {
    setBusy(true);
    setError("");
    try {
      await lib.deferrals.defer(claim.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo aplazar el dato.");
    } finally {
      setBusy(false);
    }
  };
  const record = async () => {
    setBusy(true);
    setError("");
    try {
      if (!recording) {
        if (lib.recording)
          throw new Error("Termina primero la grabación que tienes en curso.");
        const permission = await AudioModule.requestRecordingPermissionsAsync();
        if (!permission.granted)
          throw new Error(
            "Activa el permiso del micrófono para grabar tu respuesta.",
          );
        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
        await recorder.prepareToRecordAsync();
        recorder.record();
        setRecording(true);
      } else {
        await recorder.stop();
        setRecording(false);
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });
        if (!recorder.uri) throw new Error("No se encuentra la grabación.");
        const data = new FormData();
        if (Platform.OS === "web")
          data.append(
            "audio",
            await (await fetch(recorder.uri)).blob(),
            "respuesta.webm",
          );
        else
          data.append("audio", {
            uri: recorder.uri,
            name: "respuesta.m4a",
            type: "audio/mp4",
          } as unknown as Blob);
        const result = await request<{ text: string }>("/review/transcribe", {
          method: "POST",
          body: data,
        });
        setAnswer(result.text);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo grabar");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Badge>
        {count === 1 ? "1 dato pendiente" : count + " datos pendientes"}
      </Badge>
      <Card>
        <Copy kind="heading">¿Es correcto este dato?</Copy>
        {!!reason && <Copy kind="small">{reason}</Copy>}
        <Interpretation claim={claim} showStatus={false} />
        {memory ? (
          <Testimony
            memory={memory}
            claim={claim}
            disabled={busy || recording}
            listen={
              mode === "choose"
                ? (time) => setSeek({ time, nonce: Date.now() })
                : undefined
            }
          />
        ) : (
          <Copy>No se encuentra el recuerdo de origen.</Copy>
        )}
        {seek &&
          mode === "choose" &&
          memory &&
          !lib.recording &&
          !memory.demo &&
          memory.audioAvailable !== false && (
            <AudioPlayer compact conversation={memory} seek={seek} />
          )}
      </Card>
      {mode === "choose" && (
        <>
          <Button
            label="Sí, es correcto"
            icon="check"
            disabled={busy}
            onPress={() => {
              if (
                links.length ||
                claim.blockReason ||
                claim.certainty === "contradictory"
              ) {
                setSeek(undefined);
                setMode("check");
              } else void save();
            }}
          />
          <Button
            secondary
            label="Corregir"
            icon="edit-3"
            disabled={busy}
            onPress={() => {
              setSeek(undefined);
              setMode("correct");
            }}
          />
          <Button
            secondary
            label="No estoy seguro"
            icon="help-circle"
            disabled={busy}
            onPress={() => {
              setSeek(undefined);
              setMode("unsure");
            }}
          />
        </>
      )}
      {mode === "check" && (
        <Card>
          <Copy kind="heading">Revisa la afirmación</Copy>
          {links.map((link) => (
            <Copy key={link.id}>
              {name(link.fromId) ?? "Persona pendiente"} · {link.type} de{" "}
              {name(link.toId) ?? "persona pendiente"}
            </Copy>
          ))}
          {!!claim.blockReason && <Copy>{claim.blockReason}</Copy>}
          {claim.certainty === "contradictory" && (
            <Copy>Hay versiones contradictorias de este dato.</Copy>
          )}
          <Copy>
            Se confirmará solo la afirmación. Los parentescos del árbol no
            cambiarán.
          </Copy>
          <Button
            label="Confirmar solo el dato"
            disabled={busy}
            onPress={() => void save()}
          />
        </Card>
      )}
      {mode === "unsure" && (
        <Card>
          <Copy kind="heading">El dato sigue pendiente</Copy>
          <Copy>
            Puedes contrastarlo con tu familia o explicar qué parte te genera
            dudas.
          </Copy>
          <Button
            secondary
            label="Aclarar por escrito o por voz"
            onPress={() => {
              setSeek(undefined);
              setMode("correct");
            }}
          />
        </Card>
      )}
      {turns.map((turn, i) => (
        <Card key={i} tone={turn.role === "assistant" ? "info" : undefined}>
          <Copy kind="small">
            {turn.role === "assistant" ? "Origins" : "Tú"}
          </Copy>
          <Copy>{turn.text}</Copy>
        </Card>
      ))}
      {proposal &&
        (proposal.action === "confirm" ||
          (proposal.action === "correct" && proposal.statement)) && (
          <Card>
            <Copy kind="heading">Comprueba antes de guardar</Copy>
            <Copy>
              {proposal.action === "confirm"
                ? proposal.originalStatement
                : proposal.statement}
            </Copy>
            {changesLink ? (
              canApply ? (
                <View style={{ gap: 8 }}>
                  <Copy kind="label">Cambio en el árbol familiar</Copy>
                  <Copy>
                    Antes · {from} · {relationship?.type} de {to}
                  </Copy>
                  <Copy>
                    Después · {from} · {proposal.relationshipType} de {to}
                  </Copy>
                </View>
              ) : (
                <Copy>
                  No se ha podido identificar un único vínculo. Actualiza la
                  biblioteca antes de continuar.
                </Copy>
              )
            ) : (
              <Copy>Los parentescos del árbol no cambiarán.</Copy>
            )}
            <Copy kind="small">
              Se confirmará la afirmación. El audio, las citas y los demás
              resúmenes se conservan.
            </Copy>
            {canApply && (
              <Button
                label={
                  changesLink
                    ? "Confirmar dato y cambiar parentesco"
                    : "Confirmar y guardar"
                }
                disabled={busy}
                onPress={() => void save()}
              />
            )}
            <Button
              secondary
              label="Seguir aclarando"
              disabled={busy}
              onPress={() => setProposal(null)}
            />
          </Card>
        )}
      {mode === "correct" && !proposal && (
        <>
          <TextInput
            accessibilityLabel="Tu respuesta"
            value={answer}
            onChangeText={setAnswer}
            placeholder="Explica qué hay que corregir o aclarar…"
            multiline
            style={styles.input}
          />
          <Copy kind="small">
            Puedes escribir o grabar. La grabación se envía a ElevenLabs para
            transcribirla. La respuesta y la cita actual se envían a OpenAI para
            interpretarlas. Revisa el texto antes de enviarlo.
          </Copy>
          <Button
            secondary
            label={recording ? "Terminar grabación" : "Grabar respuesta"}
            icon="mic"
            disabled={busy || lib.recording}
            onPress={() => void record()}
          />
          <Button
            label="Enviar respuesta"
            icon="send"
            disabled={busy || recording || !answer.trim()}
            onPress={() =>
              void (async () => {
                setBusy(true);
                setError("");
                try {
                  const result = await request<Proposal>(
                    `/claims/${claim.id}/review`,
                    {
                      method: "POST",
                      body: JSON.stringify({
                        answer,
                        history: turns.slice(-12),
                      }),
                    },
                  );
                  setTurns((previous) => [
                    ...previous,
                    { role: "user", text: answer },
                    { role: "assistant", text: result.message },
                  ]);
                  setAnswer("");
                  if (
                    result.action === "confirm" ||
                    (result.action === "correct" && result.statement)
                  )
                    setProposal(result);
                  else if (result.action === "skip") await defer();
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "No se pudo enviar",
                  );
                } finally {
                  setBusy(false);
                }
              })()
            }
          />
        </>
      )}
      {!!error && <Copy style={{ color: colors.error }}>{error}</Copy>}
      {mode !== "choose" && (
        <Button
          secondary
          label="Volver a las opciones"
          disabled={busy || recording}
          onPress={() => {
            setMode("choose");
            setTurns([]);
            setProposal(null);
            setAnswer("");
            setError("");
          }}
        />
      )}
      <Button
        secondary
        label="Revisar más tarde"
        icon="clock"
        disabled={busy || recording}
        onPress={() => void defer()}
      />
    </>
  );
}

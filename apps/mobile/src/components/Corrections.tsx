import { useState } from "react";
import { View } from "react-native";
import { Field as TextInput , Button, Card, Copy, styles } from "./ui";
import { router } from "expo-router";
import {
  formatTime,
  scopeLabels,
  reviewLabels,
  reasoningLabels,
  certaintyLabels,
  type HistoryEntry,
  type Correction,
  type Change,
  type Conversation,
  type Preview,
  type EvidenceInfo,
  type EvidenceNote,
} from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { request } from "../lib/api";
import { SavedUpdate } from "./SavedUpdate";

const fieldNames: Record<string, string> = {
  annotation: "Valoración",
  name: "Nombre",
  aliases: "Otros nombres",
  title: "Título",
  text: "Transcripción",
  summary: "Resumen",
  quote: "Cita",
  statement: "Dato",
  certainty: "Certeza",
  description: "Descripción",
  place: "Lugar",
  type: "Parentesco",
  extracted_text: "Texto del documento",
};
function display(field: string, value: string) {
  if (!value) return "Sin valor";
  if (field === "certainty")
    return certaintyLabels[value as keyof typeof certaintyLabels] ?? value;
  if (field === "annotation") {
    const note: EvidenceNote = JSON.parse(value);
    return [
      reasoningLabels[note.reasoning],
      reviewLabels[note.review],
      note.fact && "Hecho · " + note.fact,
      note.origin && "Procedencia · " + note.origin,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return value;
}
function Differences({ changes }: { changes: Change[] }) {
  return (
    <>
      <Copy kind="label">
        {new Set(changes.map((d) => d.table + d.id)).size} registros afectados
      </Copy>
      {changes.map((d) => (
        <View key={d.table + d.id + d.field} style={{ gap: 4 }}>
          <Copy kind="label">
            {d.label} · {fieldNames[d.field]} · {d.id.slice(-6)}
          </Copy>
          <Copy kind="small">Antes · {display(d.field, d.before)}</Copy>
          <Copy>Después · {display(d.field, d.after)}</Copy>
        </View>
      ))}
    </>
  );
}
export function PreviewCorrection({
  input,
  close,
  disabled = false,
}: {
  input: Correction;
  close: () => void;
  disabled?: boolean;
}) {
  const lib = useLibrary();
  const [reason, setReason] = useState(
    input.action === "undo" ? "Deshacer versión " + input.version : "",
  );
  const [result, setResult] = useState<{ body: string; plan: Preview }>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const body = JSON.stringify(input);
  const plan = result?.body === body ? result.plan : undefined;
  if (saved) return <SavedUpdate save={{ kind: "correction" }} onReady={close} />;
  return (
    <>
      <Button
        label="Vista previa"
        disabled={disabled || lib.busy || saving}
        onPress={() =>
          lib.run(async () => {
            setResult(undefined);
            setResult({
              body,
              plan: await request<Preview>("/corrections/preview", {
                method: "POST",
                body,
              }),
            });
          })
        }
      />
      {plan && (
        <>
          <Copy kind="label">
            {
              scopeLabels[
                input.action === "replace" ? input.target.scope : input.action
              ]
            }{" "}
            · Versión {plan.version}
          </Copy>
          <Differences changes={plan.changes} />
          {plan.conflicts.map((c) => (
            <Copy key={c}>Conflicto · {c}</Copy>
          ))}
          {!plan.conflicts.length && (
            <>
              <TextInput
                style={styles.input}
                placeholder="Motivo del cambio"
                accessibilityLabel="Motivo del cambio"
                value={reason}
                onChangeText={setReason}
                maxLength={400}
              />
              <Button
                label="Confirmar corrección"
                disabled={!reason.trim() || lib.busy || saving}
                onPress={() =>
                  lib.run(async () => {
                    setSaving(true);
                    try {
                      await request("/corrections/apply", {
                        method: "POST",
                        body: JSON.stringify({
                          input,
                          token: plan.token,
                          reason,
                        }),
                      });
                      setSaved(true);
                    } catch (error) {
                      setResult(undefined);
                      // Una vista previa obsoleta necesita datos nuevos, pero
                      // el fallo de lectura no debe ocultar el error al guardar.
                      await lib.refresh().catch(() => {});
                      throw error;
                    } finally {
                      setSaving(false);
                    }
                  })
                }
              />
            </>
          )}
        </>
      )}
      <Button secondary label="Cancelar" disabled={lib.busy || saving} onPress={close} />
    </>
  );
}

export function History() {
  const lib = useLibrary();
  const [entries, setEntries] = useState<HistoryEntry[]>();
  const [version, setVersion] = useState<number>();
  const close = () => {
    setEntries(undefined);
    setVersion(undefined);
  };
  return (
    <>
      <Button
        secondary
        label={entries ? "Cerrar historial" : "Historial de correcciones"}
        onPress={() =>
          entries
            ? close()
            : lib.run(async () =>
                setEntries(
                  await request<HistoryEntry[]>("/corrections/history"),
                ),
              )
        }
      />
      {entries && (
        <Card>
          <Copy kind="label">Historial de la biblioteca familiar</Copy>
          {!entries.length && <Copy>Todavía no hay correcciones.</Copy>}
          {entries.map((e) => (
            <View key={e.version} style={{ gap: 8 }}>
              <Button
                secondary
                label={
                  "V" +
                  e.version +
                  " · " +
                  scopeLabels[e.scope] +
                  (e.undoOf ? " V" + e.undoOf : e.undone ? " · Deshecha" : "")
                }
                onPress={() =>
                  setVersion(version === e.version ? undefined : e.version)
                }
              />
              <Copy kind="small">
                {e.author} · {new Date(e.createdAt).toLocaleString()} ·{" "}
                {e.reason}
              </Copy>
              {version === e.version && (
                <>
                  <Differences changes={e.changes} />
                  {!!e.changes.length && !e.undone && !e.undoOf && (
                    <>
                      <Copy kind="label">Deshacer esta versión</Copy>
                      <PreviewCorrection
                        input={{ action: "undo", version: e.version }}
                        close={close}
                      />
                    </>
                  )}
                </>
              )}
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

type Target = Extract<Correction, { action: "replace" }>["target"];
function Choices<T extends string>({
  labels,
  value,
  choose,
}: {
  labels: Record<T, string>;
  value: T;
  choose: (v: T) => void;
}) {
  return (
    <View style={{ gap: 6, flexDirection: "row", flexWrap: "wrap" }}>
      {(Object.keys(labels) as T[]).map((k) => (
        <Button
          key={k}
          secondary={value !== k}
          label={labels[k]}
          onPress={() => choose(k)}
        />
      ))}
    </View>
  );
}
const scopes = {
  fragment: scopeLabels.fragment,
  conversation: scopeLabels.conversation,
  person: scopeLabels.person,
  selection: scopeLabels.selection,
  library: scopeLabels.library,
};
export function CorrectionEditor({
  c,
  segment,
  close,
}: {
  c: Conversation;
  segment?: string;
  close: () => void;
}) {
  const { data } = useLibrary();
  const [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const [kind, setKind] = useState<"transcription" | "interpretation">(
    "transcription",
  );
  const [scope, setScope] = useState<Target["scope"]>("fragment");
  const [segmentId, setSegment] = useState(segment ?? c.segments[0]?.id ?? "");
  const [ids, setIds] = useState([c.id]);
  const [personId, setPerson] = useState("");
  const target: Target =
    scope === "selection"
      ? { scope, ids }
      : scope === "person"
        ? { scope, personId }
        : scope === "fragment"
          ? { scope, segmentId }
          : scope === "conversation"
            ? { scope, conversationId: c.id }
            : { scope };
  return (
    <Card>
      <Choices
        labels={{
          transcription: "Transcripción y datos",
          interpretation: "Solo interpretación",
        }}
        value={kind}
        choose={setKind}
      />
      <Copy kind="label">Alcance de la corrección</Copy>
      <Choices labels={scopes} value={scope} choose={setScope} />
      {scope === "fragment" &&
        c.segments.map((s) => (
          <View key={s.id}>
            <Button
              secondary={s.id !== segmentId}
              label={"Fragmento · " + formatTime(s.start)}
              onPress={() => setSegment(s.id)}
            />
            <Copy kind="small">{s.text}</Copy>
          </View>
        ))}
      {scope === "person" && (
        <>
          <Copy>
            Solo la ficha y las afirmaciones atribuidas a esa persona, incluidas
            sus citas únicas. Comprueba los homónimos.
          </Copy>
          {data.people.map((p) => (
            <Button
              key={p.id}
              secondary={p.id !== personId}
              label={p.name}
              onPress={() => setPerson(p.id)}
            />
          ))}
        </>
      )}
      {scope === "selection" &&
        data.conversations
          .filter((m) => !m.demo && m.status === "ready")
          .map((m) => (
            <Button
              key={m.id}
              secondary={!ids.includes(m.id)}
              label={(ids.includes(m.id) ? "✓ " : "") + m.title}
              onPress={() =>
                setIds(
                  ids.includes(m.id)
                    ? ids.filter((i) => i !== m.id)
                    : [...ids, m.id],
                )
              }
            />
          ))}
      {scope === "library" && (
        <Copy>
          Incluye los recuerdos, fichas y documentos de toda la familia.
        </Copy>
      )}
      <Copy kind="small">
        Se buscan palabras completas respetando mayúsculas y acentos. La
        interpretación solo cambia datos, resúmenes y eventos. Se conservan los
        originales.
      </Copy>
      <TextInput
        style={styles.input}
        accessibilityLabel="Texto actual"
        placeholder="Texto actual"
        value={from}
        onChangeText={setFrom}
        maxLength={200}
      />
      <TextInput
        style={styles.input}
        accessibilityLabel="Texto corregido"
        placeholder="Texto corregido"
        value={to}
        onChangeText={setTo}
        maxLength={200}
      />
      <PreviewCorrection
        input={{ action: "replace", target, kind, from, to }}
        disabled={
          !from.trim() ||
          !to.trim() ||
          (scope === "person" && !personId) ||
          (scope === "selection" && !ids.length) ||
          (scope === "fragment" && !segmentId)
        }
        close={close}
      />
    </Card>
  );
}

export function EvidencePanel({
  info,
  id,
}: {
  info?: EvidenceInfo;
  id: string;
}) {
  const [note, set] = useState<EvidenceNote>();
  if (!info) return null;
  const { kind, reasoning, review, origin, fact } = info;
  return (
    <View style={{ gap: 8 }}>
      <Copy kind="label">
        {kind === "audio" ? "Testimonio familiar" : "Fuente documental"} ·{" "}
        {reasoningLabels[reasoning]}
      </Copy>
      <Copy kind="small">
        {reviewLabels[review]}
        {info.stale ? " · Dato modificado, vuelve a revisarlo" : ""}
      </Copy>
      {!!fact && <Copy>Hecho · {fact}</Copy>}
      {!!origin && <Copy>Procedencia · {origin}</Copy>}
      {info.independent >= 2 && (
        <Copy>Corroboración independiente · {info.independent} fuentes</Copy>
      )}
      {info.related.map((s) => (
        <Button
          secondary
          key={s.kind + s.claimId}
          label={"Mismo hecho · " + s.title}
          onPress={() =>
            s.kind === "audio"
              ? router.push({
                  pathname: "/memory/[id]",
                  params: { id: s.id, segment: s.segmentId },
                })
              : router.push({
                  pathname: "/document/[id]",
                  params: { id: s.id, citation: s.claimId },
                })
          }
        />
      ))}
      {!note ? (
        <Button
          secondary
          label="Valorar evidencia"
          onPress={() => set({ reasoning, review, origin, fact })}
        />
      ) : (
        <>
          <Choices
            labels={reasoningLabels}
            value={note.reasoning}
            choose={(v) => set({ ...note, reasoning: v })}
          />
          <Choices
            labels={reviewLabels}
            value={note.review}
            choose={(v) => set({ ...note, review: v })}
          />
          <Copy kind="small">
            Usa el mismo hecho para comparar citas y la misma procedencia para
            copias del mismo relato. Solo cuenta como independiente una fuente
            explícita revisada con cita original y procedencia distinta.
          </Copy>
          <TextInput
            accessibilityLabel="Hecho común"
            style={styles.input}
            placeholder="Hecho común"
            maxLength={180}
            value={note.fact}
            onChangeText={(fact) => set({ ...note, fact })}
          />
          <TextInput
            accessibilityLabel="Procedencia común"
            style={styles.input}
            placeholder="Procedencia común"
            maxLength={120}
            value={note.origin}
            onChangeText={(origin) => set({ ...note, origin })}
          />
          <PreviewCorrection
            input={{ action: "evidence", id, kind, note }}
            close={() => set(undefined)}
          />
        </>
      )}
    </View>
  );
}

import { useState } from "react";
import { View } from "react-native";
import { formatTime, type Conversation, type Segment } from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { request } from "../lib/api";
import {
  speakerContext,
  voiceMap,
  effectiveVoice,
} from "../lib/speaker-review";
import { Button, Card, Copy } from "./ui";
import { SpeakerReview } from "./SpeakerReview";
import { Participants } from "./Participants";

function useReview(c: Conversation) {
  const lib = useLibrary();
  const save = (body: object, route = "review") =>
    lib.run(async () => {
      try {
        await request(`/conversations/${c.id}/${route}`, {
          method: "PUT",
          body: JSON.stringify(body),
        });
      } finally {
        await lib.refresh();
      }
    });
  return { save, people: lib.data.people };
}

export function MemoryParticipants({ c }: { c: Conversation }) {
  const lib = useLibrary();
  const [saving, setSaving] = useState(false);
  const uploading = lib.uploadingIds.has(c.id);
  if (c.demo || !lib.actualData.people.length) return null;
  return (
    <>
      <Participants
        summary
        people={lib.actualData.people}
        selected={c.participantIds ?? []}
        disabled={saving || uploading}
        toggle={(personId, selected) => {
          setSaving(true);
          void lib.run(() => lib.changeParticipant(c.id, personId, selected))
            .finally(() => setSaving(false));
        }}
      />
      {uploading && <Copy kind="small">Podrás editar los participantes cuando termine la subida.</Copy>}
    </>
  );
}

export function MemoryReview({
  c,
  seek,
}: {
  c: Conversation;
  seek: (time: number) => void;
}) {
  const { save } = useReview(c);
  const { recording } = useLibrary();
  const [show, setShow] = useState(false);
  const p = c.summaryProposal;
  const segment = c.segments.find((s) => s.id === p?.segmentId);
  const history = c.summaryHistory ?? [];
  return (
    <>
      {p && segment && (
        <Card>
          <Copy kind="heading">Revisar la rama familiar</Copy>
          <Copy kind="label">Ahora</Copy>
          <Copy>{p.before}</Copy>
          <Copy kind="label">Propuesta</Copy>
          <Copy>{p.after}</Copy>
          <Copy>«{p.quote}»</Copy>
          {!recording && c.audioAvailable!==false && <Button
            secondary
            label={`Escuchar desde ${formatTime(segment.start)}`}
            onPress={() => seek(segment.start)}
          />}
          <Copy kind="small">
            Solo cambia este pasaje del resumen. Se conserva la versión anterior
            y el árbol queda intacto.
          </Copy>
          <Button
            label="Aceptar cambio de resumen"
            onPress={() =>
              void save({
                kind: "summary",
                revision: history[0]?.revision ?? 0,
                previous: c.summary,
                proposed: p.summary,
                segmentId: p.segmentId,
                quote: p.quote,
              })
            }
          />
        </Card>
      )}
      {!!history.length && (
        <Button
          secondary
          label={show ? "Ocultar versiones" : "Ver versiones anteriores"}
          onPress={() => setShow(!show)}
        />
      )}
      {show &&
        history.map((h) => (
          <Card key={h.revision}>
            <Copy kind="label">
              {new Date(h.createdAt).toLocaleString("es-ES")} · Antes del cambio{" "}
              {h.revision}
            </Copy>
            <Copy>{h.previous}</Copy>
          </Card>
        ))}
    </>
  );
}

export function VoiceEditor({
  c,
  segment,
  label,
}: {
  c: Conversation;
  segment?: Segment;
  label: string;
}) {
  const { save, people } = useReview(c);
  const [pending, setPending] = useState<{
    personId: string | null;
    inherit: boolean;
    revision: number;
  }>();
  const map = voiceMap(c);
  const voice = c.speakers?.find((v) => v.label === label);
  const selected = segment ? effectiveVoice(segment, map) : voice?.personId;
  const revision = segment
    ? (segment.voiceOverride?.revision ?? 0)
    : (voice?.revision ?? 0);
  const choose = (personId?: string, inherit = false) =>
    setPending({ personId: personId ?? null, inherit, revision });
  const affected = segment
    ? [segment]
    : c.segments.filter(
        (s) =>
          s.speaker === label && (!s.voiceOverride || s.voiceOverride.inherit),
      );
  const next = new Map(map);
  if (pending && !segment) {
    if (pending.personId) next.set(label, pending.personId);
    else next.delete(label);
  }
  return (
    <View style={{ gap: 8 }}>
      <SpeakerReview
        label={label}
        people={people}
        preferred={c.participantIds}
        selected={selected ?? undefined}
        assign={choose}
      />
      {segment && (
        <>
          {!selected && (
            <Button
              secondary
              label="Dejar sin identificar"
              onPress={() => choose()}
            />
          )}
          {segment.voiceOverride && !segment.voiceOverride.inherit && (
            <Button
              secondary
              label="Volver a la voz general"
              onPress={() => choose(undefined, true)}
            />
          )}
        </>
      )}
      {pending && (
        <Card>
          <Copy kind="heading">Revisar la atribución</Copy>
          {affected.map((s) => {
            const preview = segment ? { ...s, voiceOverride: pending } : s;
            return (
              <View key={s.id}>
                <Copy kind="small">
                  {formatTime(s.start)} · Antes ·{" "}
                  {speakerContext(s, map, people)}
                </Copy>
                <Copy>Después · {speakerContext(preview, next, people)}</Copy>
              </View>
            );
          })}
          <Copy kind="small">
            Esta lectura es orientativa. No crea parentescos ni cambia las
            citas.
          </Copy>
          <Button
            label="Confirmar voz"
            onPress={() =>
              void save(
                segment
                  ? { kind: "voice", segmentId: segment.id, ...pending }
                  : {
                      label,
                      personId: pending.personId,
                      revision: pending.revision,
                    },
                segment ? "review" : "speaker",
              ).then(() => setPending(undefined))
            }
          />
          <Button
            secondary
            label="Cancelar"
            onPress={() => setPending(undefined)}
          />
        </Card>
      )}
    </View>
  );
}

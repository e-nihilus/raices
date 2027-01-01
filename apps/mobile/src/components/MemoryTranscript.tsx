import type { Conversation, Segment } from "@raices/shared";
import { formatTime } from "@raices/shared";
import { Pressable, View } from "react-native";
import { speakerContext, voiceMap } from "../lib/speaker-review";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";
import { Clip } from "./Clip";
import { VoiceEditor } from "./ConversationReview";
import { Button, Card, Copy, colors } from "./ui";

export function MemoryTranscript({
  c,
  source,
  sourceId,
  playable,
  activeId,
  assignments,
  jump,
  correct,
  clearSource,
  editVoice,
  setEditVoice,
}: {
  c: Conversation;
  source?: Segment;
  sourceId?: string;
  playable: boolean;
  activeId?: string;
  assignments: ReturnType<typeof voiceMap>;
  jump: (time: number) => void;
  correct: () => void;
  clearSource: () => void;
  editVoice?: string;
  setEditVoice: (id?: string) => void;
}) {
  const lib = useLibrary();
  const { palette } = useDevice();
  return (
    <>
      <Copy kind="heading">Transcripción</Copy>
      {source ? (
        <>
          <Card
            style={
              playable && activeId === source.id
                ? {
                    backgroundColor: palette.mint,
                    borderColor: palette.primary,
                  }
                : undefined
            }
          >
            <Copy kind="heading">
              Fragmento original · {formatTime(source.start)}
            </Copy>
            <Copy kind="small">
              {speakerContext(source, assignments, lib.index.people)}
            </Copy>
            <Copy>{source.originalText ?? source.text}</Copy>
            {source.originalText != null && (
              <Copy kind="small">Versión corregida · {source.text}</Copy>
            )}
            {playable && (
              <Button
                secondary
                label={`Escuchar desde ${formatTime(source.start)}`}
                onPress={() => jump(source.start)}
              />
            )}
          </Card>

          {playable && c.media?.policy === "include" && (
            <Clip
              key={source.id + "-" + c.media.revision}
              id={c.id}
              segment={source}
            />
          )}
          {!c.demo && c.status === "ready" && (
            <Button
              secondary
              icon="edit-3"
              label="Corregir este fragmento"
              onPress={correct}
            />
          )}
          <Button
            label="Ver transcripción completa"
            icon="file-text"
            onPress={clearSource}
          />
        </>
      ) : (
        <>
          {!!sourceId && (
            <Copy>El fragmento enlazado ya no está disponible.</Copy>
          )}
          {c.segments.length ? (
            c.segments.map((s) => (
              <View key={s.id} style={{ gap: 8 }}>
                <Pressable
                  key={s.id}
                  disabled={!playable}
                  aria-selected={playable && activeId === s.id}
                  accessibilityState={{
                    selected: playable && activeId === s.id,
                    disabled: !playable,
                  }}
                  accessibilityRole="button"
                  onPress={() => jump(s.start)}
                >
                  <Card
                    style={{
                      ...(playable && activeId === s.id
                        ? {
                            backgroundColor: palette.mint,
                            borderColor: palette.primary,
                          }
                        : {}),
                      borderLeftWidth: 3,
                      borderLeftColor: palette.primary,
                    }}
                  >
                    <Copy kind="label" style={{ color: colors.primary }}>
                      {playable && activeId === s.id ? "▶ " : ""}
                      {formatTime(s.start)} ·{" "}
                      {speakerContext(s, assignments, lib.index.people)}
                    </Copy>
                    <Copy>{s.text}</Copy>
                    {s.originalText != null && (
                      <Copy kind="small">
                        {s.origin === "baseline"
                          ? "Texto conservado al migrar"
                          : "Transcripción inicial"}{" "}
                        · {s.originalText}
                      </Copy>
                    )}
                  </Card>
                </Pressable>
                {playable && c.media?.policy === "include" && (
                  <Clip
                    key={s.id + "-" + c.media.revision}
                    id={c.id}
                    segment={s}
                  />
                )}
                {!c.demo && (
                  <Button
                    secondary
                    label={
                      editVoice === s.id
                        ? "Cerrar edición de voz"
                        : "Corregir voz de este fragmento"
                    }
                    onPress={() =>
                      setEditVoice(editVoice === s.id ? undefined : s.id)
                    }
                  />
                )}
                {editVoice === s.id && (
                  <VoiceEditor c={c} label={formatTime(s.start)} segment={s} />
                )}
              </View>
            ))
          ) : (
            <Copy style={{ color: colors.muted }}>
              La transcripción aún no está disponible.
            </Copy>
          )}
          {playable && !!c.assistantRanges?.length && (
            <Card>
              <Copy kind="heading">Consultas de voz · Revisar audio</Copy>
              <Copy kind="small">
                Los fragmentos que coinciden con estas intervenciones se omiten
                de la transcripción y del análisis. Escucha el original para
                revisar las voces superpuestas.
              </Copy>
              {c.assistantRanges.map((range, index) => (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  onPress={() => jump(range.start)}
                >
                  <Copy kind="label">
                    {formatTime(range.start)} – {formatTime(range.end)} ·{" "}
                    {range.kind === "question"
                      ? "Pregunta"
                      : "Respuesta del asistente"}
                  </Copy>
                </Pressable>
              ))}
            </Card>
          )}
        </>
      )}
    </>
  );
}

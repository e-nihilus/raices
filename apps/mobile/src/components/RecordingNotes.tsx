import { useSyncExternalStore } from "react";
import { Pressable, View } from "react-native";
import {
  formatTime,
  noteCountLimit,
  noteTextLimit,
  type RecordingNote,
} from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { useDevice } from "../state/DevicePreferences";
import { Card, Copy, Field, Icon, styles } from "./ui";

export function NoteEditor() {
  const { recordingNotes: pad, recordingClock, busy } = useLibrary();
  const { palette } = useDevice();
  const { notes, draft } = useSyncExternalStore(
    pad.subscribe,
    pad.snapshot,
    pad.snapshot,
  );
  const ready = !!draft?.text.trim() && !busy;
  return (
    <View style={{ gap: 8 }}>
      <Copy kind="label">Notas de grabación</Copy>
      {notes.length < noteCountLimit ? (
        <View style={styles.row}>
          <Field
            style={[styles.input, { flex: 1, minWidth: 0 }]}
            accessibilityLabel="Nota de grabación"
            placeholder="Fecha o nombre"
            value={draft?.text ?? ""}
            editable={!busy}
            maxLength={noteTextLimit}
            onChangeText={(text) =>
              pad.edit(text, recordingClock.sample().durationMillis / 1000)
            }
            returnKeyType="done"
            onSubmitEditing={pad.add}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Añadir nota"
            disabled={!ready}
            accessibilityState={{ disabled: !ready }}
            onPress={pad.add}
            style={[
              styles.iconButton,
              {
                backgroundColor: palette.accent,
                opacity: ready ? 1 : 0.55,
                borderRadius: 14,
              },
            ]}
          >
            <Icon name="plus" color={palette.onAccent} />
          </Pressable>
        </View>
      ) : (
        <Copy kind="small">
          Has llegado al límite de {noteCountLimit} notas.
        </Copy>
      )}
      {draft?.text.trim() ? (
        <Copy kind="small">
          {formatTime(draft.at)} · Se guardará con el recuerdo.{" "}
          {draft.text.length}/{noteTextLimit}
        </Copy>
      ) : null}
      {notes.map((note, index) => (
        <View key={index} style={styles.row}>
          <Copy kind="small">{formatTime(note.at)}</Copy>
          <Copy style={{ flex: 1 }}>{note.text}</Copy>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Quitar nota ${index + 1} de ${formatTime(note.at)}`}
            style={styles.iconButton}
            disabled={busy}
            onPress={() => pad.remove(note)}
          >
            <Icon name="x" size={18} color={palette.muted} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

export function SavedNotes({
  notes,
  seek,
}: {
  notes?: RecordingNote[];
  seek?: (at: number) => void;
}) {
  if (!notes?.length) return null;
  return (
    <Card>
      <Copy kind="heading">Notas de grabación</Copy>
      <Copy kind="small">
        Anotaciones escritas durante la grabación. No forman parte de la
        transcripción.
      </Copy>
      {notes.map(({ at, text }, index) => (
        <View key={index} style={styles.row}>
          {seek ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Reproducir audio de la nota ${index + 1} desde ${formatTime(at)}`}
              onPress={() => seek(at)}
              style={[styles.row, { minHeight: 48 }]}
            >
              <Icon name="play-circle" size={20} />
              <Copy kind="label">{formatTime(at)}</Copy>
            </Pressable>
          ) : (
            <Copy kind="label">{formatTime(at)}</Copy>
          )}
          <Copy style={{ flex: 1 }}>{text}</Copy>
        </View>
      ))}
    </Card>
  );
}

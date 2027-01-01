import { DiscoverySummary } from "../components/DiscoverySummary";
import { InterviewReview } from "../components/InterviewReview";
import { audioSize } from "../lib/audio-files";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { formatTime, type Conversation } from "@raices/shared";
import { AudioPlayer } from "../components/AudioPlayer";
import { MemoryParticipants } from "../components/ConversationReview";
import { MediaAccess } from "../components/MediaAccess";
import { MemoryProcessing } from "../components/MemoryProcessing";
import { SavedNotes } from "../components/RecordingNotes";
import { SavedResults } from "../components/SavedResults";
import {
  Badge,
  Button,
  Card,
  Copy,
  Field,
  Icon,
  Screen,
  styles,
} from "../components/ui";
import { memoryStatus } from "../lib/memory-status";
import { saveReceipt } from "../lib/saved-memory";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";

function SavedTitle({ memory: c }: { memory: Conversation }) {
  const lib = useLibrary();
  const [draft, setDraft] = useState<string>();
  const [saving, setSaving] = useState(false);
  if (draft === undefined)
    return (
      <View style={styles.row}>
        <Copy kind="title" style={{ flex: 1 }}>
          {c.title}
        </Copy>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Editar título"
          style={styles.iconButton}
          onPress={() => setDraft(c.title)}
        >
          <Icon name="edit-3" />
        </Pressable>
      </View>
    );
  return (
    <View style={{ gap: 8 }}>
      <Field
        style={styles.input}
        accessibilityLabel="Título de la conversación"
        value={draft}
        editable={!saving}
        maxLength={180}
        onChangeText={setDraft}
        autoFocus
        selectTextOnFocus
      />
      <Button
        label="Guardar título"
        loading={saving}
        disabled={!draft.trim()}
        onPress={() => {
          setSaving(true);
          void lib
            .run(async () => {
              await lib.rename(c.id, draft);
              setDraft(undefined);
            })
            .finally(() => setSaving(false));
        }}
      />
      <Button
        secondary
        disabled={saving}
        label="Cancelar edición"
        onPress={() => setDraft(undefined)}
      />
    </View>
  );
}

export default function Saved() {
  const { id, subject } = useLocalSearchParams<{
    id: string;
    subject?: string;
  }>();
  const lib = useLibrary();
  const c = lib.actualData.conversations.find((item) => item.id === id);
  if (!c)
    return (
      <Screen>
        <Copy>No se encuentra el recuerdo.</Copy>
        <Button label="Volver al inicio" onPress={() => router.replace("/")} />
      </Screen>
    );
  return <Receipt key={c.id} memory={c} subject={subject} />;
}

function Receipt({
  memory: c,
  subject,
}: {
  memory: Conversation;
  subject?: string;
}) {
  const lib = useLibrary();
  const { palette } = useDevice();
  const [seek, setSeek] = useState<{ time: number; nonce: number }>();
  const { audio, uploading } = memoryStatus(c, lib.uploadingIds);
  const localUri = c.status === "local" ? c.audioUri : undefined;
  const [checked, setChecked] = useState<{ uri: string; available: boolean }>();
  useEffect(() => {
    if (!localUri) return;
    let active = true;
    void audioSize(localUri)
      .catch(() => null)
      .then((bytes) => {
        if (active) setChecked({ uri: localUri, available: !!bytes });
      });
    return () => {
      active = false;
    };
  }, [localUri]);
  if (localUri && checked?.uri !== localUri)
    return (
      <Screen title="Resumen de conversación">
        <Copy>Comprobando la copia local…</Copy>
      </Screen>
    );
  const receipt = saveReceipt(
    c,
    uploading,
    !localUri || checked?.available === true,
  );
  const play =
    audio || receipt.missing || lib.recording
      ? undefined
      : (time: number) =>
          setSeek((previous) => ({ time, nonce: (previous?.nonce ?? 0) + 1 }));
  const person = subject && lib.actualData.people.find((p) => p.id === subject);
  return (
    <Screen title="Resumen de conversación">
      <View style={{ gap: 8 }}>
        <View style={styles.row}>
          <Icon
            name={receipt.missing ? "alert-circle" : "check-circle"}
            color={receipt.missing ? palette.error : palette.success}
          />
          <Copy
            kind="label"
            accessibilityLiveRegion="polite"
            style={{ color: receipt.missing ? palette.error : palette.success }}
          >
            {receipt.title}
          </Copy>
        </View>
        <Copy kind="small" accessibilityLiveRegion="polite">
          {receipt.detail}
        </Copy>
        <SavedTitle memory={c} />
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          <Icon name="clock" size={18} />
          <Copy kind="small">
            {c.duration > 0
              ? "Duración · " + formatTime(c.duration)
              : "Duración no disponible"}
          </Copy>
          {!!audio && <Badge>{audio}</Badge>}
        </View>
      </View>
      {lib.actualData.people.length ? (
        <MemoryParticipants c={c} />
      ) : (
        <Copy kind="small">Sin participantes identificados</Copy>
      )}
      {play ? (
        seek ? (
          <AudioPlayer conversation={c} seek={seek} />
        ) : (
          <Button
            secondary
            label="Escuchar audio"
            icon="play-circle"
            onPress={() => play(0)}
          />
        )
      ) : lib.recording && !audio ? (
        <Copy kind="small">
          Podrás escuchar el audio cuando termine la grabación.
        </Copy>
      ) : null}
      {!receipt.missing && <MemoryProcessing memory={c} afterSave />}
      <View style={{ gap: 10 }}>
        <Button
          label="Ver recuerdo"
          icon="book-open"
          onPress={() =>
            router.replace({ pathname: "/memory/[id]", params: { id: c.id } })
          }
        />
        <Button
          secondary
          label="Grabar otra conversación"
          icon="mic"
          onPress={() => router.replace("/")}
        />
      </View>
      {!receipt.missing && !lib.demo && (
        <DiscoverySummary key={c.id} memory={c} />
      )}
      <InterviewReview key={"review-" + c.id} memory={c} />
      {c.status === "ready" && <SavedResults memory={c} play={play} />}
      <SavedNotes notes={c.recordingNotes} seek={play} />
      {!!subject && (
        <Card>
          <Copy>
            {person ? "Sobre " + person.name + " · " : ""}
            {c.status === "local"
              ? "Autoriza el vínculo cuando se haya subido el audio."
              : "Revisa los permisos del vínculo."}
          </Copy>
          <MediaAccess
            key={c.id + "-" + c.media?.revision}
            item={c}
            subject={subject}
          />
        </Card>
      )}
    </Screen>
  );
}

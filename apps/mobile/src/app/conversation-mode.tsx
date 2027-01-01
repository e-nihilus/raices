import { View } from "react-native";
import { RecordingModeSelector } from "../components/RecordingModeSelector";
import { RecordingNotice } from "../components/RecordingNotice";
import { Badge, Button, Copy, Screen } from "../components/ui";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";
import { useRecordingMode } from "../state/usePreferences";

export default function ConversationMode() {
  const { palette } = useDevice();
  const lib = useLibrary();
  const [mode, setMode] = useRecordingMode(lib.preferences.recordingMode);
  if (lib.recording)
    return (
      <Screen back title="Grabación en curso">
        <Copy>Termina la grabación antes de empezar otra.</Copy>
      </Screen>
    );
  return (
    <Screen back title="Modo grabación">
      <View style={{ gap: 10 }}>
        <Badge warm>⌂ MOMENTO EN FAMILIA</Badge>
        <Copy kind="title">¿Cómo prefieres acompañar esta charla?</Copy>
        <Copy style={{ color: palette.muted }}>
          Deja que la conversación fluya o permite que Origins sugiera preguntas
          con voz suave.
        </Copy>
      </View>
      <RecordingModeSelector detailed mode={mode} onSelect={setMode} />
      <Copy kind="small">
        Pide permiso a quienes participen antes de empezar a grabar.
      </Copy>
      <RecordingNotice />
      <Button
        label="Empezar conversación"
        icon="play"
        loading={lib.busy}
        onPress={() => void lib.run(() => lib.start(mode, { separate: true }))}
      />
      <Copy kind="small" style={{ textAlign: "center" }}>
        La entrevista necesita conexión. En directo, OpenAI recibe el audio del
        micrófono. También puedes elegir la entrevista por turnos.
      </Copy>
    </Screen>
  );
}

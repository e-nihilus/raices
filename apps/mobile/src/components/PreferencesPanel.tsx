import { AiConsent } from "./AiConsent";
import { TreeRebuild } from "./TreeRebuild";
import {useDevice} from "../state/DevicePreferences";
import { Pressable, View } from "react-native";
import { defaultPreferences, type Preferences } from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Card, Copy, Icon, colors, styles } from "./ui";

const panels = {
  recording: [
    {
      key: "keepAudio",
      title: "Conservar el audio",
      description: "Se aplica a las próximas subidas, incluidas entrevistas e importaciones. Si eliges solo texto, se elimina la copia de la app al sincronizar y el audio temporal del servidor al terminar el procesamiento, incluso si falla. No podrás volver a escucharlo. Las grabaciones anteriores no cambian.",
      options: [[true,"Audio y transcripción"],[false,"Solo transcripción"]],
    },
    {
      key: "recordingMode",
      title: "Al empezar una conversación",
      description:
        "Puedes cambiar de modo antes de grabar. El micrófono solo se activa cuando pulses empezar.",
      options: [
        ["listen", "Escuchar"],
        ["interview", "Entrevistar"],
      ],
    },
    {
      key: "silenceSeconds",
      title: "Pausa en entrevistas naturales",
      description:
        "Solo para la opción natural de la entrevista por turnos. La voz en directo detecta cuándo terminas de hablar.",
      options: [
        [8, "8 segundos"],
        [15, "15 segundos"],
      ],
    },
  ],
  intelligence: [
    {
      key: "autoSend",
      title: "Grabaciones, entrevistas en directo e importaciones",
      description:
        "Elige cuándo subir la grabación completa de Escuchar, un audio importado o la copia de un directo. ElevenLabs transcribe el audio y OpenAI analiza el texto con datos familiares.",
      options: [
        [true, "Enviar automáticamente"],
        [false, "Enviar cuando yo decida"],
      ],
    },
    {
      key: "summaryStyle",
      title: "Extensión de los resúmenes",
      description:
        "Para nuevos resúmenes de conversaciones y entrevistas. La IA conserva las dudas y las versiones distintas, incluso en los resúmenes breves.",
      options: [
        ["brief", "Breve"],
        ["standard", "Normal"],
        ["detailed", "Detallado"],
      ],
    },
  ],
  tree: [
    {
      key: "treeView",
      title: "Vista inicial en Familia",
      description:
        "Elige el encuadre del árbol. Podrás acercarte y moverte como siempre.",
      options: [
        ["auto", "Automática"],
        ["reference", "Centrada en mi ficha"],
        ["fit", "Árbol completo"],
      ],
    },
    {
      key: "inferredNames",
      title: "Apellidos deducidos",
      description:
        "Los apellidos sugeridos llevan un asterisco. Ocultarlos no cambia los datos de las fichas.",
      options: [
        [true, "Mostrar sugerencias"],
        [false, "Solo nombres registrados"],
      ],
    },
    {
      key: "kinshipLabels",
      title: "Parentescos en las tarjetas",
      description:
        "Muestra la relación de cada persona contigo a partir de tu ficha de referencia.",
      options: [
        [true, "Mostrar parentescos"],
        [false, "Ocultar parentescos"],
      ],
    },
  ],
} as const satisfies Record<
  string,
  readonly {
    [K in keyof Preferences]: {
      key: K;
      title: string;
      description: string;
      options: readonly (readonly [Preferences[K], string])[];
    };
  }[keyof Preferences][]
>;
function Panel({ section }: { section: keyof typeof panels }) {
  const {palette}=useDevice();
  const {
    preferences,
    preferenceStatus: status,
    updatePreferences,
    data,
  } = useLibrary();
  const items = panels[section];
  if (status === "failed")
    return (
      <Card>
        <Copy>
          No se han podido confirmar tus preferencias. Comprueba la conexión y
          vuelve a cargarlas.
        </Copy>
        <Button
          label="Volver a cargar"
          onPress={() => void updatePreferences()}
        />
      </Card>
    );
  if (status === "loading") return <Copy>Cargando preferencias…</Copy>;
  const saving = status === "saving";
  return (
    <>
      <Copy kind="small" accessibilityLiveRegion="polite">
        {saving
          ? "Guardando…"
          : "Los cambios se guardan automáticamente en tu cuenta."}
      </Copy>
      {section === "intelligence" && <AiConsent />}
      {items.map((item) => (
        <Card key={item.key}>
          <Copy kind="heading">{item.title}</Copy>
          <Copy kind="small">{item.description}</Copy>
          {item.options.map(([value, label]) => {
            const disabled = saving || (item.key === "autoSend" && value === true && preferences.aiConsent !== "v1");
            const selected = preferences[item.key] === value;
            return (
              <Pressable
                key={label}
                accessibilityRole="radio"
                aria-checked={selected}
                accessibilityLabel={label}
                accessibilityState={{
                  selected,
                  checked: selected,
                  disabled,
                }}
                disabled={disabled}
                onPress={() => {
                  if (!selected) void updatePreferences({ [item.key]: value });
                }}
                style={({ pressed }) => [
                  styles.row,
                  {
                    paddingHorizontal: 14,
                    minHeight: 48,
                    paddingVertical: 10,
                    borderRadius: 15,
                    backgroundColor: selected ? palette.mint : palette.soft,
                    opacity: pressed ? 0.65 : 1,
                  },
                ]}
              >
                <Copy
                  kind="label"
                  style={{
                    flex: 1,
                    color: selected ? colors.primary : colors.muted,
                  }}
                >
                  {label}
                </Copy>
                <Icon
                  name={selected ? "check-circle" : "circle"}
                  size={19}
                  color={selected ? colors.primary : colors.muted}
                />
              </Pressable>
            );
          })}
          {item.key === "treeView" &&
            preferences.treeView === "reference" &&
            !data.referencePersonId && (
              <Copy kind="small">
                Hasta que elijas tu ficha se usará la vista automática.
              </Copy>
            )}
          {item.key === "autoSend" && (
            <View style={{ gap: 6 }}>
              {!preferences.autoSend && (
                <Copy kind="small">
                  Si borras los datos de la app o del navegador puedes perder
                  los audios que no hayas enviado.
                </Copy>
              )}
              <Copy kind="small">
                Incluso en modo manual, las entrevistas, las consultas de voz,
                los documentos y el dictado se procesan al usarlos.
              </Copy>
            </View>
          )}
        </Card>
      ))}
      <Button
        secondary
        label="Restablecer esta sección"
        icon="refresh-cw"
        disabled={
          saving ||
          items.every(({ key }) => preferences[key] === defaultPreferences[key])
        }
        onPress={() =>
          void updatePreferences(
            Object.fromEntries(
              items.map(({ key }) => [key, defaultPreferences[key]]),
            ),
          )
        }
      />
    </>
  );
}
export const RecordingSettings = () => <Panel section="recording" />;
export const AISettings = () => <Panel section="intelligence" />;
export const TreeSettings = () => <><Panel section="tree" /><TreeRebuild /></>;

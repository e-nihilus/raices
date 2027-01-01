import type { Preferences } from "@raices/shared";
import { Pressable, View } from "react-native";
import { useDevice } from "../state/DevicePreferences";
import { Card, Copy, Icon, colors, styles } from "./ui";

const options = [
  {
    value: "listen",
    label: "Escuchar",
    icon: "headphones",
    detail: "Graba sin interrupciones",
  },
  {
    value: "interview",
    label: "Entrevistar",
    icon: "message-circle",
    detail: "Origins conversa contigo",
  },
] as const;
type Mode = Preferences["recordingMode"];
export function RecordingModeSelector({
  mode,
  onSelect,
  detailed = false,
}: {
  mode: Mode;
  onSelect: (value: Mode) => void;
  detailed?: boolean;
}) {
  const { palette } = useDevice();
  const choices = options.map((option) => {
    const active = mode === option.value;
    const select = () => onSelect(option.value);
    const listening = option.value === "listen";
    const accent = listening ? palette.primary : palette.warning;
    const tint = listening ? palette.mint : palette.warm;
    if (detailed)
      return (
        <Pressable
          key={option.value}
          accessibilityRole="radio"
          aria-checked={active}
          accessibilityState={{ checked: active }}
          onPress={select}
        >
          <Card
            style={{
              backgroundColor: active ? tint : palette.card,
              borderColor: active ? accent : palette.line,
              gap: 16,
            }}
          >
            <View style={[styles.row, { justifyContent: "space-between" }]}>
              <View
                style={[
                  styles.logo,
                  !listening && { backgroundColor: palette.warm },
                ]}
              >
                {listening ? (
                  <Icon name="headphones" size={25} />
                ) : (
                  <Icon name="star" size={23} color={palette.warning} />
                )}
              </View>
              {active && (
                <View
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 18,
                    backgroundColor: accent,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="check" size={18} color={palette.card} />
                </View>
              )}
            </View>
            <View style={{ gap: 6 }}>
              <Copy kind="heading">Modo {option.label}</Copy>
              {listening ? (
                <>
                  {" "}
                  <Copy kind="small" style={{ color: palette.warning }}>
                    RECOMENDADO PARA SOBREMESAS ESPONTÁNEAS
                  </Copy>
                  <Copy>
                    Grabación discreta e ininterrumpida: el móvil permanece
                    sobre la mesa sin emitir sonidos.
                  </Copy>
                </>
              ) : (
                <>
                  {" "}
                  <Copy kind="small" style={{ color: palette.primary }}>
                    GUIADO CON IA CARIÑOSA
                  </Copy>
                  <Copy>
                    Origins hace una pregunta en voz alta, graba vuestra
                    respuesta y propone la siguiente según lo que habéis
                    contado.
                  </Copy>
                </>
              )}
            </View>
            {listening ? (
              <Copy kind="small">
                ● Ideal para charlar con café y fotos viejas sin distracciones.
              </Copy>
            ) : (
              <Card
                style={{
                  padding: 14,
                  backgroundColor: palette.soft,
                  borderWidth: 0,
                }}
              >
                <Copy style={{ fontFamily: "NewsreaderItalic" }}>
                  “¿Cómo era la casa de tu madre en Jaén?”
                </Copy>
              </Card>
            )}
          </Card>
        </Pressable>
      );
    return (
      <Pressable
        testID={"record-mode-" + option.value}
        key={option.value}
        accessibilityRole="button"
        aria-selected={active}
        accessibilityState={{ selected: active }}
        accessibilityLabel={option.label}
        accessibilityHint={option.detail}
        onPress={select}
        style={({ pressed }) => ({
          flexGrow: 1,
          flexBasis: 132,
          alignItems: "center",
          padding: 10,
          borderRadius: 16,
          borderWidth: 2,
          borderColor: active ? palette.primary : palette.control,
          backgroundColor: pressed || active ? palette.mint : palette.card,
          gap: 5,
        })}
      >
        <Icon name={option.icon} size={24} />
        {active && (
          <View style={{ position: "absolute", top: 10, right: 10 }}>
            <Icon name="check-circle" size={16} />
          </View>
        )}
        <Copy
          kind="label"
          style={{
            textAlign: "center",
            color: colors.primary,
            fontSize: 17,
          }}
        >
          {option.label}
        </Copy>
        <Copy
          kind="small"
          style={{ textAlign: "center", fontSize: 14, lineHeight: 20 }}
        >
          {option.detail}
        </Copy>
      </Pressable>
    );
  });

  return detailed ? (
    <>{choices}</>
  ) : (
    <View
      style={{
        width: "100%",
        gap: 10,
        flexDirection: "row",
        flexWrap: "wrap",
      }}
    >
      {choices}
    </View>
  );
}

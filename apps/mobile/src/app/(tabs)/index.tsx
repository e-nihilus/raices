import { assistantName, followSeconds } from "../../lib/voice-dialogue";
import { wakePhrase } from "../../lib/wake-phrase";
import { useState } from "react";
import { useDevice } from "../../state/DevicePreferences";
import { Participants } from "../../components/Participants";
import { useRecordingMode } from "../../state/usePreferences";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import {
  Button,
  Card,
  Copy,
  Icon,
  Screen,
  colors,
  styles,
} from "../../components/ui";
import { MemoryCard } from "../../components/MemoryCard";
import { demoUser } from "../../lib/demo";
import { useLibrary } from "../../state/LibraryProvider";
import { DailyPrompt } from "../../components/DailyPrompt";
export default function Home() {
  const { palette, prefs, reduced } = useDevice();
  const lib = useLibrary();
  const [withVoice, setWithVoice] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [mode, setMode] = useRecordingMode(lib.preferences.recordingMode);
  return (
    <Screen>
      <View style={{ gap: 14 }}>
        <Copy kind="title">Grabar un recuerdo</Copy>
        <View
          style={{
            width: "100%",
            gap: 10,
            flexDirection: "row",
            flexWrap: "wrap",
          }}
        >
          {(
            [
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
            ] as const
          ).map((option) => {
            const active = mode === option.value;
            return (
              <Pressable
                testID={"record-mode-" + option.value}
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={option.label}
                accessibilityHint={option.detail}
                onPress={() => setMode(option.value)}
                style={({ pressed }) => ({
                  flexGrow: 1,
                  flexBasis: 132,
                  alignItems: "center",
                  padding: 10,
                  borderRadius: 16,
                  borderWidth: 2,
                  borderColor: active ? palette.primary : palette.control,
                  backgroundColor:
                    pressed || active ? palette.mint : palette.card,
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
          })}
        </View>
        {!lib.demo && !lib.recording && (
          <Participants
            people={lib.data.people}
            selected={lib.participantIds}
            toggle={(id, selected) =>
              lib.setParticipantIds((prev) =>
                selected
                  ? [...new Set([...prev, id])]
                  : prev.filter((x) => x !== id),
              )
            }
          />
        )}
        {lib.pilot.voice && mode === "listen" && (
          <>
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: withVoice }}
              onPress={() => {
                setHandsFree(false);
                setWithVoice((value) => !value);
              }}
              style={[styles.row, { padding: 12 }]}
            >
              <Icon name={withVoice ? "check-circle" : "circle"} />
              <Copy kind="label">
                Consultas por voz · {withVoice ? "Activadas" : "Desactivadas"}
              </Copy>
            </Pressable>
            {withVoice && lib.pilot.wake && (
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: handsFree }}
                onPress={() => setHandsFree((value) => !value)}
                style={[styles.row, { padding: 12 }]}
              >
                <Icon name={handsFree ? "check-circle" : "circle"} />
                <Copy kind="label">Activar con «{wakePhrase}» · Prueba</Copy>
              </Pressable>
            )}
            {handsFree && lib.pilot.wake && (
              <Copy kind="small">
                Antes de grabar, repite la frase dos veces. El ajuste es local y
                dura esta sesión. Un sonido parecido podría activar una
                consulta. Todos podrán oír las respuestas. Durante{" "}
                {followSeconds} segundos tras cada respuesta, la siguiente
                intervención se enviará a ElevenLabs como repregunta. Di
                «Gracias, {assistantName}» para cerrar.
              </Copy>
            )}
            {withVoice && (
              <Copy kind="small">
                Mantén la app abierta. Di «Marca este momento» o «Deshaz la
                última marca». Al preguntar, ElevenLabs recibe el audio de la
                consulta y el texto de la respuesta. La grabación se procesa
                según tus ajustes.
              </Copy>
            )}
          </>
        )}
        <View
          style={{
            alignSelf: "center",
            padding: 8,
            borderRadius: 120,
            backgroundColor: palette.mint,
            marginTop: 4,
          }}
        >
          <Pressable
            disabled={lib.busy || !lib.loaded}
            accessibilityRole="button"
            accessibilityLabel={
              mode === "listen"
                ? "Empezar a grabar en modo Escuchar"
                : "Empezar a grabar en modo Entrevistar"
            }
            accessibilityState={{ disabled: lib.busy || !lib.loaded }}
            onPress={() =>
              void lib.run(() => lib.start(mode, withVoice, handsFree))
            }
            style={({ pressed }) => ({
              minWidth: 136 * prefs.scale,
              minHeight: 136 * prefs.scale,
              padding: 12,
              aspectRatio: 1,
              borderRadius: 120,
              backgroundColor: pressed ? palette.pressed : palette.accent,
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              opacity: lib.busy ? 0.65 : 1,
              transform: [{ scale: pressed && !reduced ? 0.96 : 1 }],
            })}
          >
            <Icon name="mic" color="white" size={46} />
            <Copy
              kind="label"
              style={{ color: "white", fontSize: 18, lineHeight: 26 }}
            >
              Grabar
            </Copy>
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="O subir un archivo de audio"
          onPress={() => void lib.run(lib.importAudio)}
          style={[
            styles.row,
            { alignSelf: "center", minHeight: 48, paddingHorizontal: 12 },
          ]}
        >
          <Icon name="upload-cloud" size={21} />
          <Copy kind="label" style={{ color: colors.primary }}>
            Importar audio
          </Copy>
        </Pressable>
        {!lib.demo && mode === "listen" && !lib.preferences.autoSend && (
          <Copy kind="small">
            El audio se guardará aquí hasta que decidas enviarlo.
          </Copy>
        )}
        {!lib.demo && mode === "interview" && (
          <Copy kind="small">
            En directo, OpenAI escucha tu voz y te hace preguntas. Tú decides
            cuándo empezar.
          </Copy>
        )}
        <View
          style={[
            styles.row,
            {
              alignItems: "flex-start",
              paddingTop: 12,
              borderTopWidth: 1,
              borderColor: palette.line,
            },
          ]}
        >
          <Icon name="shield" size={19} />
          <Copy kind="small">
            Antes de grabar, pide permiso a todos para guardar la conversación
            familiar.
          </Copy>
        </View>
      </View>
      <DailyPrompt key={lib.demo ? "demo" : (lib.user ?? "local")} />
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Copy kind="heading" style={{ flex: 1 }}>
          Últimos recuerdos
        </Copy>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/memories")}
          style={{ padding: 10, minHeight: 48, justifyContent: "center" }}
        >
          <Copy kind="small" style={{ color: colors.primary }}>
            Ver todos →
          </Copy>
        </Pressable>
      </View>
      {lib.data.conversations.slice(0, 2).map((c) => (
        <MemoryCard compact key={c.id} memory={c} />
      ))}
      {!lib.data.conversations.length && (
        <Card>
          <Copy kind="heading">Tu historia empieza aquí</Copy>
          <Copy style={{ color: colors.muted }}>
            Graba la primera conversación. Puedes guardar el audio incluso sin
            conexión.
          </Copy>
          <Button
            label="Ver perfil de ejemplo"
            secondary
            icon="book-open"
            onPress={() => {
              lib.setDemo(true);
              router.push({
                pathname: "/person/[id]",
                params: { id: demoUser.personId },
              });
            }}
          />
        </Card>
      )}
    </Screen>
  );
}

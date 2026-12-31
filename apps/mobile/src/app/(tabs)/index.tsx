import { RecordingNotice } from "../../components/RecordingNotice";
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
  const [showHelp, setShowHelp] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [confirmVoice, setConfirmVoice] = useState(false);
  const [mode, setMode] = useRecordingMode(lib.preferences.recordingMode);
  if (lib.recording)
    return (
      <Screen>
        <Copy kind="heading">Grabación en curso</Copy>
        <Copy>
          Puedes consultar tu familia y tus recuerdos mientras grabas.
        </Copy>
        <Button
          label="Volver a la grabación"
          icon="mic"
          onPress={() => router.push("/recording")}
        />
        <Button
          secondary
          label="Ver familia"
          icon="users"
          onPress={() => router.navigate("/family")}
        />
        <DailyPrompt key={lib.demo ? "demo" : (lib.user ?? "local")} />
      </Screen>
    );
  if (confirmVoice && mode === "listen" && lib.pilot.wake) {
    const begin = (session: boolean) => {
      setConfirmVoice(false);
      void lib.run(() => lib.start("listen", { handsFree: true, session }));
    };
    return (
      <Screen title="Consultas por voz">
        <Copy kind="heading">¿Usar también esta conversación?</Copy>
        <RecordingNotice />
        <Copy>
          Si todos están de acuerdo, Origins puede recordar lo que vayáis
          contando. Para hacerlo, enviará partes de la charla a ElevenLabs para
          pasarlas a texto, aunque nadie pregunte. Esto consume parte de tu
          cuota de IA.
        </Copy>
        <Copy kind="small">
          Al terminar se borra el texto temporal de la charla. Las preguntas y
          respuestas que se oigan pueden quedar en la grabación.
        </Copy>
        <Copy kind="small">
          Elijas lo que elijas, ElevenLabs recibe el audio de las preguntas y el
          texto de las respuestas. Un sonido parecido a «{wakePhrase}» también
          podría activar una pregunta.
        </Copy>
        <Button
          label="Usar conversación y archivo"
          onPress={() => begin(true)}
        />
        <Button
          secondary
          label="Usar solo el archivo"
          onPress={() => begin(false)}
        />
        <Button
          secondary
          label="Volver"
          onPress={() => setConfirmVoice(false)}
        />
      </Screen>
    );
  }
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
        {!lib.demo && (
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
        {lib.pilot.wake && mode === "listen" && (
          <>
            <View style={styles.row}>
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel={`Consultas con «${wakePhrase}»`}
                accessibilityState={{ checked: handsFree }}
                aria-checked={handsFree}
                onPress={() => setHandsFree((value) => !value)}
                style={[styles.row, { padding: 12, flexShrink: 1 }]}
              >
                <Icon name={handsFree ? "check-circle" : "circle"} />
                <Copy kind="label" style={{ flexShrink: 1 }}>
                  Consultas con «{wakePhrase}»
                </Copy>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cómo funcionan las consultas por voz"
                accessibilityState={{ expanded: showHelp }}
                aria-expanded={showHelp}
                onPress={() => setShowHelp((value) => !value)}
                style={{ padding: 12 }}
              >
                <Icon name="help-circle" size={20} />
              </Pressable>
            </View>
            {showHelp && (
              <Card>
                <Copy kind="small">
                  Mientras grabas, di «{wakePhrase}, ¿dónde nació Carmen?».
                  Origins responde en voz alta. Si no lo sabe, te lo dirá.
                </Copy>
                <Copy kind="small">
                  Con la app abierta, puedes preguntar por tu familia o por lo
                  que lleváis hablado. Di «{wakePhrase}, recuerda este momento»
                  para destacar una historia.
                </Copy>
                <Copy kind="small">
                  Tras cada respuesta, Origins escucha {followSeconds} segundos
                  más por si alguien quiere preguntar algo. Di «Gracias,{" "}
                  {assistantName}» para cerrar la consulta.
                </Copy>
              </Card>
            )}
          </>
        )}
        <RecordingNotice />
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
              mode === "listen" && handsFree && lib.pilot.wake
                ? setConfirmVoice(true)
                : void lib.run(() => lib.start(mode))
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
            La grabación completa se queda aquí hasta que la envíes. Las consultas de voz usan conexión mientras estén activas.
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

import {assistantName,followSeconds} from "../../lib/voice-dialogue";
import {wakePhrase} from "../../lib/wake-phrase";
import {useState} from "react";
import {useDevice} from "../../state/DevicePreferences";
import { Participants } from "../../components/Participants";
import { useRecordingMode } from "../../state/usePreferences";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import {
  Badge,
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
  const {palette}=useDevice();
  const lib = useLibrary();
  const [withVoice,setWithVoice]=useState(false);
  const [handsFree,setHandsFree]=useState(false);
  const [mode, setMode] = useRecordingMode(lib.preferences.recordingMode);
  return (
    <Screen>
      <View style={{ alignItems: "center", gap: 13, paddingTop: 6 }}>
        <Badge>♧ EL SANTUARIO DE LA MEMORIA</Badge>
        <Copy kind="title" style={{ textAlign: "center", maxWidth: 340 }}>
          Cada conversación{"\n"}guarda una historia
        </Copy>
      </View>
      <View
        style={{
          alignItems: "center",
          paddingTop: 24,
          paddingBottom: 8,
          gap: 8,
        }}
      >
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
                detail: "Solo grabar",
              },
              {
                value: "interview",
                label: "Entrevistar",
                icon: "message-circle",
                detail: "Voz en directo",
              },
            ] as const
          ).map((option) => {
            const active = mode === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={option.label}
                accessibilityHint={option.detail}
                onPress={() => setMode(option.value)}
                style={({ pressed }) => ({
                  flexGrow: 1,
                  flexBasis: 142,
                  alignItems: "center",
                  padding: 12,
                  borderRadius: 20,
                  borderWidth: 2,
                  borderColor: active ? colors.primary : palette.line,
                  backgroundColor: pressed
                    ? palette.mint
                    : active
                      ? palette.soft
                      : palette.card,
                  gap: 5,
                })}
              >
                <Icon name={active ? "check-circle" : option.icon} />
                <Copy kind="label" style={{ textAlign: "center" }}>
                  {option.label}
                </Copy>
                <Copy kind="small" style={{ textAlign: "center" }}>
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
        {lib.pilot.voice&&mode==="listen"&&<>
          <Pressable accessibilityRole="switch" accessibilityState={{checked:withVoice}} onPress={()=>{setHandsFree(false);setWithVoice(value=>!value)}} style={[styles.row,{padding:12}]}>
            <Icon name={withVoice?"check-circle":"circle"}/><Copy kind="label">Consultas por voz · {withVoice?"Activadas":"Desactivadas"}</Copy>
          </Pressable>
          {withVoice&&lib.pilot.wake&&<Pressable accessibilityRole="switch" accessibilityState={{checked:handsFree}} onPress={()=>setHandsFree(value=>!value)} style={[styles.row,{padding:12}]}>
            <Icon name={handsFree?"check-circle":"circle"}/><Copy kind="label">Activar con «{wakePhrase}» · Prueba</Copy>
          </Pressable>}
          {handsFree&&lib.pilot.wake&&<Copy kind="small">Antes de grabar, repite la frase dos veces. El ajuste es local y dura esta sesión. Un sonido parecido podría activar una consulta. Todos podrán oír las respuestas. Durante {followSeconds} segundos tras cada respuesta, la siguiente intervención se enviará a ElevenLabs como repregunta. Di «Gracias, {assistantName}» para cerrar.</Copy>}
          {withVoice&&<Copy kind="small">Mantén la app abierta. Di «Marca este momento» o «Deshaz la última marca». Al preguntar, ElevenLabs recibe el audio de la consulta y el texto de la respuesta. La grabación se procesa según tus ajustes.</Copy>}
        </>}
        <View
          style={{
            maxWidth: "100%",
            width: 254,
            height: 254,
            borderRadius: 140,
            backgroundColor: palette.soft,
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <View
            style={{
              width: 224,
              height: 224,
              borderRadius: 120,
              backgroundColor: palette.mint,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <View
              style={{
                width: 194,
                height: 194,
                borderRadius: 100,
                backgroundColor: palette.mint,
                justifyContent: "center",
                alignItems: "center",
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
                onPress={() => void lib.run(() => lib.start(mode,withVoice,handsFree))}
                style={({ pressed }) => ({
                  width: 184,
                  height: 184,
                  borderRadius: 92,
                  backgroundColor: colors.sage,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 13,
                  transform: [{ scale: pressed ? 0.96 : 1 }],
                  opacity: lib.busy ? 0.5 : 1,
                  boxShadow: "0px 8px 18px rgba(56,86,69,0.18)",
                })}
              >
                <View
                  style={{
                    width: 170,
                    height: 170,
                    borderRadius: 85,
                    borderWidth: 2,
                    borderColor: "#87a18f",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 12,
                  }}
                >
                  <View
                    style={{
                      width: 62,
                      height: 62,
                      borderRadius: 32,
                      backgroundColor: "#64806e",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="mic" color="white" size={35} />
                  </View>
                  <Copy kind="label" style={{ color: "white" }}>
                    Grabar
                  </Copy>
                </View>
              </Pressable>
            </View>
          </View>
        </View>
        <Copy
          kind="label"
          style={{ fontSize: 18, color: colors.primary, marginTop: 8 }}
        >
          Empezar a grabar
        </Copy>
        {!lib.demo && mode==="listen" && !lib.preferences.autoSend && <Copy kind="small">El audio se guardará aquí hasta que decidas enviarlo.</Copy>}
        {!lib.demo && mode==="interview" && <Copy kind="small">En directo, OpenAI escucha tu voz y te hace preguntas. Tú decides cuándo empezar.</Copy>}
        <Copy kind="small">Antes de grabar, pide permiso a quienes participen.</Copy>
        <Button
          secondary
          label="O subir un archivo de audio"
          icon="upload-cloud"
          onPress={() => void lib.run(lib.importAudio)}
          style={{ minHeight: 46, marginTop: 12, backgroundColor: palette.soft }}
        />
      </View>
      <Card style={{ backgroundColor: palette.soft, borderWidth: 0 }}>
        <View style={styles.row}>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 24,
              backgroundColor: palette.mint,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="shield" />
          </View>
          <View style={{ flex: 1 }}>
            <Copy kind="label">Un espacio de respeto mutuo</Copy>
            <Copy kind="small">
              Asegúrate de que todos en la mesa aceptan guardar esta
              conversación familiar.
            </Copy>
          </View>
        </View>
      </Card>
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
        <MemoryCard key={c.id} memory={c} />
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
      <Copy
        style={{
          textAlign: "center",
          fontFamily: "NewsreaderItalic",
          fontSize: 24,
          lineHeight: 32,
          color: colors.primary,
          paddingVertical: 8,
        }}
      >
        “Las voces queridas nunca se olvidan.”
      </Copy>
    </Screen>
  );
}

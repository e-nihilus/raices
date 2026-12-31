import { useEffect, useState } from "react";
import { Modal, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { onConsentRequired } from "../lib/api";
import sections from "../lib/privacy.json";
import { useLibrary } from "../state/LibraryProvider";
import { useDevice } from "../state/DevicePreferences";
import { Button, Card, Copy } from "./ui";

export function PrivacyNotice() {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Button
        secondary
        label={
          open
            ? "Cerrar política de privacidad"
            : "Política de privacidad · borrador"
        }
        onPress={() => setOpen(!open)}
      />
      {open &&
        sections.map(([title, body]) => (
          <View key={title} style={{ gap: 6 }}>
            <Copy kind="heading">{title}</Copy>
            <Copy>{body}</Copy>
          </View>
        ))}
    </Card>
  );
}

export function AiConsent({ prompt = false }: { prompt?: boolean }) {
  const { preferences, preferenceStatus, updatePreferences } = useLibrary();
  const allowed = preferences.aiConsent === "v1";
  const failed = preferenceStatus === "failed";
  return (
    <Card>
      <Copy kind="heading">
        {allowed
          ? "Análisis con IA autorizado"
          : "¿Permites que Origins use IA?"}
      </Copy>
      <Copy>
        ElevenLabs recibe audio para transcribirlo y texto para leerlo. OpenAI
        recibe transcripciones, datos familiares, imágenes y documentos para
        responder preguntas y proponer relaciones. En entrevistas en directo
        también recibe audio.
      </Copy>
      <Copy>
        El permiso se aplica a tu cuenta, incluidos análisis posteriores de
        material enviado y búsquedas externas que solicites. El envío automático
        de grabaciones se activa por separado.
      </Copy>
      <Copy kind="small">
        Puedes grabar sin IA en Escuchar con las consultas de voz desactivadas.
        Las consultas y entrevistas usan IA incluso en modo manual.
        Retirar el permiso no borra lo enviado. Hazlo en Ajustes →
        Privacidad y permisos. Finaliza los directos abiertos. Los envíos
        iniciados pueden terminar. Si vuelves a autorizar la IA, los trabajos
        pendientes del servidor podrán reanudarse.
      </Copy>
      {failed && (
        <Copy>
          No se ha podido confirmar tu elección. Comprueba la conexión y vuelve
          a consultar el estado.
        </Copy>
      )}
      <Button
        secondary={allowed}
        disabled={!failed && preferenceStatus !== "ready"}
        label={
          failed
            ? "Consultar estado"
            : preferenceStatus === "saving"
              ? "Guardando…"
              : allowed
                ? "Retirar permiso y desactivar envíos automáticos"
                : "Autorizo el uso de IA"
        }
        onPress={() =>
          void updatePreferences(
            failed ? undefined : { aiConsent: allowed ? "off" : "v1" },
          )
        }
      />
      {prompt && allowed && (
        <Copy accessibilityLiveRegion="polite">
          Permiso guardado. Vuelve a iniciar la acción para enviar el contenido.
        </Copy>
      )}
    </Card>
  );
}

export function ConsentPrompt({ user }: { user: string }) {
  const [open, setOpen] = useState(false);
  const { preferences, updatePreferences } = useLibrary();
  const { palette } = useDevice();
  const insets = useSafeAreaInsets();
  useEffect(
    () =>
      onConsentRequired((id) => {
        if (id === user) {
          setOpen(true);
          void updatePreferences();
        }
      }),
    [user, updatePreferences],
  );
  if (!open) return null;
  return (
    <Modal visible animationType="none" onRequestClose={() => setOpen(false)}>
      <ScrollView
        style={{ backgroundColor: palette.bg }}
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 24,
          gap: 16,
        }}
      >
        <Copy kind="heading">El envío se ha detenido</Copy>
        <AiConsent prompt />
        <Button
          secondary
          label={preferences.aiConsent === "v1" ? "Volver" : "Continuar sin IA"}
          onPress={() => setOpen(false)}
        />
        <PrivacyNotice />
      </ScrollView>
    </Modal>
  );
}

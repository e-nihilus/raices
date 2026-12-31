import {AppearanceSettings,AccessibilitySettings,NotificationSettings} from "../../components/DeviceSettings";
import {StoragePanel,SyncPanel,DataExport} from "../../components/StoragePanel";
import {RecordingSettings,AISettings,TreeSettings} from "../../components/PreferencesPanel";
import {AccountSecurity} from "../../components/AccountSecurity";
import { useState } from "react";
import { router, useLocalSearchParams, Redirect } from "expo-router";
import Constants from "expo-constants";
import { Button, Card, Copy, Screen } from "../../components/ui";
import { useLibrary } from "../../state/LibraryProvider";
import { apiUrl, request } from "../../lib/api";
import { sections, type Section } from "../../lib/preferences";
import {
  ProfileEditor,
  ReferenceSettings,
} from "../../components/PersonalSettings";
import {
  Connections,
  Requests,
  SearchFamily,
} from "../../components/AccountLinks";
import {
  PrivacySettings,
  MediaSettings,
} from "../../components/PrivacySettings";
import { SharedFamilyTree } from "../../components/SharedTree";
import { demoUser } from "../../lib/demo";

function Help() {
  const lib = useLibrary();
  return (
    <>
      <Card>
        <Copy kind="heading">Crea tu árbol</Copy>
        <Copy>
          En Familia, crea tu ficha. Añade familiares desde cada persona o pulsa
          Editar con voz y cuenta quién es quién. Revisa las propuestas antes de
          guardar.
        </Copy>
        <Copy kind="small">
          Para corregir una relación, abre la ficha y pulsa Editar junto al
          nombre de la pareja.
        </Copy>
      </Card>
      <Card>
        <Copy kind="heading">Guarda una conversación</Copy>
        <Copy>
          Elige Escuchar para una conversación libre o Entrevistar para recibir
          preguntas. Pide permiso a los participantes antes de grabar.
        </Copy>
        <Copy kind="small">
          En Recuerdos puedes consultar las fuentes y reintentar el envío si
          falló la conexión.
        </Copy>
      </Card>
      <Card>
        <Copy kind="heading">Conecta con tu familia</Copy>
        <Copy>
          En Familia, abre Herramientas y elige Buscar familiares. Las fichas se
          comparten individualmente. Puedes retirar su acceso desde Privacidad y
          permisos.
        </Copy>
      </Card>
      <Card>
        <Copy kind="heading">Familia de ejemplo</Copy>
        <Copy>
          Conoce a Elena y explora historias ficticias sin modificar tu árbol.
        </Copy>
        <Button
          secondary
          disabled={lib.recording || lib.networkBusy}
          label={lib.demo ? "Ver perfil de Elena" : "Explorar datos de ejemplo"}
          onPress={() => {
            lib.setDemo(true);
            router.push({
              pathname: "/person/[id]",
              params: { id: demoUser.personId },
            });
          }}
        />
      </Card>
    </>
  );
}
function Diagnostics() {
  const lib = useLibrary();
  const [status, setStatus] = useState<string[]>([]),
    [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true);
    const results: string[] = [];
    try {
      const h = await request<{
        ok: boolean;
        aiConfigured: boolean;
        liveInterviewConfigured?: boolean;
        interviewConfigured: boolean;
      }>("/health", {}, 10000);
      results.push(
        h.ok ? "Servidor conectado" : "Servidor sin confirmar",
        h.aiConfigured
          ? "IA y transcripción configuradas"
          : "Falta configurar la IA o la transcripción",
        h.liveInterviewConfigured ? "Voz en directo configurada" : "Voz en directo sin configurar",
        h.interviewConfigured
          ? "Entrevistas por turnos configuradas"
          : "Entrevistas por turnos sin configurar",
      );
    } catch {
      results.push("No se pudo comprobar el servidor.");
    }
    try {
      await lib.refresh();
      results.push("Biblioteca actualizada.");
    } catch {
      results.push("No se pudo sincronizar la biblioteca.");
    }
    setStatus(results);
    setBusy(false);
  }
  return (
    <Card>
      <Copy kind="heading">Estado del servicio</Copy>
      {!apiUrl ? (
        <Copy>
          En modo local, tus grabaciones se guardan en este dispositivo.
        </Copy>
      ) : (
        <>
          <Copy kind="small">
            Comprueba la conexión, la sincronización y la configuración de los
            servicios. Esta prueba no envía grabaciones ni genera consultas de
            IA.
          </Copy>
          <Button
            label="Comprobar conexión"
            icon="refresh-cw"
            loading={busy}
            onPress={() => void check()}
          />
          {status.map((result) => (
            <Copy key={result}>{result}</Copy>
          ))}
        </>
      )}
      <Copy kind="small">
        Si una grabación queda pendiente, abre el recuerdo para volver a
        enviarlo.
      </Copy>
    </Card>
  );
}
function About() {
  return (
    <Card>
      <Copy kind="title">Origins</Copy>
      <Copy>Versión {Constants.expoConfig?.version ?? "local"}</Copy>
      <Copy>Compilación · {Constants.expoConfig?.extra?.build??"local"}</Copy>
      <Copy>Actualización · {Constants.expoConfig?.extra?.updated??"Sin fecha"}</Copy>
      <Copy kind="heading">Historial de cambios</Copy>
      <Copy>0.3.0 · Interfaz móvil renovada, controles de audio, lectura de fuentes y mejoras de accesibilidad.</Copy>
      <Copy>0.2.0 · Consultas compuestas, apodos, lectura digital, revisión por grupos, perfiles y fechas.</Copy>
      <Copy>0.1.0 · Archivo familiar, árbol, grabaciones y revisión de fuentes.</Copy>
      <Copy kind="small">
        Un espacio para conservar tus conversaciones, documentos e historias
        familiares.
      </Copy>
    </Card>
  );
}
const pages: Record<Section, () => React.ReactNode> = {
  appearance:AppearanceSettings,
  accessibility:AccessibilitySettings,
  notifications:NotificationSettings,
  recording: RecordingSettings,
  intelligence: AISettings,
  tree: TreeSettings,
  profile: ProfileEditor,
  security:AccountSecurity,
  reference: ReferenceSettings,
  connections: Connections,
  shared: SharedFamilyTree,
  requests: Requests,
  find: SearchFamily,
  privacy: PrivacySettings,
  media: MediaSettings,
  storage:StoragePanel,
  sync:SyncPanel,
  data: DataExport,
  help: Help,
  about: About,
  diagnostics: Diagnostics,
};
export default function Preferences() {
  const { section } = useLocalSearchParams<{ section: Section }>();
  const { demo, user } = useLibrary();
  if (
    !Object.hasOwn(pages, section) ||
    ((demo || !user) &&
      !["help", "about", "diagnostics","appearance","accessibility","notifications"].includes(section) &&
      !(["storage","data","sync"].includes(section) && !apiUrl && !demo))
  )
    return <Redirect href="/settings" />;
  const Page = pages[section];
  return (
    <Screen
      back
      hideSettings
      title={sections[section]}
      wide={section === "shared"}
    >
      <Page key={user + "-" + section} />
    </Screen>
  );
}

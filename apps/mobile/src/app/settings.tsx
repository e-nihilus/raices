import { FamilyHomeSetting } from "../components/DeviceSettings";
import { useDevice } from "../state/DevicePreferences";
import { pendingSummary } from "../lib/pending-recordings";
import { BrowserCopy } from "../components/BrowserCopy";
import { useCallback, useState, type ReactNode } from "react";
import { View, Pressable, Platform } from "react-native";
import { router, useFocusEffect } from "expo-router";
import Constants from "expo-constants";
import {
  Button,
  Card,
  Copy,
  Screen,
  Icon,
  colors,
  styles,
} from "../components/ui";
import { SettingsRow } from "../components/SettingsRow";
import { Avatar, fullName, type Profile } from "../components/PersonalSettings";
import { useLibrary } from "../state/LibraryProvider";
import { apiUrl, logout, request } from "../lib/api";
import { preference } from "../lib/preferences";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 7 }}>
      <Copy kind="heading" style={{ marginLeft: 4, color: colors.primary }}>
        {title}
      </Copy>
      <Card
        style={{
          paddingHorizontal: 16,
          paddingVertical: 1,
          gap: 0,
          borderRadius: 18,
        }}
      >
        {children}
      </Card>
    </View>
  );
}
export default function Settings() {
  const { palette } = useDevice();
  const lib = useLibrary();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const pending = lib.actualData.conversations.filter(c => c.status === "local");
  const personal = lib.demo ? null : lib.user;
  const reference = lib.data.people.find(
    (p) => p.id === lib.data.referencePersonId,
  );
  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (personal) {
        request<{ profile: Profile | null }>("/profile")
          .then((r) => {
            if (active) setProfile(r.profile);
          })
          .catch(() => {
            if (active) setProfile(null);
          });
        request<{ jpeg: string | null }>("/profile/avatar")
          .then((r) => {
            if (active) setPhoto(r.jpeg);
          })
          .catch(() => {
            if (active) setPhoto(null);
          });
      }
      return () => {
        active = false;
      };
    }, [personal]),
  );
  const name = profile ? fullName(profile) : lib.username || "Mi perfil";
  const signOut = (
    <Button
      secondary
      icon="log-out"
      label="Cerrar sesión"
      disabled={lib.busy || lib.recording || lib.networkBusy}
      onPress={() => void lib.run(logout)}
    />
  );
  return (
    <Screen back title="Ajustes" hideSettings>
      {personal && (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Editar mi perfil"
            onPress={() => router.push(preference("profile"))}
            style={({ pressed }) => [
              styles.row,
              {
                backgroundColor: pressed ? palette.pressed : palette.accent,
                gap: 15,
                borderRadius: 18,
                padding: 20,
              },
            ]}
          >
            <Avatar name={name} jpeg={photo} />
            <View style={{ flex: 1, gap: 2 }}>
              <Copy kind="heading" style={{ color: palette.onAccent }}>
                {name}
              </Copy>
              <Copy kind="small" style={{ color: palette.onAccent }}>
                {profile ? "@" + lib.username : "Completar mi perfil"}
              </Copy>
            </View>
            <Icon name="chevron-right" color={palette.onAccent} size={20} />
          </Pressable>
          <Group title="Cuenta">
            <SettingsRow section="profile" icon="user" />
            <SettingsRow
              section="reference"
              icon="git-branch"
              detail={reference?.name ?? "Elegir mi ficha"}
            />
            <SettingsRow section="security" icon="lock" last/>
          </Group>
          <Group title="Privacidad y datos">
            <SettingsRow section="privacy" icon="shield" />
            <SettingsRow section="connections" icon="users" last />
          </Group>
          <Group title="Preferencias">
            <SettingsRow section="recording" icon="mic" detail="Audio, modo inicial y pausas" />
            <SettingsRow section="intelligence" icon="zap" detail="Envío de audios y resúmenes" />
            <SettingsRow section="tree" icon="git-branch" detail="Vista y reconstrucción del árbol" last />
          </Group>
          <Group title="Archivo y copias">
            <SettingsRow section="storage" icon="hard-drive" />
            <SettingsRow section="sync" icon="refresh-cw" detail={pending.length ? pendingSummary(pending) : undefined} />
            <SettingsRow section="data" icon="download" last />
          </Group>
        </>
      )}
      {!apiUrl && !lib.demo && (
        <Group title="Archivo y copias">
          <SettingsRow section="storage" icon="hard-drive" />
          {!!pending.length && <SettingsRow section="sync" icon="archive" detail={pendingSummary(pending)} />}
          <SettingsRow section="data" icon="download" last />
        </Group>
      )}
      {lib.demo && (
        <Button
          label="Volver a mis recuerdos"
          disabled={lib.recording}
          icon="arrow-left"
          onPress={() => lib.setDemo(false)}
        />
      )}
      <FamilyHomeSetting />
      <Group title="En este dispositivo">
        <SettingsRow section="appearance" icon="moon" detail="Tema claro, oscuro o del sistema" />
        <SettingsRow section="accessibility" icon="type" detail="Texto, contraste y movimiento" />
        <SettingsRow section="notifications" icon="bell" detail="Avisos y recordatorios" last />
      </Group>
      <Group title="Información">
        <SettingsRow section="help" icon="help-circle" />
        <SettingsRow section="diagnostics" icon="activity" />
        <SettingsRow
          section="about"
          icon="info"
          detail={"Versión " + (Constants.expoConfig?.version ?? "local")}
          last
        />
      </Group>
      {(__DEV__ || process.env.EXPO_PUBLIC_ENABLE_PILOTS === "true") && (
        <Button
          secondary
          label="Pruebas de archivo y voces"
          onPress={() => router.push("/pilots")}
        />
      )}
      {!!lib.user && (Platform.OS === "web" ? (
        <BrowserCopy
          user={lib.user}
          disabled={lib.busy || lib.recording || lib.networkBusy}
          unsent={lib.actualData.conversations.filter(c => c.status === "local").length}
        >
          {signOut}
        </BrowserCopy>
      ) : signOut)}
    </Screen>
  );
}

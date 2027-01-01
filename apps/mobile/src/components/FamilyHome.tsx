import { useEffect, useState, type ReactNode } from "react";
import { router, useNavigation } from "expo-router";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";
import { preference } from "../lib/preferences";
import { Button, Copy, Screen } from "./ui";
import { PrivacyNotice } from "./AiConsent";

type HomeTab = {
  addListener(event: "tabPress", handler: () => void): () => void;
};

export function FamilyHome({ recorder }: { recorder: ReactNode }) {
  const { save, saving, error } = useDevice();
  const { user, demo } = useLibrary();
  const [prepare, setPrepare] = useState(false);
  const tab = useNavigation<HomeTab>();
  useEffect(() => tab.addListener("tabPress", () => setPrepare(false)), [tab]);
  if (prepare) return recorder;
  return (
    <Screen hideSettings>
      <Copy kind="title">¿Qué quieres hacer?</Copy>
      <Button
        label="Grabar una historia"
        icon="mic"
        style={{ minHeight: 76 }}
        onPress={() => setPrepare(true)}
      />
      <Button
        label="Escuchar recuerdos"
        icon="headphones"
        style={{ minHeight: 76 }}
        onPress={() => router.navigate("/memories")}
      />
      <Button
        label="Ver mi familia"
        icon="users"
        style={{ minHeight: 76 }}
        onPress={() => router.navigate("/family")}
      />
      <Button
        secondary
        label="Opciones avanzadas"
        icon="settings"
        onPress={() => router.push("/settings")}
      />
      {user && !demo ? (
        <Button
          secondary
          label="Privacidad y permisos"
          icon="shield"
          onPress={() => router.push(preference("privacy"))}
        />
      ) : (
        <PrivacyNotice />
      )}
      <Button
        secondary
        label="Salir del modo familiar"
        icon="arrow-left"
        disabled={saving}
        onPress={() => void save({ familyHome: false })}
      />
      {!!error && <Copy accessibilityLiveRegion="polite">{error}</Copy>}
    </Screen>
  );
}

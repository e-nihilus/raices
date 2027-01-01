import { AudioSavePanel } from "../components/AudioSavePanel";
import { ConsentPrompt } from "../components/AiConsent";
import { TreePerspectiveProvider } from "../state/TreePerspective";
import {revocations} from "../lib/revocations";
import { useEffect, useState } from "react";
import { DeviceLock } from "../components/DeviceLock";
import { recoverDevice } from "../lib/cleanup-device";
import { DeviceProvider, useDevice } from "../state/DevicePreferences";
import { DeviceNotices } from "../components/DeviceNotices";
import { KeyboardFocus } from "../components/KeyboardFocus";
import { Stack } from "expo-router";
import { useFonts } from "expo-font";
import { Newsreader_400Regular } from "@expo-google-fonts/newsreader/400Regular";
import { Newsreader_400Regular_Italic } from "@expo-google-fonts/newsreader/400Regular_Italic";
import { PlusJakartaSans_400Regular } from "@expo-google-fonts/plus-jakarta-sans/400Regular";
import { PlusJakartaSans_600SemiBold } from "@expo-google-fonts/plus-jakarta-sans/600SemiBold";
import { StatusBar } from "expo-status-bar";
import { AccessibilityInfo, Platform, AppState as Lifecycle, ActivityIndicator, Pressable, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LibraryProvider, useLibrary } from "../state/LibraryProvider";
import { Button, colors, Copy, Icon } from "../components/ui";
import {
  apiUrl,
  logout,
  type Account,
  onAuthChange,
  restoreAuth,
} from "../lib/api";
import { AccountAccess } from "../components/AccountAccess";
import { completeGoogleRedirect } from "../lib/google";
completeGoogleRedirect();
function Shell() {
  const { palette, dark, reduced } = useDevice();
  const value = useLibrary();
  const {
    error: actionError,
    setError,
    loaded,
    user,
    syncError,
    setSyncError,
  } = value;
  const error = actionError || syncError;
  useEffect(() => {
    if (Platform.OS === "ios" && error)
      AccessibilityInfo.announceForAccessibility(error);
  }, [error]);
  if (value.loadError)
    return (
      <View style={{ flex: 1, backgroundColor: palette.bg, gap: 16, padding: 24, justifyContent: "center" }}>
        <Copy>
          No se pudo abrir la biblioteca protegida. Comprueba el espacio
          disponible y desbloquea el dispositivo. No desinstales Origins si
          tienes grabaciones pendientes.
        </Copy>
        <Button label="Reintentar" onPress={value.retryLoad} />
        {apiUrl && (
          <Button
            secondary
            label="Cerrar sesión"
            onPress={() => void logout()}
          />
        )}
      </View>
    );
  if (!loaded)
    return (
      <View style={{ flex: 1, backgroundColor: palette.bg, justifyContent: "center", alignItems: "center" }}>
        <Copy kind="heading" style={{ color: colors.primary }}>
          Origins
        </Copy>
        <ActivityIndicator
          accessibilityLabel="Cargando Origins"
          color={palette.primary}
        />
      </View>
    );
  return (
    <View style={{ flex: 1 }}>
      <StatusBar style={dark ? "light" : "dark"} />
      <KeyboardFocus />
      {apiUrl && !user ? (
        <AccountAccess />
      ) : (
        <TreePerspectiveProvider>
          <Stack
            screenOptions={{
              headerShown: false,
              animation: reduced ? "none" : "default",
              contentStyle: { backgroundColor: palette.bg },
            }}
          >
            <Stack.Screen name="(tabs)" />
            <Stack.Screen
              name="recording"
              options={{ gestureEnabled: false }}
            />
            <Stack.Screen
              name="interview"
              options={{ gestureEnabled: false }}
            />
          </Stack>
          <AudioSavePanel />
          {user && <ConsentPrompt key={user} user={user} />}
          {user && <DeviceNotices />}
        </TreePerspectiveProvider>
      )}
      {Platform.OS === "web" && (
        <View
          accessibilityRole="alert"
          style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", left: -10000 }}
        >
          <Copy>{error}</Copy>
        </View>
      )}
      {Boolean(error) && (
        <Pressable
          accessibilityRole="button"
          accessibilityLiveRegion={Platform.OS === "android" ? "assertive" : undefined}
          accessibilityLabel={error + ". Cerrar aviso"}
          onPress={() => {
            if (actionError) setError("");
            if (!actionError || syncError.startsWith(actionError))
              setSyncError("");
          }}
          style={{
            position: "absolute",
            top: 70,
            left: 16,
            right: 16,
            padding: 18,
            borderRadius: 18,
            backgroundColor: palette.warm,
            flexDirection: "row",
            gap: 12,
            alignItems: "center",
            maxWidth: 528,
            alignSelf: "center",
          }}
        >
          <Copy style={{ flex: 1, fontSize: 14, color: colors.warning }}>
            {error}
          </Copy>
          <Icon name="x" color={colors.warning} />
        </Pressable>
      )}
    </View>
  );
}
function SessionGate() {
  const { palette } = useDevice();
  useEffect(()=>{
    const retry=()=>{if(Lifecycle.currentState==="active")void revocations.flush()};
    void revocations.flush();
    const timer=setInterval(()=>{if(revocations.status())retry()},45000);
    const sub=Lifecycle.addEventListener("change", retry);
    return ()=>{clearInterval(timer);sub.remove()};
  },[]);
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [initialError, setInitialError] = useState("");
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthChange((next) => {
      if (active) setAccount(next);
    });
    void recoverDevice()
      .catch(() => false)
      .then(async (ok) => {
        if (!active) return;
        if (!ok)
          setInitialError(
            "Quedan archivos pendientes de limpieza. Se reintentará al abrir Origins.",
          );
        const restored = await restoreAuth();
        if (active) setAccount(restored);
      })
      .catch(() => {
        if (!active) return;
        setInitialError(
          "No se pudo comprobar la sesión. Revisa la conexión e inténtalo de nuevo.",
        );
        setAccount(null);
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  if (account === undefined) return <ActivityIndicator color={palette.primary} style={{ flex: 1, backgroundColor: palette.bg }} />;
  return (
    <DeviceLock key={account?.id ?? "local"} user={account?.id ?? null}>
      <LibraryProvider account={account} initialError={initialError}>
        <Shell />
      </LibraryProvider>
    </DeviceLock>
  );
}
function LoadedApp() {
  const { palette } = useDevice();
  const [loaded, fontError] = useFonts({
    Newsreader: Newsreader_400Regular,
    NewsreaderItalic: Newsreader_400Regular_Italic,
    Jakarta: PlusJakartaSans_400Regular,
    JakartaSemi: PlusJakartaSans_600SemiBold,
  });
  if (!loaded && !fontError)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: palette.bg,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ActivityIndicator
          accessibilityLabel="Cargando Origins"
          color={palette.primary}
        />
      </View>
    );
  return <SessionGate />;
}
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <DeviceProvider>
        <LoadedApp />
      </DeviceProvider>
    </SafeAreaProvider>
  );
}

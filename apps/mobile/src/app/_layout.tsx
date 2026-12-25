import {DeviceProvider,useDevice} from "../state/DevicePreferences";
import {DeviceNotices} from "../components/DeviceNotices";
import { DeviceLock } from "../components/DeviceLock";
import { KeyboardFocus } from "../components/KeyboardFocus";
import { Stack } from "expo-router";
import { useFonts } from "expo-font";
import { Newsreader_400Regular } from "@expo-google-fonts/newsreader/400Regular";
import { Newsreader_400Regular_Italic } from "@expo-google-fonts/newsreader/400Regular_Italic";
import { PlusJakartaSans_400Regular } from "@expo-google-fonts/plus-jakarta-sans/400Regular";
import { PlusJakartaSans_600SemiBold } from "@expo-google-fonts/plus-jakarta-sans/600SemiBold";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, Pressable, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LibraryProvider, useLibrary } from "../state/LibraryProvider";
import { colors, Copy, Icon } from "../components/ui";
import { apiUrl } from "../lib/api";
import { AccountAccess } from "../components/AccountAccess";
import {completeGoogleRedirect} from "../lib/google";
completeGoogleRedirect();
function Shell() {
  const {palette,dark,reduced}=useDevice();
  const {
    error: actionError,
    setError,
    loaded,
    user,
    syncError,
    setSyncError,
  } = useLibrary();
  const error = actionError || syncError;
  if (!loaded)
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <Copy kind="heading" style={{ color: colors.primary }}>
          Origins
        </Copy>
        <ActivityIndicator
          accessibilityLabel="Cargando Origins"
          color={colors.primary}
        />
      </View>
    );
  return (
    <View style={{ flex: 1 }}>
      <StatusBar style={dark?"light":"dark"}/>
      <KeyboardFocus />
      {apiUrl && !user ? (
        <AccountAccess />
      ) : (
        <DeviceLock key={user} user={user}>
          <Stack
            screenOptions={{
              headerShown: false,
              animation: reduced?"none":"default",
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
          {user&&<DeviceNotices/>}
        </DeviceLock>
      )}
      {Boolean(error) && (
        <Pressable
          accessibilityRole="button"
          accessibilityLiveRegion="assertive"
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
          <Copy style={{ flex: 1, fontSize: 14, color: colors.terra }}>
            {error}
          </Copy>
          <Icon name="x" color={colors.terra} />
        </Pressable>
      )}
    </View>
  );
}
export default function RootLayout() {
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
          backgroundColor: colors.bg,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ActivityIndicator
          accessibilityLabel="Cargando Origins"
          color={colors.primary}
        />
      </View>
    );
  return (
    <SafeAreaProvider>
      <DeviceProvider>
      <LibraryProvider>
        <Shell />
      </LibraryProvider>
      </DeviceProvider>
    </SafeAreaProvider>
  );
}

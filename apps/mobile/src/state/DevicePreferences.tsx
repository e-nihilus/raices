import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { AccessibilityInfo, Platform, useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  defaults,
  deviceSchema,
  deviceKey,
  type DevicePreferences,
} from "../lib/device-preferences";
import { scheduleReminder } from "../lib/reminders";

const light = {
  bg: "#f6fbf5",
  card: "#ffffff",
  ink: "#181d1a",
  muted: "#5c6560",
  primary: "#385645",
  soft: "#f0f5f0",
  line: "#e5e9e4",
  terra: "#8c4e2a",
  mint: "#c9ead4",
  warm: "#fff2e7",
  accent: "#385645",
};
const night = {
  bg: "#101914",
  card: "#1c2922",
  ink: "#f4f8f2",
  muted: "#c0cec5",
  primary: "#abe3bf",
  soft: "#2b3c32",
  line: "#41574a",
  terra: "#ffc996",
  mint: "#304e3e",
  warm: "#413429",
  accent: "#39694f",
};
const context = createContext({
  prefs: defaults,
  palette: light,
  dark: false,
  reduced: false,
  loaded: false,
  saving: false,
  error: "",
  save: async (_patch: Partial<DevicePreferences>) => {},
});
export const useDevice = () => useContext(context);
export function DeviceProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState(defaults),
    [loaded, load] = useState(false),
    [saving, busy] = useState(false),
    [error, notify] = useState(""),
    [systemReduced, setReduced] = useState(false);
  const lock = useRef(false);
  const system = useColorScheme();
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(deviceKey)
      .then((raw) => {
        if (active && raw) setPrefs(deviceSchema.parse(JSON.parse(raw)));
      })
      .catch(() => {
        if (active)
          notify("No se pudieron leer los ajustes de este dispositivo.");
      })
      .finally(() => {
        if (active) load(true);
      });
    if (
      Platform.OS === "web" &&
      typeof window !== "undefined" &&
      window.matchMedia
    ) {
      const media = window.matchMedia("(prefers-reduced-motion: reduce)");
      const changed = () => setReduced(media.matches);
      changed();
      media.addEventListener("change", changed);
      return () => {
        active = false;
        media.removeEventListener("change", changed);
      };
    }
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (active) setReduced(v);
      })
      .catch(() => {});
    const listener = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    return () => {
      active = false;
      listener.remove();
    };
  }, []);
  const dark =
    prefs.theme === "dark" || (prefs.theme === "system" && system === "dark");
  const base = dark ? night : light;
  const palette = prefs.contrast
    ? {
        ...base,
        ink: dark ? "#ffffff" : "#000000",
        muted: dark ? "#fafffa" : "#15231a",
        line: dark ? "#b8cdbf" : "#34483c",
        primary: dark ? "#ccffdc" : "#103423",
        terra: dark ? "#ffe3bd" : "#662b0c",
      }
    : base;
  async function save(patch: Partial<DevicePreferences>) {
    if (!loaded || lock.current) return;
    lock.current = true;
    busy(true);
    notify("");
    const next = { ...prefs, ...patch };
    const scheduling =
      prefs.reminder !== next.reminder ||
      (next.reminder !== "off" && prefs.hour !== next.hour);
    try {
      if (scheduling) await scheduleReminder(next);
      try {
        await AsyncStorage.setItem(deviceKey, JSON.stringify(next));
      } catch {
        if (scheduling) await scheduleReminder(prefs);
        throw Error("No se pudieron guardar los ajustes en este dispositivo.");
      }
      setPrefs(next);
    } catch (e) {
      notify(e instanceof Error ? e.message : "No se pudo guardar el cambio.");
    } finally {
      busy(false);
      lock.current = false;
    }
  }
  return (
    <context.Provider
      value={{
        prefs,
        palette,
        dark,
        reduced: systemReduced || prefs.reduceMotion,
        loaded,
        saving,
        error,
        save,
      }}
    >
      {children}
    </context.Provider>
  );
}

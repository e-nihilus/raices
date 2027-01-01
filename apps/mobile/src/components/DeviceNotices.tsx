import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDevice } from "../state/DevicePreferences";
import {
  completion,
  reminderDay,
  reminderText,
} from "../lib/device-preferences";
import { useLibrary } from "../state/LibraryProvider";
import { toneColors } from "./theme";
import { Copy, Icon, styles } from "./ui";

const key = "origins-reminder-day";
export function DeviceNotices() {
  const { actualData, demo, recording } = useLibrary();
  const { prefs, palette, loaded } = useDevice();
  const insets = useSafeAreaInsets();
  const previous = useRef(new Map<string, string>());
  const [message, setMessage] = useState<{
      text: string;
      tone: "error" | "success";
    } | null>(null),
    [day, setDay] = useState<string | null>(null);
  useEffect(() => {
    if (!loaded || Platform.OS !== "web" || prefs.reminder === "off") return;
    let active = true;
    async function tick() {
      const due = reminderDay(prefs, new Date());
      const dismissed = await AsyncStorage.getItem(key).catch(() => null);
      if (active) setDay(due !== dismissed ? due : null);
    }
    void tick();
    const timer = setInterval(() => void tick(), 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [loaded, prefs]);
  useEffect(() => {
    const items = [
      ...actualData.conversations,
      ...(actualData.documents ?? []),
    ];
    const { ready, failed } = completion(previous.current, items, prefs);
    previous.current = new Map(items.map((item) => [item.id, item.status]));
    if (!ready && !failed) return;
    const notice = [
      ready ? "Análisis terminados · " + ready : "",
      failed
        ? "Análisis con errores · " +
          failed +
          ". Revisa Sincronización en Ajustes."
        : "",
    ]
      .filter(Boolean)
      .join("   ");
    const show = setTimeout(
      () => setMessage({ text: notice, tone: failed ? "error" : "success" }),
      0,
    );
    return () => clearTimeout(show);
  }, [actualData, prefs]);
  useEffect(() => {
    if (!message) return;
    const hide = setTimeout(() => setMessage(null), 10000);
    return () => clearTimeout(hide);
  }, [message]);
  const reminder = day && day === reminderDay(prefs, new Date());
  if (demo || recording || (!message && !reminder)) return null;
  const text = message?.text || reminderText;
  const { color, backgroundColor } = toneColors(
    palette,
    message?.tone ?? "info",
  );
  return (
    <View
      style={{
        position: "absolute",
        top: insets.top + 8,
        left: 12,
        right: 12,
        alignItems: "center",
      }}
      pointerEvents="box-none"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={text + ". Cerrar aviso"}
        accessibilityLiveRegion="polite"
        style={[
          styles.row,
          {
            padding: 16,
            width: "100%",
            maxWidth: 510,
            backgroundColor,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: color,
          },
        ]}
        onPress={() => {
          if (message) setMessage(null);
          else if (day) {
            setDay(null);
            void AsyncStorage.setItem(key, day).catch(() => {});
          }
        }}
      >
        <Icon name="bell" color={color} />
        <Copy kind="label" style={{ flex: 1, color }}>
          {text}
        </Copy>
        <Icon name="x" color={color} />
      </Pressable>
    </View>
  );
}

import { useDevice } from "../state/DevicePreferences";
import { cleanup } from "../lib/cleanup-device";
import { useEffect, useMemo, useState } from "react";
import {readPrivate} from "../lib/private-store";
import { View } from "react-native";
import { questionPool, nextPrompt } from "../lib/daily-question";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Card, Copy, Icon, colors, styles } from "./ui";

function localDay() {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
}

export function DailyPrompt() {
  const { palette } = useDevice();
  const { data, user, demo, setError } = useLibrary();
  const key = "origins-skipped-v1/" + (demo ? "demo" : (user ?? "local"));
  const [day, setDay] = useState(localDay);
  const [skipped, setSkipped] = useState<string[]>();
  const [saving, setSaving] = useState(false);
  const pool = useMemo(() => questionPool(data, day), [data, day]);
  useEffect(() => {
    let active = true;
    const timer = setInterval(() => setDay(localDay()), 60000);
    void readPrivate(key)
      .then((value) => {
        if (!active) return;
        const ids = value ? JSON.parse(value) : [];
        setSkipped(
          Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [],
        );
      })
      .catch(() => {
        if (active) setSkipped([]);
      });
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [key]);
  async function save(ids: string[]) {
    setSaving(true);
    try {
      await cleanup.write(demo ? "demo" : user ?? "local", key, JSON.stringify(ids));
      setSkipped(ids);
    } catch {
      setError("No se pudo guardar tu preferencia en este dispositivo.");
    } finally {
      setSaving(false);
    }
  }
  if (!skipped) return null;
  const prompt = nextPrompt(pool, skipped);
  const hidden = pool.some((p) => skipped.includes(p.id));
  return (
    <Card style={{ backgroundColor: palette.mint, borderWidth: 0 }}>
      <View style={[styles.row, { alignItems: "flex-start" }]}>
        <Icon name="message-square" color={colors.primary} />
        <View style={{ flex: 1, gap: 6 }}>
          <Copy kind="small" style={{ color: colors.primary,fontFamily:"JakartaSemi" }}>
            Pregunta de hoy
          </Copy>
          <Copy
            accessibilityLiveRegion="polite"
            style={{
              fontFamily: "NewsreaderItalic",
              fontSize: 23,
              lineHeight: 32,
            }}
          >
            {prompt?.text ?? "Ya has visto todas las preguntas disponibles."}
          </Copy>
        </View>
      </View>
      {prompt && (
        <Button
          secondary
          label="Omitir esta pregunta"
          disabled={saving}
          onPress={() =>
            void save([
              ...skipped,
              ...pool.filter((p) => p.text === prompt.text).map((p) => p.id),
            ])
          }
        />
      )}
      {hidden && (
        <Button
          secondary
          disabled={saving}
          label="Recuperar preguntas omitidas"
          onPress={() => void save([])}
        />
      )}
    </Card>
  );
}

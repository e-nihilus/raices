import { useCallback, useEffect, useRef, useState } from "react";
import {
  defaultPreferences,
  preferencesSchema,
  type Preferences,
} from "@raices/shared";
import { request } from "../lib/api";

export function usePreferences(user: string | null) {
  const [saved, setSaved] = useState<{
    user: string;
    value: Preferences;
  } | null>(null);
  const [status, setStatus] = useState<
    "loading" | "saving" | "ready" | "failed"
  >("loading");
  const sequence = useRef(0);
  const load = useCallback(
    (patch?: Partial<Preferences>) => {
      if (!user) return;
      const seq = ++sequence.current;
      return request(
        "/preferences",
        patch ? { method: "PATCH", body: JSON.stringify(patch) } : {},
        8000,
      )
        .then((response) => {
          if (seq !== sequence.current) return;
          const value = preferencesSchema.parse(response);
          setSaved({ user, value });
          setStatus("ready");
        })
        .catch(() => {
          if (seq === sequence.current) setStatus("failed");
        });
    },
    [user],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const preferences = saved?.user === user ? saved.value : defaultPreferences;
  return {
    preferences,
    preferenceStatus:
      saved?.user !== user && status === "ready" ? "loading" : status,
    updatePreferences: (patch?: Partial<Preferences>) => {
      setStatus(patch ? "saving" : "loading");
      return load(patch);
    },
  };
}

export function useRecordingMode(initial: Preferences["recordingMode"]) {
  const [selection, setSelection] = useState({ initial, mode: initial });
  if (selection.initial !== initial) setSelection({ initial, mode: initial });
  return [
    selection.mode,
    (mode: Preferences["recordingMode"]) => setSelection({ initial, mode }),
  ] as const;
}

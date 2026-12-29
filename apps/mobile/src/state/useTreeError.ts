import { useState } from "react";
import { ApiError } from "../lib/api";
import { useLibrary } from "./LibraryProvider";

export function useTreeError() {
  const { preferences, preferenceStatus } = useLibrary();
  const [problem, setError] = useState<string | Error>("");

  // The consent dialog saves independently of the editor. Only dismiss its
  // warning once the server confirms the grant. Never retry the dictation here.
  if (
    problem instanceof ApiError &&
    problem.code === "AI_CONSENT" &&
    preferenceStatus === "ready" &&
    preferences.aiConsent === "v1"
  ) {
    setError("");
    return ["", setError] as const;
  }
  return [problem instanceof Error ? problem.message : problem, setError] as const;
}

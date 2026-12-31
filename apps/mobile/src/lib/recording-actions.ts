import { formatTime } from "@raices/shared";
import { words } from "./archive-intent";
import { wakePhrase } from "./wake-phrase";

export type Mark = { at: number; voice: boolean };
export type MarkAction = "mark" | "undo";

export function markCommand(text: string): MarkAction | undefined {
  const phrase = words(text);
  const wake = words(wakePhrase) + " ";
  const command = (phrase.startsWith(wake) ? phrase.slice(wake.length) : phrase)
    .replace(/^por favor /, "")
    .replace(/ por favor$/, "");
  if (
    /^(?:recuerda este momento|marca este momento|marca un hito|guarda este momento)$/.test(
      command,
    )
  )
    return "mark";
  if (
    /^(?:deshaz la (?:ultima )?marca|quita la ultima marca|deshacer marca)$/.test(
      command,
    )
  )
    return "undo";
}

// Use the capture clock, excluding pauses. A delayed voice request must never
// remove a mark added by hand while the transcription was in flight.
export function updateMarks(
  marks: Mark[],
  action: MarkAction | "remove",
  at: number,
  voice: boolean,
) {
  if (!Number.isFinite(at) || at < 0)
    return { marks, message: "No se pudo localizar el momento." };
  if (action === "remove") {
    if (voice || !marks.some((mark) => mark.at === at))
      return { marks, message: "No se pudo localizar la marca." };
    return {
      marks: marks.filter((mark) => mark.at !== at),
      message: "Marca de " + formatTime(at) + " eliminada.",
    };
  }
  if (action === "undo") {
    const last = marks.at(-1);
    if (!last || (voice && (!last.voice || last.at > at)))
      return {
        marks,
        message: "No hay una última marca de voz que pueda deshacer.",
      };
    return { marks: marks.slice(0, -1), message: "Última marca eliminada." };
  }
  if (marks.some((mark) => Math.abs(mark.at - at) < 2))
    return { marks, message: "Ese momento ya está marcado." };
  if (marks.length >= 100)
    return { marks, message: "Ya hay 100 marcas en esta grabación." };
  return {
    marks: [...marks, { at, voice }].sort((a, b) => a.at - b.at),
    message: "Momento marcado en " + formatTime(at) + ".",
  };
}

// Public build setting. Stable pilot cohort across updates, never an access check.
export function recordingPilot(
  config: string | undefined,
  platform: string,
  user: string | null,
  dev: boolean,
) {
  const rule = config
    ?.split(",")
    .map((s) => s.trim())
    .find((s) => s.startsWith(platform + "="));
  const parsed = rule
    ?.split("=")[1]
    ?.match(/^(off|text|button|wake)(?::(100|\d{1,2}))?$/);
  let bucket = 0;
  for (const ch of user ?? "") bucket = (bucket * 31 + ch.charCodeAt(0)) % 100;
  const level = !user
    ? "off"
    : config === undefined
      ? dev
        ? "wake"
        : "text"
      : !parsed || bucket >= Number(parsed[2] ?? 100)
        ? "off"
        : parsed[1];
  return {
    text: level !== "off",
    voice: level === "button" || level === "wake",
    wake: level === "wake",
  };
}

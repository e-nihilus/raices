import { formatTime, type Conversation } from "@raices/shared";

export function pendingSummary(items: readonly Conversation[]) {
  const count = items.length;
  const seconds = items.reduce((sum, item) => sum + item.duration, 0);
  const label =
    count === 1 ? "1 audio sin enviar" : count + " audios sin enviar";
  return label + " · " + formatTime(Math.round(seconds)) + " (min:s)";
}

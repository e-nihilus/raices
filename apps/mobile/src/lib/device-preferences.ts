import { z } from "zod";
export const deviceSchema = z.object({
  theme: z.enum(["light", "dark", "system"]).catch("light"),
  scale: z.union([z.literal(1), z.literal(1.15), z.literal(1.3)]).catch(1),
  familyHome: z.boolean().catch(false),
  contrast: z.boolean().catch(false),
  simpleFont: z.boolean().catch(false),
  reduceMotion: z.boolean().catch(false),
  ready: z.boolean().catch(false),
  failures: z.boolean().catch(false),
  reminder: z.enum(["off", "daily", "sunday"]).catch("off"),
  hour: z.union([z.literal(10), z.literal(17), z.literal(20)]).catch(17),
});
export type DevicePreferences = z.infer<typeof deviceSchema>;
export const defaults = deviceSchema.parse({});
export const deviceKey = "origins-device-v1";
export const reminderText = "¿Te apetece guardar un recuerdo familiar hoy?";
export function reminderDay(p: DevicePreferences, now: Date) {
  if (
    p.reminder === "off" ||
    now.getHours() < p.hour ||
    (p.reminder === "sunday" && now.getDay() !== 0)
  )
    return null;
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].join("-");
}
export function completion(
  previous: Map<string, string>,
  items: { id: string; status: string }[],
  p: DevicePreferences,
) {
  let ready = 0,
    failed = 0;
  for (const item of items) {
    const prior = previous.get(item.id);
    if (
      !prior ||
      !["queued", "reading", "transcribing", "extracting"].includes(prior)
    )
      continue;
    if (item.status === "ready" && p.ready) ready++;
    if (item.status === "failed" && p.failures) failed++;
  }
  return { ready, failed };
}

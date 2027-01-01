import { z } from "zod";

export const preferencesSchema = z.strictObject({
  recordingMode: z.enum(["listen", "interview"]),
  silenceSeconds: z.union([z.literal(8), z.literal(15)]),
  keepAudio: z.boolean(),
  aiConsent: z.enum(["off", "v1"]),
  autoSend: z.boolean(),
  summaryStyle: z.enum(["brief", "standard", "detailed"]),
  treeView: z.enum(["auto", "reference", "fit"]),
  inferredNames: z.boolean(),
  kinshipLabels: z.boolean(),
});
export type Preferences = z.infer<typeof preferencesSchema>;
export const defaultPreferences: Preferences = {
  recordingMode: "listen",
  silenceSeconds: 8,
  keepAudio: true,
  aiConsent: "off",
  autoSend: false,
  summaryStyle: "standard",
  treeView: "auto",
  inferredNames: true,
  kinshipLabels: true,
};

// Shared by the client before upload and the API before multipart parsing.
export function requiresAiConsent(method: string, url: string) {
  if (method.toUpperCase() !== "POST") return false;
  const path = url.split("?")[0].replace(/\/+$/, "").toLowerCase();
  return (
    [
      "/conversations",
      "/documents",
      "/tree/rebuild",
      "/review/transcribe",
      "/family/voice/live-token",
      "/family/voice/preview",
      "/family/voice/speech",
      "/archive/voice/question",
      "/archive/voice/read",
      "/media/person-book",
      "/interview/live",
      "/interview/question",
      "/interview/turn",
      "/interview/finish",
    ].includes(path) ||
    /^\/(documents|conversations)\/[^/]+\/retry$/.test(path) ||
    /^\/(claims\/[^/]+\/review|people\/[^/]+\/sources|media\/document\/[^/]+\/suggest)$/.test(
      path,
    )
  );
}

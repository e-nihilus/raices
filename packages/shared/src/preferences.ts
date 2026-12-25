import { z } from "zod";

export const preferencesSchema = z.strictObject({
  recordingMode: z.enum(["listen", "interview"]),
  silenceSeconds: z.union([z.literal(8), z.literal(15)]),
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
  autoSend: true,
  summaryStyle: "standard",
  treeView: "auto",
  inferredNames: true,
  kinshipLabels: true,
};

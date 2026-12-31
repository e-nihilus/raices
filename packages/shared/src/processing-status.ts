import { z } from "zod";

export const statusBatchSize = 100;
export const activeStatus = (status: string) =>
  status === "queued" ||
  status === "transcribing" ||
  status === "reading" ||
  status === "extracting";

const id = z.string().min(1).max(128);
export const statusRequest = z
  .array(
    z.strictObject({
      kind: z.enum(["audio", "document"]),
      id,
    }),
  )
  .min(1)
  .max(statusBatchSize);
export type StatusRequest = z.infer<typeof statusRequest>;

const common = { id, revision: z.string().min(1).max(64) };
export const statusResponse = z
  .array(
    z.discriminatedUnion("kind", [
      z.strictObject({
        ...common,
        kind: z.literal("audio"),
        status: z.enum([
          "queued",
          "transcribing",
          "extracting",
          "ready",
          "failed",
        ]),
      }),
      z.strictObject({
        ...common,
        kind: z.literal("document"),
        status: z.enum(["queued", "reading", "extracting", "ready", "failed"]),
      }),
    ]),
  )
  .max(statusBatchSize);
export type ProcessingStatus = z.infer<typeof statusResponse>[number];

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const safeEquals = (a: string, b: string) =>
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));

export type Signature = (id: string, expires: string) => string;

// Each app instance owns its signing secret. All media routes share it.
export function createSignature(): Signature {
  const signingSecret = randomUUID();
  return (id: string, expires: string) =>
    createHmac("sha256", signingSecret)
      .update(`${id}:${expires}`)
      .digest("hex");
}

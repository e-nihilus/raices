export function persistAudio(
  uri: string,
  id: string,
  mime: string,
): Promise<string>;
export function resolveAudio(uri: string): Promise<string>;
export function removeAudio(uri: string): Promise<void>;
export function shareJson(text: string): Promise<void>;
export function shareAudio(uri: string): Promise<void>;
export function shareCopy(
  content: string,
  kind: "clip" | "story",
): Promise<void>;
export function downloadLegacy(
  url: string,
  authorization: string,
): Promise<void>;
export function audioSize(uri: string): Promise<number | null>;
export function readChunks(
  uri: string,
  write: (bytes: Uint8Array) => void,
  headers?: Record<string, string>,
): Promise<void>;
export function shareZip(
  build: (write: (bytes: Uint8Array) => void) => Promise<void>,
): Promise<void>;

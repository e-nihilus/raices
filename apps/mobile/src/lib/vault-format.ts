// Each block has a fresh provider-generated 12-byte IV and a 16-byte GCM tag.
// Bind length, position, unique file id and purpose to every block.
export const chunkSize = 512 * 1024;
export const overhead = 28;
export function sealedSize(size: number) {
  if (!Number.isSafeInteger(size) || size <= 0)
    throw Error("Tamaño de archivo no válido.");
  return size + Math.ceil(size / chunkSize) * overhead;
}
export function audioRef(uri: string) {
  const match =
    /^origins-v1:([a-z0-9-]+):([a-f0-9-]{36}):([1-9][0-9]*):(m4a|mp3|wav|webm)$/i.exec(
      uri,
    );
  if (!match) return null;
  const [, user, id, length, extension] = match;
  const size = Number(length);
  sealedSize(size);
  return { user, id, size, extension };
}
export function context(
  purpose: string,
  id: string,
  size: number,
  offset: number,
) {
  return new TextEncoder().encode(
    JSON.stringify(["origins-v1", purpose, id, size, offset]),
  );
}
export function recordIndex(
  user: string,
  key: string,
  id: string,
  value: string,
) {
  const data = JSON.parse(value);
  // Cleanup can enumerate opaque file references without opening another account's data.
  const index = { vault: 1, user, id };
  if (key.startsWith("raices-library-"))
    return {
      ...index,
      conversations: data.conversations
        .filter((c: { audioUri?: string }) => c.audioUri)
        .map(({ audioUri }: { audioUri: string }) => ({ audioUri })),
    };
  if (
    key.startsWith("origins-interview-v1/") ||
    key.startsWith("origins-take-v1/")
  )
    return {
      ...index,
      recordId: id,
      id: data.id,
      clips: [
        ...data.clips,
        ...(data.pendingClip ? [data.pendingClip] : []),
      ].map(({ uri }: { uri: string }) => ({ uri })),
    };
  return index;
}
export function privateKey(key: string) {
  return /^(raices-library-|origins-(interview|take|favorites|chapters|plan|archive-history|map|tree-cards|decisions|questions|deferred-claims|skipped|history-pilot|playback)-v1\/)/.test(
    key,
  );
}

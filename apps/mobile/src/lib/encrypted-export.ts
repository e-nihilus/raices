export const loadZip = () => import("@zip.js/zip.js/index-native.js");

// Wrap the complete archive as a single AES entry so filenames inside it stay private.
export async function encryptExport(
  source: ReadableStream<Uint8Array>,
  target: WritableStream<Uint8Array>,
  password: string,
  check: () => void,
) {
  if (password.trim().length < 16)
    throw Error("Usa una frase de al menos 16 caracteres.");
  const { ZipWriter } = await loadZip();
  const writer = new ZipWriter(target, { useWebWorkers: false, level: 0 });
  const controller = new AbortController();
  await writer.add("Origins.zip", source, {
    password,
    encryptionStrength: 3,
    signal: controller.signal,
    onprogress() {
      try {
        check();
      } catch {
        controller.abort();
      }
    },
  });
  check();
  await writer.close();
}

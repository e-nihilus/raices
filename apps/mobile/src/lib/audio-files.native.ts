import {
  protectAudio,
  readAudio,
  protectedSize,
  deleteProtected,
} from "./private-store.native";
import { audioRef } from "./vault-format";
import { encryptExport } from "./encrypted-export";
import { getRandomValues, randomUUID } from "expo-crypto";
import { isExport, isManagedAudio } from "./local-cleanup";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
export async function persistAudio(
  uri: string,
  _id: string,
  mime: string,
  user: string,
  plan?: (ref: string) => Promise<void>,
) {
  const extension = mime.includes("webm")
    ? "webm"
    : mime.includes("mpeg")
      ? "mp3"
      : mime.includes("wav")
        ? "wav"
        : "m4a";
  return protectAudio(user, uri, extension, plan);
}
const tempAudio = /^origins-play-[a-f0-9-]{36}\.(?:m4a|mp3|wav|webm)$/i;
export function releaseAudio(uri: string) {
  if (!uri.startsWith(Paths.cache.uri)) return;
  const file = new File(uri);
  if (tempAudio.test(file.name) && file.exists) {
    try {
      file.delete();
    } catch {
      /* Clean abandoned playback files at next launch. */
    }
  }
}
export async function resolveAudio(uri: string) {
  const ref = audioRef(uri);
  if (!ref) return uri;
  if (Paths.availableDiskSpace < ref.size + 1024 * 1024)
    throw Error("Libera espacio para abrir el audio.");
  const file = new File(
    Paths.cache,
    "origins-play-" + randomUUID() + "." + ref.extension,
  );
  try {
    file.create();
    const handle = file.open();
    try {
      await readAudio(uri, (bytes) => handle.writeBytes(bytes));
    } finally {
      handle.close();
    }
    return file.uri;
  } catch (error) {
    releaseAudio(file.uri);
    throw error;
  }
}
export async function removeAudio(uri: string) {
  if (audioRef(uri)) return deleteProtected(uri);
  const file = new File(uri);
  if (file.exists) file.delete();
}
// Only app-owned recorder and picker inputs can be recovered after restart.
export function recoverySource(uri: string) {
  const relative = uri.split("/Documents/").at(-1);
  if (
    uri.startsWith("file:") &&
    uri.includes("/Documents/") &&
    relative &&
    isManagedAudio(relative)
  )
    return new File(Paths.document, relative).uri;
  const root = Paths.document.uri.replace(/\/?$/, "/");
  if (uri.startsWith(root) && isManagedAudio(uri.slice(root.length)))
    return uri;
  const cache = Paths.cache.uri.replace(/\/?$/, "/");
  if (
    uri.startsWith(cache) &&
    /^(?:[a-f0-9-]{36}\.(?:m4a|webm)|DocumentPicker\/(?!\.{1,2}$)[^/]+)$/i.test(
      uri.slice(cache.length),
    )
  )
    return uri;
  return "";
}
// Only retire the local input of a recording or a picker cache copy.
export async function retireOriginal(uri: string) {
  const cache = Paths.cache.uri.replace(/\/?$/, "/");
  if (uri.startsWith(cache)) return removeAudio(uri);
  return removeManagedAudio(uri);
}
export async function removeManagedAudio(uri: string) {
  if (audioRef(uri)) return deleteProtected(uri);
  const managed = recoverySource(uri);
  if (managed) return removeAudio(managed);
  throw Error(
    "No se pudo identificar la grabación. Se ha conservado para revisión.",
  );
}
export function cleanExports() {
  let failed = false;
  for (const file of Paths.cache.list()) {
    if (
      file instanceof File &&
      (isExport(file.name) || tempAudio.test(file.name))
    ) {
      try {
        file.delete();
      } catch {
        failed = true;
      }
    }
  }
  if (failed) throw Error("Quedan exportaciones temporales pendientes.");
}

export async function shareJson(text: string) {
  if (!(await Sharing.isAvailableAsync()))
    throw new Error("No se puede compartir en este dispositivo");
  const file = new File(Paths.cache, "origins-" + randomUUID() + ".json");
  try {
    file.write(text);
    await Sharing.shareAsync(file.uri, { mimeType: "application/json" });
  } finally {
    if (file.exists) file.delete();
  }
}
export async function shareAudio(uri: string) {
  if (!(await Sharing.isAvailableAsync()))
    throw new Error("No se puede compartir en este dispositivo");
  const source = await resolveAudio(uri);
  try {
    await Sharing.shareAsync(source);
  } finally {
    releaseAudio(source);
  }
}

export async function shareCopy(
  content: string,
  kind: "clip" | "story" | "answer" | "book",
  check?: () => void,
) {
  if (!(await Sharing.isAvailableAsync()))
    throw Error("No se puede compartir en este dispositivo");
  const file = new File(
    Paths.cache,
    "origins-" +
      randomUUID() +
      (kind === "clip" ? ".mp3" : kind === "book" ? ".html" : ".txt"),
  );
  try {
    if (kind === "clip") file.write(content, { encoding: "base64" });
    else file.write(content);
    check?.();
    await Sharing.shareAsync(file.uri, {
      mimeType:
        kind === "clip"
          ? "audio/mpeg"
          : kind === "book"
            ? "text/html"
            : "text/plain",
    });
  } finally {
    if (file.exists) file.delete();
  }
}

export async function downloadLegacy(url: string, authorization: string) {
  if (!(await Sharing.isAvailableAsync()))
    throw Error("No se puede compartir en este dispositivo");
  const file = new File(Paths.cache, "origins-" + randomUUID() + ".tar");
  try {
    await File.downloadFileAsync(url, file, {
      headers: { Authorization: authorization },
    });
    await Sharing.shareAsync(file.uri, { mimeType: "application/x-tar" });
  } finally {
    if (file.exists) file.delete();
  }
}

export async function audioSize(uri: string) {
  if (audioRef(uri)) return protectedSize(uri);
  const file = new File(uri);
  return file.exists ? file.size : null;
}
export async function readChunks(
  uri: string,
  write: (bytes: Uint8Array) => void,
  headers?: Record<string, string>,
) {
  if (audioRef(uri)) return readAudio(uri, write);
  const remote = /^https?:/.test(uri);
  const file = remote
    ? new File(Paths.cache, "origins-" + randomUUID() + ".part")
    : new File(uri);
  try {
    if (remote) await File.downloadFileAsync(uri, file, { headers });
    const handle = file.open();
    try {
      let remaining = file.size;
      while (remaining > 0) {
        const chunk = handle.readBytes(Math.min(remaining, 512 * 1024));
        if (!chunk.length) throw Error("No se pudo leer el archivo completo.");
        write(chunk);
        remaining -= chunk.length;
      }
    } finally {
      handle.close();
    }
  } finally {
    if (remote && file.exists) file.delete();
  }
}
export async function shareZip(
  build: (write: (bytes: Uint8Array) => void) => Promise<void>,
  password?: string,
  check: () => void = () => {},
) {
  if (!(await Sharing.isAvailableAsync()))
    throw Error("No se puede compartir en este dispositivo");
  const file = new File(Paths.cache, "origins-" + randomUUID() + ".zip");
  const encrypted = password
    ? new File(Paths.cache, "origins-" + randomUUID() + ".zip")
    : null;
  try {
    file.create();
    const handle = file.open();
    try {
      await build((bytes) => handle.writeBytes(bytes));
    } finally {
      handle.close();
    }
    if (encrypted && password) {
      // zip.js requires a secure random source before its first import.
      if (!globalThis.crypto)
        Object.defineProperty(globalThis, "crypto", {
          value: { getRandomValues },
          configurable: true,
        });
      else if (!globalThis.crypto.getRandomValues)
        Object.assign(globalThis.crypto, { getRandomValues });
      encrypted.create();
      const output = encrypted.open();
      try {
        await encryptExport(
          file.readableStream(),
          new WritableStream({
            write(bytes) {
              output.writeBytes(bytes);
            },
          }),
          password,
          check,
        );
      } finally {
        output.close();
      }
      file.delete();
    }
    check();
    await Sharing.shareAsync((encrypted ?? file).uri, {
      mimeType: "application/zip",
      UTI: "public.zip-archive",
    });
  } finally {
    try {
      if (file.exists) file.delete();
    } finally {
      if (encrypted?.exists) encrypted.delete();
    }
  }
}

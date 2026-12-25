import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
export async function persistAudio(uri: string, id: string, mime: string) {
  const extension = mime.includes("webm")
    ? "webm"
    : mime.includes("mpeg")
      ? "mp3"
      : mime.includes("wav")
        ? "wav"
        : "m4a";
  const target = new File(Paths.document, `${id}.${extension}`);
  new File(uri).copy(target);
  return target.uri;
}
export async function resolveAudio(uri: string) {
  return uri;
}
export async function removeAudio(uri: string) {
  const file = new File(uri);
  if (file.exists) file.delete();
}
export async function shareJson(text: string) {
  const file = new File(Paths.cache, "origins-recuerdos.json");
  file.write(text);
  if (await Sharing.isAvailableAsync())
    await Sharing.shareAsync(file.uri, { mimeType: "application/json" });
  else throw new Error("No se puede compartir en este dispositivo");
}
export async function shareAudio(uri: string) {
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
  else throw new Error("No se puede compartir en este dispositivo");
}

export async function shareCopy(content: string, kind: "clip" | "story") {
  if (!(await Sharing.isAvailableAsync()))
    throw Error("No se puede compartir en este dispositivo");
  const file = new File(
    Paths.cache,
    "origins-" + Date.now() + (kind === "clip" ? ".mp3" : ".txt"),
  );
  try {
    if (kind === "clip") file.write(content, { encoding: "base64" });
    else file.write(content);
    await Sharing.shareAsync(file.uri, {
      mimeType: kind === "clip" ? "audio/mpeg" : "text/plain",
    });
  } finally {
    if (file.exists) file.delete();
  }
}

export async function downloadLegacy(url: string, authorization: string) {
  if (!(await Sharing.isAvailableAsync()))
    throw Error("No se puede compartir en este dispositivo");
  const file = new File(Paths.cache, "origins-legado-" + Date.now() + ".tar");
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
  const file = new File(uri);
  return file.exists ? file.size : null;
}
export async function readChunks(
  uri: string,
  write: (bytes: Uint8Array) => void,
  headers?: Record<string, string>,
) {
  const remote = /^https?:/.test(uri);
  const file = remote
    ? new File(Paths.cache, "origins-source-" + Date.now())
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
) {
  if (!(await Sharing.isAvailableAsync()))
    throw Error("No se puede compartir en este dispositivo");
  const file = new File(Paths.cache, "origins-" + Date.now() + ".zip");
  file.create();
  try {
    const handle = file.open();
    try {
      await build((bytes) => handle.writeBytes(bytes));
    } finally {
      handle.close();
    }
    await Sharing.shareAsync(file.uri, {
      mimeType: "application/zip",
      UTI: "public.zip-archive",
    });
  } finally {
    if (file.exists) file.delete();
  }
}

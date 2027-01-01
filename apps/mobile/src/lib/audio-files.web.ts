import { encryptExport } from "./encrypted-export";
const database = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("raices-audio", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("audio");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
export function recoverySource(_uri: string): string {
  return "";
}
export async function persistAudio(
  uri: string,
  id: string,
  _mime: string,
  _user?: string,
  plan?: (ref: string) => Promise<void>,
) {
  await plan?.("idb:" + id);
  const blob = await (await fetch(uri)).blob();
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("audio", "readwrite");
    tx.objectStore("audio").put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  db.close();
  return `idb:${id}`;
}
export async function resolveAudio(uri: string) {
  if (!uri.startsWith("idb:")) return uri;
  const db = await database();
  const blob = await new Promise<Blob>((resolve, reject) => {
    const req = db.transaction("audio").objectStore("audio").get(uri.slice(4));
    req.onsuccess = () =>
      req.result
        ? resolve(req.result)
        : reject(new Error("No se encuentra el audio local"));
    req.onerror = () => reject(req.error);
  });
  db.close();
  return URL.createObjectURL(blob);
}
export async function removeAudio(uri: string) {
  if (!uri.startsWith("idb:")) return;
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("audio", "readwrite");
      tx.objectStore("audio").delete(uri.slice(4));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
function download(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function shareJson(text: string) {
  download(
    URL.createObjectURL(new Blob([text], { type: "application/json" })),
    "origins-recuerdos.json",
  );
}
export async function shareAudio(uri: string) {
  const url = await resolveAudio(uri);
  download(url, "origins-audio");
}

export async function shareCopy(
  content: string,
  kind: "clip" | "story" | "answer" | "book",
  check?: () => void,
) {
  check?.();
  if (kind === "book") {
    download(
      URL.createObjectURL(
        new Blob([content], { type: "text/html;charset=utf-8" }),
      ),
      "origins-libro.html",
    );
    return;
  }
  const blob =
    kind === "clip"
      ? new Blob([Uint8Array.from(atob(content), (c) => c.charCodeAt(0))], {
          type: "audio/mpeg",
        })
      : new Blob([content], { type: "text/plain;charset=utf-8" });
  download(
    URL.createObjectURL(blob),
    kind === "clip"
      ? "origins-clip.mp3"
      : kind === "answer"
        ? "origins-respuesta.txt"
        : "origins-historia.txt",
  );
}

export async function downloadLegacy(url: string, authorization: string) {
  const response = await fetch(url, {
    headers: { Authorization: authorization },
    cache: "no-store",
  });
  if (!response.ok)
    throw Error(
      "No se pudo exportar. Actualiza el legado y revisa sus permisos.",
    );
  download(URL.createObjectURL(await response.blob()), "origins-legado.tar");
}

export async function audioSize(uri: string) {
  if (!uri.startsWith("idb:")) return null;
  const db = await database();
  try {
    return await new Promise<number | null>((resolve, reject) => {
      const req = db
        .transaction("audio")
        .objectStore("audio")
        .get(uri.slice(4));
      req.onsuccess = () => resolve(req.result?.size ?? null);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}
export async function readChunks(
  uri: string,
  write: (bytes: Uint8Array) => void,
  headers?: Record<string, string>,
) {
  const url = await resolveAudio(uri);
  try {
    const response = await fetch(url, { cache: "no-store", headers });
    if (!response.ok)
      throw Error(
        "Falta un original. Actualiza el archivo y vuelve a intentarlo.",
      );
    if (!response.body) {
      write(new Uint8Array(await response.arrayBuffer()));
      return;
    }
    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        write(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
  } finally {
    if (url.startsWith("blob:")) URL.revokeObjectURL(url);
  }
}
export async function shareZip(
  build: (write: (bytes: Uint8Array) => void) => Promise<void>,
  password?: string,
  check: () => void = () => {},
) {
  const parts: Blob[] = [];
  let buffer: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const flush = () => {
    if (buffer.length) parts.push(new Blob(buffer));
    buffer = [];
    size = 0;
  };
  const write = (bytes: Uint8Array) => {
    buffer.push(new Uint8Array(bytes));
    size += bytes.length;
    if (size >= 4 * 1024 * 1024) flush();
  };
  await build(write);
  flush();
  check();
  if (password) {
    const source = new Blob(parts);
    parts.length = 0;
    await encryptExport(
      source.stream(),
      new WritableStream({ write }),
      password,
      check,
    );
    flush();
    check();
  }
  download(
    URL.createObjectURL(new Blob(parts, { type: "application/zip" })),
    "origins-" + new Date().toISOString().slice(0, 10) + ".zip",
  );
}

export function cleanExports() {}
export const removeManagedAudio = removeAudio;

export function releaseAudio(uri: string) {
  if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
}

export async function retireOriginal(uri: string) {
  releaseAudio(uri);
}

import { Zip, ZipPassThrough, strToU8 } from "fflate";
import type { ArchivePlan, Library, StorageReport } from "@raices/shared";
import { prepareSelection, type Source } from "./memory-batch";
import { apiUrl, readExportFile, request } from "./api";
import { audioSize, readChunks, shareZip } from "./audio-files";

const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/markdown": "md",
  "text/vnd.familysearch.gedcom": "ged",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "docx",
  "audio/mp4": "m4a",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/flac": "flac",
  "audio/x-flac": "flac",
  "audio/aac": "aac",
  "audio/x-caf": "caf",
  "audio/3gpp": "3gp",
  "video/webm": "webm",
  "video/mp4": "mp4",
};
export const storageReport = () =>
  request<StorageReport>("/storage", {}, 20000);
export function formatSize(bytes: number) {
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(
    3,
    Math.max(0, Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024))),
  );
  return (
    (bytes / 1024 ** i).toLocaleString("es", { maximumFractionDigits: 1 }) +
    " " +
    units[i]
  );
}
export async function backup(
  data: Library,
  progress: (value: string) => void,
  check: () => void,
  password?: string,
  selection?: readonly string[],
) {
  if (selection && (!password || password.trim().length < 16))
    throw Error("Usa una frase de al menos 16 caracteres.");
  const remote = apiUrl ? await request<ArchivePlan>("/export/complete") : null;
  check();
  const inventory = remote ? await storageReport() : null;
  const verify = (stamp?: string) => {
    check();
    if (stamp !== remote?.stamp)
      throw Error(
        "Han cambiado los archivos o sus permisos. Vuelve a exportar.",
      );
  };
  verify(inventory?.stamp);
  const finish = async () =>
    verify(remote ? (await storageReport()).stamp : undefined);
  if (selection) {
    const { conversations, sources, results } = await prepareSelection(
      selection,
      data.conversations,
      remote,
      inventory,
      audioSize,
      check,
    );
    if (conversations.length) {
      await writeBackup(
        { conversations, exportedAt: new Date().toISOString() },
        sources,
        { limited: true, excluded: results.size - conversations.length },
        progress,
        check,
        finish,
        password,
      );
    }
    return results;
  }
  const known = new Set(
    inventory?.files.filter((f) => f.kind === "audio").map((f) => f.id),
  );
  const local = data.conversations.filter(
    (c) => c.status === "local" && !known.has(c.id),
  );
  const records = local.map(({ audioUri, ...record }) => record);
  const library = remote
    ? {
        ...remote.data,
        conversations: [...remote.data.conversations, ...records],
      }
    : {
        ...data,
        discoveries: undefined,
        conversations: records,
        exportedAt: new Date().toISOString(),
      };
  const sources: Source[] = [
    ...(remote?.files ?? []).map(({ url, ...f }) => ({
      ...f,
      uri: url,
    })),
    ...local.map((c) => ({
      id: c.id,
      kind: "audio" as const,
      mime: c.mimeType || "audio/mp4",
      size: null,
      excluded: false,
      local: true,
      uri: c.audioUri || "",
    })),
  ];
  await writeBackup(
    library,
    sources,
    {
      account: remote?.account,
      excluded: remote?.excluded ?? 0,
      limited: remote?.data.limited ?? false,
    },
    progress,
    check,
    finish,
    password,
  );
}

async function writeBackup(
  library: unknown,
  sources: Source[],
  metadata: { account?: unknown; excluded: number; limited: boolean },
  progress: (value: string) => void,
  check: () => void,
  finish: () => Promise<void>,
  password?: string,
) {
  if (sources.length >= 65530)
    throw Error("El número de archivos supera el límite del formato ZIP.");
  let expected = 0;
  for (const file of sources) {
    check();
    if (file.local && file.size === null) {
      file.size = file.uri ? await audioSize(file.uri) : null;
      if (!file.size)
        throw Error("Falta una grabación local. Revisa el almacenamiento.");
    }
    expected += file.size ?? 0;
    if (expected >= 0xffffffff)
      throw Error(
        "La copia supera el límite de 4 GB del ZIP. Exporta el JSON y descarga los originales por separado.",
      );
  }
  await shareZip(
    async (write) => {
      let total = 0;
      const zip = new Zip((error, chunk) => {
        if (error) throw error;
        total += chunk.length;
        if (total >= 0xffffffff)
          throw Error(
            "El archivo supera el límite de 4 GB de esta exportación ZIP.",
          );
        if (chunk.length) write(chunk);
      });
      const json = (name: string, value: unknown) => {
        const entry = new ZipPassThrough(name);
        zip.add(entry);
        entry.push(strToU8(JSON.stringify(value, null, 2)), true);
      };
      json("recuerdos.json", library);
      if (metadata.account !== undefined) json("cuenta.json", metadata.account);
      const files = [];
      for (const [index, f] of sources.entries()) {
        check();
        progress("Preparando archivo " + (index + 1) + " de " + sources.length);
        const directory = f.local
          ? "pendientes"
          : f.kind === "document"
            ? "documentos"
            : f.kind === "answer"
              ? "respuestas"
              : "audios";
        const path =
          directory +
          "/" +
          String(index + 1).padStart(4, "0") +
          "." +
          (extensions[f.mime.split(";")[0]] ?? "bin");
        const entry = new ZipPassThrough(path);
        zip.add(entry);
        let bytes = 0;
        if (!f.uri)
          throw Error("Falta una grabación local. Revisa el almacenamiento.");
        const read = f.local ? readChunks : readExportFile;
        await read(f.uri, (chunk) => {
          check();
          bytes += chunk.length;
          entry.push(chunk, false);
        });
        if (!bytes || (f.size !== null && bytes !== f.size))
          throw Error(
            "No se pudo verificar un archivo. No se ha generado una copia parcial.",
          );
        entry.push(new Uint8Array(), true);
        files.push({
          path,
          id: f.id,
          position: f.position,
          mime: f.mime,
          bytes,
        });
      }
      json("inventario.json", {
        format: "origins-1",
        excluded: metadata.excluded,
        limited: metadata.limited,
        files,
      });
      zip.end();
      await finish();
    },
    password,
    check,
  );
}

export function releasable(
  data: Library,
  report: StorageReport,
  sizes: Map<string, number>,
) {
  const verified = new Map(
    report.files
      .filter((f) => f.kind === "audio" && f.size)
      .map((f) => [f.id, f.size]),
  );
  return data.conversations.filter(
    (c) =>
      c.status === "ready" &&
      c.audioUri &&
      sizes.has(c.id) &&
      verified.get(c.id) === sizes.get(c.id),
  );
}

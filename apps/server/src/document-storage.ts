import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cloud } from "./audio.ts";
import { dataDir } from "./db.ts";
import { digital, directText } from "./digital-document.ts";

const directory = join(dataDir, "documents");
export function validDocumentFile(buffer: Buffer, mime: string) {
  if (digital.includes(mime)) {
    try {
      directText(buffer, mime);
      return true;
    } catch {
      return false;
    }
  }
  if (mime === "video/mp4")
    return (
      buffer.length > 16 &&
      buffer.subarray(4, 8).toString() === "ftyp" &&
      /^(isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(
        buffer.subarray(8, 12).toString(),
      )
    );
  if (mime === "application/pdf")
    return buffer.subarray(0, 5).toString() === "%PDF-";
  if (mime === "image/jpeg") return buffer[0] === 0xff && buffer[1] === 0xd8;
  if (mime === "image/png")
    return buffer
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === "image/webp")
    return (
      buffer.subarray(0, 4).toString() === "RIFF" &&
      buffer.subarray(8, 12).toString() === "WEBP"
    );
  return false;
}
export async function saveDocumentFile(
  path: string,
  buffer: Buffer,
  mime: string,
) {
  if (cloud) {
    const { error } = await cloud.storage
      .from("family-documents")
      .upload(path, buffer, { contentType: mime, upsert: false });
    if (error) throw error;
  } else {
    await mkdir(join(directory, path.split("/")[0]), { recursive: true });
    await writeFile(join(directory, path), buffer, { mode: 0o600, flag: "wx" });
  }
}
export async function readDocumentFile(path: string) {
  if (cloud) {
    const { data, error } = await cloud.storage
      .from("family-documents")
      .download(path);
    if (error) throw error;
    return Buffer.from(await data.arrayBuffer());
  }
  return readFile(join(directory, path));
}
export async function deleteDocumentFile(path: string) {
  if (cloud) {
    const { error } = await cloud.storage
      .from("family-documents")
      .remove([path]);
    if (error) throw error;
  } else await rm(join(directory, path), { force: true });
}

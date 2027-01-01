import {
  documentFileError,
  documentKinds,
  documentMime,
  normalizeName,
} from "@raices/shared";
import type { DocumentPickerAsset } from "expo-document-picker";

export type Category = (typeof documentKinds)[number];
export type Draft = {
  file?: DocumentPickerAsset;
  kind: Category;
  title: string;
  author: string;
  perspective: string;
  date: string;
  prevent: boolean;
  saved?: string;
  duplicate?: string;
  error?: string;
};

export function mimeOf(file: DocumentPickerAsset) {
  return documentMime(file.name, file.file?.type || file.mimeType);
}

export function suggestion(file: DocumentPickerAsset): Category | undefined {
  const mime = mimeOf(file);
  if (!mime) return;
  if (mime === "video/mp4") return "Vídeo";
  const name = normalizeName(file.name.replace(/[_.-]/g, " "));
  if (/\b(carta|postal|correspondencia)\b/.test(name)) return "Carta";
  if (/\b(acta|partida|certificado|dni|pasaporte)\b/.test(name))
    return "Documento oficial";
  if (/\b(objeto|reliquia)\b/.test(name)) return "Objeto familiar";
  if (mime.startsWith("image/")) return "Fotografía antigua";
  if (!documentFileError("Documento familiar", mime))
    return "Documento familiar";
}

export function draftError({ file, kind, title }: Draft) {
  if (!file) return "Elige un archivo.";
  return (
    documentFileError(kind, mimeOf(file), file.file?.size ?? file.size) ||
    (!title.trim() ? "Escribe un título." : null)
  );
}

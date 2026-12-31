export const documentKinds = [
  "Documento familiar",
  "Fotografía antigua",
  "Documento oficial",
  "Carta",
  "Objeto familiar",
  "Vídeo",
] as const;

export const maxDocumentBytes = 20 * 1024 * 1024;
const formats: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  ged: "text/vnd.familysearch.gedcom",
  gedcom: "text/vnd.familysearch.gedcom",
};
const supported = new Set(Object.values(formats));

export function documentFormats(kind: string) {
  if (kind === "Vídeo") return "MP4";
  if (kind === "Fotografía antigua") return "JPG, PNG o WebP";
  return "PDF, DOCX, JPG, PNG, WebP, TXT, Markdown o GEDCOM";
}

// El selector puede omitir el tipo o identificar Markdown y GEDCOM como texto.
export function documentMime(name: string, type = "") {
  const ext = name.match(/\.([^.]+)$/)?.[1].toLowerCase() ?? "";
  const inferred = Object.hasOwn(formats, ext) ? formats[ext] : "";
  const mime = type.split(";")[0].trim().toLowerCase();
  if (!mime || mime === "application/octet-stream") return inferred;
  if (inferred.startsWith("text/") && !supported.has(mime)) return inferred;
  if (inferred.startsWith("text/") && mime.startsWith("text/")) return inferred;
  if (inferred && inferred !== mime) return "";
  return mime;
}

export function documentFileError(kind: string, mime: string, size?: number) {
  if (size === 0) return "El archivo está vacío. Elige otro archivo.";
  if (size !== undefined && size > maxDocumentBytes)
    return "El archivo supera los 20 MB. Elige uno más pequeño.";
  if (!supported.has(mime))
    return "No se reconoce el formato. Elige un archivo compatible.";
  if (kind === "Vídeo" && mime !== "video/mp4")
    return "Para Vídeo, elige un MP4 o cambia de categoría.";
  if (kind !== "Vídeo" && mime === "video/mp4")
    return "Para guardar un MP4, selecciona Vídeo.";
  if (kind === "Fotografía antigua" && !mime.startsWith("image/"))
    return "Para Fotografía antigua, elige una imagen o cambia de categoría.";
  return null;
}

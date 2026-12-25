import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import { XMLParser } from "fast-xml-parser";
import type { Extraction } from "@raices/shared";

export const docx =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const digital = [
  "text/plain",
  "text/markdown",
  "text/vnd.familysearch.gedcom",
  docx,
];
export function directText(buffer: Buffer, mime: string) {
  if (mime !== docx) {
    const text = new TextDecoder("utf8", { fatal: true }).decode(buffer);
    if (!text.trim() || text.includes("\0") || text.length > 300000)
      throw Error("Texto no válido");
    return text;
  }
  const file = unzipSync(buffer, {
    filter: (f) => f.name === "word/document.xml" && f.originalSize <= 4000000,
  })["word/document.xml"];
  if (!file) throw Error("DOCX no válido");
  const xml = new TextDecoder("utf8", { fatal: true }).decode(file);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error("XML no válido");
  const tree = new XMLParser({
    preserveOrder: true,
    trimValues: false,
    parseTagValue: false,
    processEntities: false,
  }).parse(xml);
  const lines: string[] = [];
  function visit(nodes: Record<string, unknown>[], depth = 0, parent = "") {
    if (depth > 100) throw Error("Documento demasiado anidado");
    for (const node of nodes)
      for (const [tag, value] of Object.entries(node)) {
        if (tag === "w:del" || tag === "w:moveFrom") continue;
        if (parent === "w:t" && tag === "#text" && typeof value === "string")
          lines.push(
            value
              .replaceAll("&lt;", "<")
              .replaceAll("&gt;", ">")
              .replaceAll("&amp;", "&"),
          );
        if (Array.isArray(value)) visit(value, depth + 1, tag);
        if (tag === "w:p" || tag === "w:br") lines.push("\n");
        if (tag === "w:tab") lines.push("\t");
      }
  }
  visit(tree);
  return directText(Buffer.from(lines.join("")), "text/plain");
}
export async function selectablePdf(file: Buffer) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(file),
    useSystemFonts: false,
    standardFontDataUrl: fileURLToPath(
      new URL(
        "../../standard_fonts/",
        import.meta.resolve("pdfjs-dist/legacy/build/pdf.mjs"),
      ),
    ),
  });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const text = content.items
        .map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : ""))
        .join("")
        .trim();
      if (!text) return null;
      pages.push(text);
      page.cleanup();
    }
    return pages.join("\n\n");
  } finally {
    await task.destroy();
  }
}
export function sections(text: string) {
  if (text.length > 300000) throw Error("Documento demasiado extenso");
  const parts: string[] = [];
  while (text.length > 12000) {
    const line = text.lastIndexOf("\n", 11999);
    const end = line >= 6000 ? line + 1 : 12000;
    parts.push(text.slice(0, end));
    text = text.slice(end);
  }
  return [...parts, text];
}
// Keys are local to each model call. Equal names across sections require review.
export function combine(parts: Extraction[]): Extraction {
  return {
    summary: parts.map((p) => p.summary).join("\n"),
    people: parts.flatMap((p, i) =>
      p.people.map((x) => ({ ...x, key: i + "/" + x.key })),
    ),
    claims: parts.flatMap((p, i) =>
      p.claims.map((x) => ({
        ...x,
        key: i + "/" + x.key,
        personKey: x.personKey === null ? null : i + "/" + x.personKey,
      })),
    ),
    relationships: parts.flatMap((p, i) =>
      p.relationships.map((x) => ({
        ...x,
        fromKey: i + "/" + x.fromKey,
        toKey: i + "/" + x.toKey,
        claimKey: i + "/" + x.claimKey,
      })),
    ),
    events: parts.flatMap((p, i) =>
      p.events.map((x) => ({
        ...x,
        key: i + "/" + x.key,
        personKeys: x.personKeys.map((k) => i + "/" + k),
        claimKeys: x.claimKeys.map((k) => i + "/" + k),
      })),
    ),
  };
}

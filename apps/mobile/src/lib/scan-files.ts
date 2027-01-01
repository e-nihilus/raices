import { Platform } from "react-native";
import { File as LocalFile, Paths } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { DocumentPickerAsset as Asset } from "expo-document-picker";
import { maxDocumentBytes } from "@raices/shared";
import { rectify, type Frame } from "./scan-geometry";

export type ScanPage = {
  original: Asset;
  image: Asset;
  width: number;
  height: number;
};

function makeFile(data: Uint8Array, name: string, mimeType: string): Asset {
  if (data.length > maxDocumentBytes)
    throw Error(
      "La copia supera los 20 MB. Reduce el número de páginas o recorta la imagen.",
    );
  const meta = { name, mimeType, size: data.length, lastModified: Date.now() };
  if (Platform.OS === "web") {
    const file = new File([new Uint8Array(data)], name, { type: mimeType });
    return { ...meta, file, uri: URL.createObjectURL(file) };
  }
  const file = new LocalFile(Paths.cache, randomUUID() + "-" + name);
  file.create();
  file.write(data);
  return { ...meta, uri: file.uri };
}

export function disposeCopy(asset: Asset) {
  if (asset.uri.startsWith("blob:")) URL.revokeObjectURL(asset.uri);
  else if (
    Platform.OS !== "web" &&
    asset.uri.startsWith(Paths.cache.uri.replace(/\/?$/, "/"))
  ) {
    const file = new LocalFile(asset.uri);
    if (file.exists) file.delete();
  }
}

async function jpeg(page: ScanPage, rotate = false) {
  const ctx = ImageManipulator.manipulate(page.image.uri);
  try {
    if (Math.max(page.width, page.height) > 1800)
      ctx.resize(
        page.width >= page.height ? { width: 1800 } : { height: 1800 },
      );
    if (rotate) ctx.rotate(90);
    const image = await ctx.renderAsync();
    try {
      const saved = await image.saveAsync({
        format: SaveFormat.JPEG,
        compress: 0.93,
      });
      try {
        return Platform.OS === "web"
          ? new Uint8Array(await (await fetch(saved.uri)).arrayBuffer())
          : await new LocalFile(saved.uri).bytes();
      } finally {
        disposeCopy({ ...page.image, uri: saved.uri });
      }
    } finally {
      if (
        Platform.OS === "web" &&
        "uri" in image &&
        typeof image.uri === "string" &&
        image.uri.startsWith("blob:")
      )
        URL.revokeObjectURL(image.uri);
      image.release();
    }
  } finally {
    ctx.release();
  }
}

export async function transform(
  page: ScanPage,
  frame?: Frame,
): Promise<ScanPage> {
  let data = await jpeg(page, !frame);
  let width = page.height,
    height = page.width;
  if (frame) {
    const [{ decode, encode }, { Buffer }] = await Promise.all([
      import("jpeg-js"),
      import("buffer"),
    ]);
    const result = rectify(
      decode(data, { useTArray: true, maxResolutionInMP: 4 }),
      frame,
    );
    // jpeg-js requires Buffer when loaded as a module.
    const runtime = globalThis as { Buffer?: typeof Buffer };
    const install = !runtime.Buffer;
    try {
      if (install) runtime.Buffer = Buffer;
      data = new Uint8Array(encode(result, 92).data);
    } finally {
      if (install) delete runtime.Buffer;
    }
    width = result.width;
    height = result.height;
  } else {
    const ratio = Math.min(1, 1800 / Math.max(width, height));
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }
  return {
    original: page.original,
    image: makeFile(data, "Foto editada.jpg", "image/jpeg"),
    width,
    height,
  };
}

export async function scanPdf(pages: ScanPage[]) {
  const { PDFDocument } = await import("pdf-lib/dist/pdf-lib.esm.min.js");
  const pdf = await PDFDocument.create({ updateMetadata: false });
  let size = 0;
  for (const page of pages) {
    const bytes = await jpeg(page);
    size += bytes.length;
    if (size > maxDocumentBytes)
      throw Error(
        "El PDF supera los 20 MB. Guarda menos páginas por documento.",
      );
    const image = await pdf.embedJpg(bytes);
    const { width, height } = image.scaleToFit(595, 842);
    pdf.addPage([width, height]).drawImage(image, { width, height });
  }
  return makeFile(await pdf.save(), "Escaneo.pdf", "application/pdf");
}

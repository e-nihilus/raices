import { useEffect, useState } from "react";
import { Image, Platform } from "react-native";
import { File, FileMode } from "expo-file-system";
import type { DocumentPickerAsset } from "expo-document-picker";
import { mimeOf } from "../lib/document-import";
import { Copy } from "./ui";

async function excerpt(file: DocumentPickerAsset) {
  if (file.file) return file.file.slice(0, 2048).text();
  const handle = new File(file.uri).open(FileMode.ReadOnly);
  try {
    return new TextDecoder().decode(handle.readBytes(2048));
  } finally {
    handle.close();
  }
}

export function LocalDocumentPreview({ file }: { file: DocumentPickerAsset }) {
  const mime = mimeOf(file);
  const [text, setText] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    if (mime.startsWith("text/"))
      void excerpt(file).then(
        (value) => {
          if (active) setText(value.trim().slice(0, 360));
        },
        () => {
          if (active) setFailed(true);
        },
      );
    return () => {
      active = false;
    };
  }, [file, mime]);
  const size = file.file?.size ?? file.size;
  const format =
    mime === "text/plain"
      ? "TXT"
      : mime.includes("wordprocessingml")
        ? "DOCX"
        : mime.includes("gedcom")
          ? "GEDCOM"
          : mime.split("/")[1]?.toUpperCase();
  return (
    <>
      <Copy kind="small">
        {format}
        {size != null
          ? " · " +
            (size < 1024 ? size + " bytes" : Math.ceil(size / 1024) + " KB")
          : ""}{" "}
        · Vista previa local
      </Copy>
      {failed ? (
        <Copy kind="small">No se pudo mostrar el contenido.</Copy>
      ) : mime.startsWith("image/") ? (
        <Image
          accessibilityLabel={file.name}
          source={{ uri: file.uri }}
          resizeMode="contain"
          style={{ width: "100%", height: 180 }}
          onError={() => setFailed(true)}
        />
      ) : mime.startsWith("text/") ? (
        <Copy kind="small" numberOfLines={6}>
          {text || "Sin extracto disponible"}
        </Copy>
      ) : Platform.OS === "web" && mime === "video/mp4" ? (
        <video
          src={file.uri}
          controls
          preload="metadata"
          style={{ width: "100%", maxHeight: 210 }}
          onError={() => setFailed(true)}
        />
      ) : Platform.OS === "web" &&
        mime === "application/pdf" &&
        file.file?.type === mime ? (
        <iframe
          title="Vista previa del PDF"
          src={file.uri}
          style={{ width: "100%", height: 275, border: 0 }}
        />
      ) : (
        <Copy kind="small">
          Solo se muestran los datos del archivo en este dispositivo.
        </Copy>
      )}
    </>
  );
}

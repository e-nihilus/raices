import { Platform } from "react-native";
import { Copy } from "./ui";

export function RecordingNotice({ compact = false }: { compact?: boolean }) {
  if (compact)
    return (
      <Copy kind="small" style={{ fontSize: 14, lineHeight: 20 }}>
        {Platform.OS === "web"
          ? "Si cierras o recargas la pestaña antes de guardar, puedes perder el audio."
          : "Si cierras Origins antes de guardar, puedes perder el audio."}
      </Copy>
    );
  return (
    <Copy kind="small">
      {Platform.OS === "web"
        ? "Mantén esta pestaña abierta hasta confirmar el guardado. Cerrar o recargar antes puede borrar el audio temporal."
        : "Mantén Origins abierto hasta confirmar el guardado. Si se cierra durante la grabación, puede perderse el audio temporal."}
    </Copy>
  );
}

import { Platform } from "react-native";
import { Copy } from "./ui";

export function RecordingNotice() {
  return (
    <Copy kind="small">
      {Platform.OS === "web"
        ? "Mantén esta pestaña abierta hasta confirmar el guardado. Cerrar o recargar antes puede borrar el audio temporal."
        : "Mantén Origins abierto hasta confirmar el guardado. Si se cierra durante la grabación, puede perderse el audio temporal."}
    </Copy>
  );
}

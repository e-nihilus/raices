import { useState } from "react";
import { Modal, ScrollView } from "react-native";
import { useDeviceLocked } from "./DeviceLock";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Card, Copy } from "./ui";

const labels = {
  idle: "",
  finalizing: "Terminando la grabación…",
  protecting: "Protegiendo el audio…",
  protected: "Audio protegido",
  saving: "Guardando el recuerdo…",
  pending: "Audio pendiente de guardar",
  saved: "Recuerdo guardado",
  discarding: "Eliminando la grabación…",
  cleanup: "Eliminación pendiente",
};
export function AudioSavePanel() {
  const { audioSave: save } = useLibrary();
  const [confirm, setConfirm] = useState(false);
  if (useDeviceLocked() || save.postponed || save.phase === "idle") return null;
  return (
    <Modal
      transparent
      animationType="none"
      onRequestClose={() => setConfirm(false)}
    >
      <ScrollView
        style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          padding: 24,
        }}
      >
        <Card>
          <Copy kind="heading">{labels[save.phase]}</Copy>
          {!!save.message && <Copy>{save.message}</Copy>}
          {save.phase === "pending" &&
            (confirm ? (
              <>
                <Copy>
                  Se eliminará esta toma y sus copias locales. No podrás
                  recuperarla.
                </Copy>
                <Button
                  destructive
                  label="Eliminar definitivamente"
                  onPress={() => {
                    setConfirm(false);
                    void save.discard();
                  }}
                />
                <Button
                  secondary
                  label="Cancelar"
                  onPress={() => setConfirm(false)}
                />
              </>
            ) : (
              <>
                <Button
                  label={
                    save.restored
                      ? "Recuperar grabación"
                      : "Reintentar guardado"
                  }
                  onPress={() => void save.retry()}
                />
                {save.restored && (
                  <Button
                    secondary
                    label="Revisar más tarde"
                    onPress={save.postpone}
                  />
                )}
                <Button
                  secondary
                  destructive
                  label="Descartar grabación"
                  onPress={() => setConfirm(true)}
                />
              </>
            ))}
          {save.phase === "cleanup" && (
            <Button
              label="Reintentar eliminación"
              onPress={() => void save.discard()}
            />
          )}
          {save.phase === "saved" && !!save.message && (
            <>
              <Button
                label="Abrir recuerdo"
                onPress={() => void save.retry()}
              />
              <Button secondary label="Cerrar" onPress={save.dismiss} />
            </>
          )}
        </Card>
      </ScrollView>
    </Modal>
  );
}

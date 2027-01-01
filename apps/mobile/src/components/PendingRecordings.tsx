import { memoryDescription, memoryStatus } from "../lib/memory-status";
import { useEffect, useRef, useState } from "react";
import { Pressable } from "react-native";
import { router, useIsFocused } from "expo-router";
import { formatTime, type Conversation } from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { apiUrl } from "../lib/api";
import { pendingSummary } from "../lib/pending-recordings";
import { Button, Card, Copy, Icon, styles } from "./ui";

export function PendingRecordings({
  items,
  blocked,
}: {
  items: Conversation[];
  blocked: boolean;
}) {
  const lib = useLibrary();
  const [ids, select] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [note, notify] = useState("");
  const focused = useIsFocused();
  const stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [focused],
  );
  const chosen = items.filter((c) => ids.includes(c.id));
  const disabled = blocked || sending || lib.networkBusy || lib.recording;

  function sendSelected() {
    if (disabled || !chosen.length) return;
    stop.current = false;
    setSending(true);
    notify("");
    void lib.run(async () => {
      let sent = 0;
      try {
        for (const item of chosen) {
          if (stop.current) break;
          notify("Enviando " + (sent + 1) + " de " + chosen.length + "…");
          await lib.retry(item);
          sent++;
          select((previous) => previous.filter((id) => id !== item.id));
        }
      } finally {
        setSending(false);
        notify(
          (sent < chosen.length ? "Envío detenido. " : "") +
            "Envíos confirmados en este lote: " +
            sent +
            " de " +
            chosen.length +
            ".",
        );
      }
    });
  }

  return (
    <>
      {!!items.length && (
        <Card>
          <Copy kind="heading">Solo en este dispositivo</Copy>
          <Copy kind="label">{pendingSummary(items)}</Copy>
          <Copy kind="small">
            El ZIP incluye toda la biblioteca permitida y todos los audios
            pendientes. Los borradores de entrevistas quedan fuera.
          </Copy>
          <Button
            secondary
            icon="archive"
            label="Crear copia cifrada"
            disabled={disabled}
            onPress={() =>
              router.push({
                pathname: "/preferences/[section]",
                params: { section: "data", encrypted: "1" },
              })
            }
          />
          {!!apiUrl && (
            <>
              <Copy kind="small">
                La selección solo afecta al envío para transcripción y análisis
                con IA. Los audios se enviarán de uno en uno.
              </Copy>
              <Button
                secondary
                label={
                  chosen.length === items.length
                    ? "Quitar selección"
                    : "Seleccionar todos"
                }
                disabled={disabled}
                onPress={() =>
                  select(
                    chosen.length === items.length
                      ? []
                      : items.map((c) => c.id),
                  )
                }
              />
              <Button
                label={"Enviar selección con IA (" + chosen.length + ")"}
                icon="upload-cloud"
                disabled={disabled || !chosen.length}
                onPress={sendSelected}
              />
            </>
          )}
        </Card>
      )}
      {sending && chosen.length > 1 && (
        <Button
          secondary
          label="Detener después de este audio"
          onPress={() => {
            stop.current = true;
            notify("Se detendrá al terminar el audio actual.");
          }}
        />
      )}
      {!!note && <Copy accessibilityLiveRegion="polite">{note}</Copy>}
      {items.map((c) => {
        const checked = ids.includes(c.id);
        return (
          <Card key={c.id}>
            <Copy kind="label">{c.title}</Copy>
            <Copy kind="small">
              {new Date(c.createdAt).toLocaleString("es")} ·{" "}
              {formatTime(Math.round(c.duration))}
            </Copy>
            {!!apiUrl && (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked, disabled }}
                accessibilityLabel={
                  "Seleccionar " +
                  memoryDescription(c, memoryStatus(c, lib.uploadingIds))
                }
                disabled={disabled}
                style={[
                  styles.row,
                  { gap: 10, minHeight: 48, opacity: disabled ? 0.6 : 1 },
                ]}
                onPress={() =>
                  select((previous) =>
                    checked
                      ? previous.filter((id) => id !== c.id)
                      : [...previous, c.id],
                  )
                }
              >
                <Icon name={checked ? "check-square" : "square"} size={22} />
                <Copy>{checked ? "Seleccionado" : "Seleccionar"}</Copy>
              </Pressable>
            )}
            <Button
              secondary
              label="Escuchar y revisar"
              disabled={disabled}
              onPress={() =>
                router.push({ pathname: "/memory/[id]", params: { id: c.id } })
              }
            />
          </Card>
        );
      })}
    </>
  );
}

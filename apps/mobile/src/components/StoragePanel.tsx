import { PendingRecordings } from "./PendingRecordings";
import { useEffect, useState, useRef } from "react";
import { Platform, View } from "react-native";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import type { StorageReport } from "@raices/shared";
import { Button, Card, Copy, colors, Field, styles } from "./ui";
import { useLibrary } from "../state/LibraryProvider";
import { audioSize } from "../lib/audio-files";
import { apiUrl, request } from "../lib/api";
import { formatSize, releasable, storageReport } from "../lib/backup";
import { preference } from "../lib/preferences";

function Metric({ name, value }: { name: string; value: string }) {
  return (
    <View style={[styles.row, { justifyContent: "space-between" }]}>
      <Copy style={{ flex: 1 }}>{name}</Copy>
      <Copy kind="label">{value}</Copy>
    </View>
  );
}
const total = (values: number[]) => values.reduce((sum, n) => sum + n, 0);
export function StoragePanel() {
  const lib = useLibrary(),
    data = lib.actualData,
    focused = useIsFocused();
  const [sizes, setSizes] = useState<Map<string, number>>(),
    [remote, setRemote] = useState<StorageReport>(),
    [failed, setFailed] = useState(false),
    [attempt, reload] = useState(0);
  const [confirm, choose] = useState<string[]>(),
    [busy, setBusy] = useState(false),
    [note, notify] = useState("");
  useEffect(() => {
    if (!focused) return;
    let active = true;
    async function measure() {
      const result = new Map<string, number>();
      for (const c of data.conversations) {
        if (!active) return;
        if (c.audioUri) {
          const n = await audioSize(c.audioUri).catch(() => null);
          if (n) result.set(c.id, n);
        }
      }
      if (active) setSizes(result);
    }
    void measure();
    if (apiUrl)
      void storageReport()
        .then((report) => {
          if (active) {
            setRemote(report);
            setFailed(false);
          }
        })
        .catch(() => {
          if (active) {
            setFailed(true);
            setRemote(undefined);
          }
        });
    return () => {
      active = false;
    };
  }, [data, attempt, focused]);
  const pending = data.conversations.filter((c) => c.status === "local");
  const available = remote && sizes ? releasable(data, remote, sizes) : [];
  const amount = total(available.map((c) => sizes!.get(c.id)!));
  const files = remote?.files ?? [];
  const sum = (kind: string) =>
    formatSize(
      total(files.filter((f) => f.kind === kind).map((f) => f.size ?? 0)),
    );
  const missing = data.conversations.filter(
    (c) => c.audioUri && !sizes?.has(c.id),
  ).length;
  const blocked = busy || lib.recording || lib.networkBusy;
  return (
    <>
      <Card>
        <Copy kind="heading">Audios en este dispositivo</Copy>
        {sizes ? (
          <>
            <Copy kind="title">{formatSize(total([...sizes.values()]))}</Copy>
            <Metric
              name={"Sin enviar · " + pending.length}
              value={formatSize(
                total(pending.map((c) => sizes.get(c.id) ?? 0)),
              )}
            />
            <Metric
              name={"Copias que puedes quitar · " + available.length}
              value={formatSize(amount)}
            />
            {!!missing && (
              <Copy kind="small">
                No se han podido medir {missing} archivos locales.
              </Copy>
            )}
          </>
        ) : (
          <Copy>Calculando…</Copy>
        )}
        <Copy kind="small">
          Solo se cuentan los audios guardados en Recuerdos. Las grabaciones
          pendientes y las entrevistas en curso se conservan.
        </Copy>
        {!!pending.length ? (
          <Button
            secondary
            label="Revisar pendientes"
            onPress={() => router.push(preference("sync"))}
          />
        ) : null}
      </Card>
      {!!apiUrl && (
        <Card>
          <Copy kind="heading">Archivo familiar en el servidor</Copy>
          {remote ? (
            <>
              <Copy kind="title">
                {formatSize(total(files.map((f) => f.size ?? 0)))}
              </Copy>
              <Metric name="Grabaciones" value={sum("audio")} />
              <Metric name="Respuestas de entrevistas" value={sum("answer")} />
              <Metric name="Fotos y documentos" value={sum("document")} />
              {files.some((f) => !f.size) && (
                <Copy kind="small">
                  El total es parcial. Hay archivos cuyo tamaño no se ha podido
                  confirmar.
                </Copy>
              )}
            </>
          ) : (
            <Copy>
              {failed ? "No se pudo consultar el servidor." : "Calculando…"}
            </Copy>
          )}
          <Button
            secondary
            icon="refresh-cw"
            label="Actualizar tamaños"
            disabled={blocked}
            onPress={() => {
              choose(undefined);
              reload((n) => n + 1);
            }}
          />
        </Card>
      )}
      {!!apiUrl && (
        <Card>
          <Copy kind="heading">Liberar espacio</Copy>
          <Copy>
            Solo se quitarán copias de audios procesados cuyo tamaño coincide
            con el original del servidor. Necesitarás conexión para volver a
            escucharlos.
          </Copy>
          {confirm ? (
            <>
              <Copy kind="label">
                ¿Quitar {confirm.length} copias de este dispositivo?
              </Copy>
              <Button
                disabled={blocked}
                loading={busy}
                label="Confirmar limpieza"
                onPress={() => {
                  setBusy(true);
                  void lib
                    .run(async () => {
                      const n = await lib.cleanCopies(confirm);
                      notify("Copias eliminadas del dispositivo · " + n);
                    })
                    .finally(() => {
                      setBusy(false);
                      choose(undefined);
                      reload((n) => n + 1);
                    });
                }}
              />
              <Button
                secondary
                disabled={busy}
                label="Cancelar"
                onPress={() => choose(undefined)}
              />
            </>
          ) : (
            <Button
              secondary
              disabled={blocked || !amount}
              label={
                amount
                  ? "Liberar " + formatSize(amount)
                  : "Sin copias que quitar"
              }
              onPress={() => {
                notify("");
                choose(available.map((c) => c.id));
              }}
            />
          )}
          {!!note && <Copy accessibilityLiveRegion="polite">{note}</Copy>}
        </Card>
      )}
    </>
  );
}

export function SyncPanel() {
  const lib = useLibrary();
  const { conversations, documents = [] } = lib.actualData;
  const pending = conversations.filter((c) => c.status === "local");
  const failed = conversations.filter((c) => c.status === "failed");
  const docs = documents.filter((d) => d.status === "failed");
  const processing = [...conversations, ...documents].filter((c) =>
    ["queued", "transcribing", "reading", "extracting"].includes(c.status),
  );
  const [busy, setBusy] = useState(false),
    [note, notify] = useState("");
  const blocked = busy || lib.networkBusy || lib.recording;
  if (!apiUrl) return <PendingRecordings items={pending} blocked={blocked} />;
  function perform(work: () => Promise<void>, success: string) {
    if (blocked) return;
    setBusy(true);
    notify("");
    void lib
      .run(async () => {
        await work();
        notify(success);
      })
      .finally(() => setBusy(false));
  }
  return (
    <>
      <Card>
        <Copy kind="heading">
          {lib.networkBusy
            ? "Enviando audio…"
            : lib.syncState === "failed"
              ? "Sin conexión confirmada"
              : lib.syncState === "pending"
                ? "Actualizando…"
                : pending.length
                  ? "Hay audios sin enviar"
                  : "Biblioteca sincronizada"}
        </Copy>
        <Copy kind="small">
          {lib.lastSync
            ? "Última actualización · " +
              new Date(lib.lastSync).toLocaleString("es", {
                dateStyle: "medium",
                timeStyle: "short",
              })
            : "Todavía no se ha completado una sincronización."}
        </Copy>
        <Metric name="Audios sin enviar" value={String(pending.length)} />
        <Metric name="En cola o en proceso" value={String(processing.length)} />
        <Metric
          name="Con errores"
          value={String(failed.length + docs.length)}
        />
        <Button
          icon="refresh-cw"
          label="Sincronizar ahora"
          loading={busy}
          disabled={blocked}
          onPress={() => perform(lib.refresh, "Biblioteca actualizada.")}
        />
        <Copy kind="small">
          Actualizar la biblioteca conserva tus audios locales sin enviarlos.
          Elige cuáles quieres procesar con IA.
        </Copy>
        {!!note && (
          <Copy
            accessibilityLiveRegion="polite"
            style={{ color: colors.primary }}
          >
            {note}
          </Copy>
        )}
      </Card>
      <PendingRecordings items={pending} blocked={blocked} />
      {!!(failed.length + docs.length) && (
        <Copy kind="heading">Revisar errores</Copy>
      )}
      {[...failed, ...docs].map((item) => (
        <Card key={item.id}>
          <Copy kind="label">{item.title}</Copy>
          <Copy kind="small">
            {item.error || "No se pudo completar el procesamiento."}
          </Copy>
          {!("segments" in item && item.canRetry === false) && (
            <Button
              secondary
              disabled={blocked}
              label="Reintentar procesamiento"
              onPress={() =>
                perform(async () => {
                  if ("segments" in item) await lib.retry(item);
                  else {
                    await request("/documents/" + item.id + "/retry", {
                      method: "POST",
                    });
                    await lib.refresh();
                  }
                }, "Reintento solicitado.")
              }
            />
          )}
        </Card>
      ))}
      {!!processing.length && (
        <Card>
          <Copy kind="heading">En proceso</Copy>
          {processing.map((p) => (
            <Copy key={p.id}>
              {p.title}
              {p.error?.startsWith("Límite de IA") ? " · " + p.error : ""}
            </Copy>
          ))}
        </Card>
      )}
    </>
  );
}

export function DataExport() {
  const lib = useLibrary();
  const [busy, setBusy] = useState(false),
    [message, notify] = useState("");
  const cancel = useRef(false);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const { encrypted } = useLocalSearchParams<{ encrypted?: string }>();
  const required = encrypted === "1";
  const encrypt = required || !!(password || repeat);
  const [creatingZip, setCreatingZip] = useState(false);
  useEffect(
    () => () => {
      cancel.current = true;
    },
    [],
  );
  const excluded = [
    ...lib.actualData.conversations,
    ...(lib.actualData.documents ?? []),
  ].filter((p) => p.media?.policy === "exclude").length;
  function start(full: boolean) {
    setBusy(true);
    cancel.current = false;
    setCreatingZip(full);
    notify("Preparando copia…");
    void lib
      .run(async () => {
        try {
          if (full) {
            await lib.exportComplete(
              notify,
              () => cancel.current,
              encrypt ? password : undefined,
            );
            setPassword("");
            setRepeat("");
          } else await lib.exportData();
          if (cancel.current) {
            notify("Copia cancelada.");
            return;
          }
          notify(
            (Platform.OS === "web"
              ? "Descarga solicitada. "
              : "Se ha cerrado el diálogo de compartir. ") +
              "Origins no puede confirmar el guardado. Si cancelaste, vuelve a intentarlo. Abre el archivo en su destino antes de borrar datos.",
          );
        } catch (e) {
          if (cancel.current) {
            notify("Copia cancelada.");
            return;
          }
          notify("No se pudo completar la copia.");
          throw e;
        }
      })
      .finally(() => setBusy(false));
  }
  const blocked = busy || lib.recording || lib.networkBusy;
  return (
    <>
      <Card>
        <Copy kind="heading">Copia completa en ZIP</Copy>
        <Copy>
          Las grabaciones sin enviar y los borradores solo están en este
          dispositivo. Antes de cambiar de teléfono o desinstalar Origins,
          termina las entrevistas y guarda una copia ZIP con contraseña. Los
          borradores no se incluyen en el ZIP.
        </Copy>
        <Copy>
          {apiUrl
            ? "Incluye los datos de tu biblioteca y tu cuenta, las grabaciones, las respuestas originales de entrevistas, las fotos y los documentos permitidos."
            : "Incluye los recuerdos y grabaciones guardados en este dispositivo."}
        </Copy>
        <Copy kind="small">
          La copia se prepara aquí sin IA y sin subir los audios pendientes. Si
          la compartes, el destino elegido recibe los datos. Borra las copias
          descargadas en cada destino. El inventario relaciona cada archivo con
          su recuerdo. El ZIP admite hasta 4 GB.
        </Copy>
        {!!excluded && (
          <Copy>
            Hay {excluded} elementos excluidos. Se omiten sus archivos y se
            limita el contenido a títulos y textos permitidos para evitar
            referencias cruzadas.
          </Copy>
        )}
        <Copy kind="label">
          {required
            ? "Contraseña para el ZIP cifrado"
            : "Contraseña opcional para el ZIP"}
        </Copy>
        <Copy kind="small">
          Usa una frase única de al menos 16 caracteres. Necesitarás una
          aplicación compatible con ZIP AES para extraer Origins.zip. Si olvidas
          la contraseña no podremos recuperarla.
        </Copy>
        <Field
          style={styles.input}
          secureTextEntry
          autoCorrect={false}
          autoCapitalize="none"
          editable={!busy}
          value={password}
          onChangeText={setPassword}
          accessibilityLabel="Contraseña para la copia"
          placeholder={
            required
              ? "Al menos 16 caracteres"
              : "Dejar vacío para exportar sin cifrar"
          }
        />
        {encrypt && (
          <Field
            style={styles.input}
            secureTextEntry
            autoCorrect={false}
            autoCapitalize="none"
            editable={!busy}
            value={repeat}
            onChangeText={setRepeat}
            accessibilityLabel="Repetir contraseña"
            placeholder="Repetir contraseña"
          />
        )}
        {encrypt && repeat !== password && (
          <Copy kind="small">Las contraseñas deben coincidir.</Copy>
        )}
        <Button
          icon="archive"
          disabled={
            blocked ||
            (encrypt && (password.trim().length < 16 || password !== repeat))
          }
          label={encrypt ? "Preparar ZIP cifrado" : "Preparar copia ZIP"}
          onPress={() => start(true)}
        />
        {busy && creatingZip && (
          <Button
            secondary
            label="Cancelar copia"
            onPress={() => {
              cancel.current = true;
              notify("Cancelando…");
            }}
          />
        )}
        {!!message && <Copy accessibilityLiveRegion="polite">{message}</Copy>}
      </Card>
      {!required && (
        <>
          <Card>
            <Copy kind="heading">Solo datos en JSON</Copy>
            <Copy>
              Una copia ligera de la biblioteca, sin archivos de audio, imágenes
              ni documentos originales.
            </Copy>
            <Button
              secondary
              icon="download"
              disabled={blocked}
              label="Exportar mis datos en JSON"
              onPress={() => start(false)}
            />
          </Card>
          <Copy kind="small">
            El JSON y el ZIP sin contraseña contienen información privada sin
            cifrar. Guárdalos en un lugar seguro. No incluyen contraseñas ni
            claves de acceso.
          </Copy>
        </>
      )}
      {!!apiUrl && (
        <Button
          secondary
          label="Revisar permisos del archivo"
          onPress={() => router.push(preference("media"))}
        />
      )}
    </>
  );
}

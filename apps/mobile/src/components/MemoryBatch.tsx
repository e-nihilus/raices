import { memoryDescription, memoryStatus } from "../lib/memory-status";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useIsFocused } from "expo-router";
import type { Conversation } from "@raices/shared";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";
import type { useMemoryFavorites } from "../state/useMemoryFavorites";
import type { Outcome, Outcomes } from "../lib/memory-batch";
import { Button, Copy, Field, Icon, Screen, styles } from "./ui";

type Entry = Pick<Conversation, "id" | "title" | "createdAt"> & {
  documentKind?: string;
};
type Step = "select" | "review" | "zip" | "done";

export function MemoryBatch({
  items,
  favorites,
  close,
}: {
  items: Entry[];
  favorites: ReturnType<typeof useMemoryFavorites>;
  close: () => void;
}) {
  const lib = useLibrary();
  const { palette } = useDevice();
  const [picked, setPicked] = useState(() => new Set<string>());
  const [step, setStep] = useState<Step>("select");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [results, setResults] = useState<Outcomes>(new Map());
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const job = useRef<{ cancelled: boolean } | null>(null);
  const focused = useIsFocused();
  useEffect(
    () => () => {
      if (job.current) job.current.cancelled = true;
    },
    [focused],
  );
  const selecting = step === "select";
  const displayed = selecting ? items : items.filter((i) => picked.has(i.id));
  const all = picked.size === items.length;
  const count =
    picked.size === 1 ? "1 seleccionado" : picked.size + " seleccionados";
  const hasDocuments = items.some(
    (item) => item.documentKind !== undefined && picked.has(item.id),
  );
  const blocked = lib.recording || lib.networkBusy;
  const failed = [...results.values()].filter((r) => !r.ok).length;
  function toggle(id: string) {
    setPicked((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
  function go(next: Step) {
    setStep(next);
    setPassword("");
    setRepeat("");
    setMessage("");
  }
  async function run(action: "add" | "remove" | "zip") {
    if (job.current || !picked.size || (action === "zip" && hasDocuments))
      return;
    const token = { cancelled: false };
    job.current = token;
    setBusy(true);
    setMessage(action === "zip" ? "Preparando copia…" : "Guardando favoritos…");
    const ids = [...picked];
    try {
      const outcomes =
        action === "zip"
          ? await lib.exportComplete(
              (text) => {
                if (!token.cancelled) setMessage(text);
              },
              () => token.cancelled,
              password,
              ids,
            )
          : await favorites.apply(ids, action === "add");
      if (!outcomes) throw Error();
      const any = [...outcomes.values()].some((r) => r.ok);
      setResults(outcomes);
      go("done");
      setMessage(
        action === "zip"
          ? any
            ? "ZIP preparado. Comprueba el archivo en su destino. Origins no puede confirmar que se haya guardado."
            : "No se generó ningún ZIP."
          : any
            ? "Favoritos guardados en este dispositivo."
            : "No se guardaron los cambios.",
      );
    } catch {
      if (action === "zip" && token.cancelled) {
        go("zip");
        setMessage("Copia cancelada. Se mantiene la selección.");
      } else {
        setResults(
          new Map(
            ids.map((id) => [
              id,
              {
                ok: false,
                message:
                  action === "zip"
                    ? "No se completó la copia."
                    : "No se pudo guardar el cambio.",
              },
            ]),
          ),
        );
        go("done");
        setMessage(
          action === "zip"
            ? "No se pudo completar el ZIP. Revisa la conexión, los permisos y el espacio disponible."
            : "No se guardaron los cambios.",
        );
      }
    } finally {
      job.current = null;
      setBusy(false);
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: palette.bg }}>
      <Screen
        key={step}
        hideSettings
        title={
          selecting
            ? "Seleccionar"
            : step === "done"
              ? "Resultado"
              : step === "zip"
                ? "Copia privada"
                : "Revisar"
        }
        list={{
          data: displayed,
          keyExtractor: (item) => item.id,
          renderItem: ({ item }) => (
            <BatchRow
              item={item}
              favorite={favorites.ids.has(item.id)}
              selected={selecting && picked.has(item.id)}
              outcome={step === "done" ? results.get(item.id) : undefined}
              onToggle={selecting ? () => toggle(item.id) : undefined}
            />
          ),
        }}
      >
        {selecting && (
          <>
            <Copy kind="small">
              Elige entre los resultados actuales. Cada recuerdo cuenta una vez.
            </Copy>
            <Button
              secondary
              icon={all ? "square" : "check-square"}
              label={
                all
                  ? "Quitar selección"
                  : "Seleccionar todos (" + items.length + ")"
              }
              onPress={() =>
                setPicked(all ? new Set() : new Set(items.map((i) => i.id)))
              }
            />
          </>
        )}
        {!selecting && (
          <Copy kind="heading" accessibilityLiveRegion="polite">
            {count}
          </Copy>
        )}
        {step === "review" && (
          <>
            <Copy kind="small">
              Los favoritos se guardan en este dispositivo. Los recuerdos
              originales no se modifican.
            </Copy>
            <Button
              icon="star"
              label="Añadir a favoritos"
              disabled={busy || !favorites.ready}
              onPress={() => void run("add")}
            />
            <Button
              secondary
              icon="minus-circle"
              label="Quitar de favoritos"
              disabled={busy || !favorites.ready}
              onPress={() => void run("remove")}
            />
            {!!favorites.error && <Copy>{favorites.error}</Copy>}
            {!lib.demo && hasDocuments && (
              <Copy kind="small">
                Para preparar una copia ZIP, selecciona solo audios. Puedes
                cambiar la selección sin perder los favoritos.
              </Copy>
            )}
            {!lib.demo && !hasDocuments && (
              <Button
                secondary
                icon="archive"
                label="Preparar copia"
                disabled={busy || blocked}
                onPress={() => go("zip")}
              />
            )}
            {!lib.demo && blocked && (
              <Copy>
                Espera a que termine la grabación o la subida para preparar una
                copia.
              </Copy>
            )}
          </>
        )}
        {step === "zip" && (
          <>
            <Copy>
              El ZIP incluye títulos, fechas, audios y transcripciones
              disponibles. Se omiten los recuerdos excluidos o inaccesibles. No
              incluye notas, documentos ni respuestas separadas.
            </Copy>
            <Copy kind="small">
              Usa al menos 16 caracteres. Guarda la contraseña en un lugar
              seguro. No podremos recuperarla.
            </Copy>
            <Field
              style={styles.input}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
              value={password}
              onChangeText={setPassword}
              accessibilityLabel="Contraseña para la copia"
              placeholder="Contraseña para la copia"
            />
            <Field
              style={styles.input}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
              value={repeat}
              onChangeText={setRepeat}
              accessibilityLabel="Repetir contraseña"
              placeholder="Repetir contraseña"
            />
            {!!repeat && repeat !== password && (
              <Copy>Las contraseñas no coinciden.</Copy>
            )}
            {busy ? (
              <Button
                secondary
                icon="x"
                label="Cancelar copia"
                onPress={() => {
                  if (job.current) job.current.cancelled = true;
                  setMessage("Cancelando…");
                }}
              />
            ) : (
              <Button
                icon="download"
                label="Preparar ZIP cifrado"
                disabled={
                  blocked || password.trim().length < 16 || password !== repeat
                }
                onPress={() => void run("zip")}
              />
            )}
          </>
        )}
        {!!message && <Copy accessibilityLiveRegion="polite">{message}</Copy>}
        {step === "done" && (
          <>
            <Copy kind="label">
              {picked.size - failed} de {picked.size} sin incidencias
            </Copy>
            {!!failed && (
              <Button
                secondary
                label="Revisar pendientes"
                onPress={() => {
                  setPicked(
                    new Set(
                      [...results].filter(([, r]) => !r.ok).map(([id]) => id),
                    ),
                  );
                  go("review");
                }}
              />
            )}
            <Button label="Volver a recuerdos" onPress={close} />
          </>
        )}
        {(step === "review" || step === "zip") && !busy && (
          <Button
            secondary
            label={
              step === "zip" ? "Volver a las acciones" : "Cambiar selección"
            }
            onPress={() => go(step === "zip" ? "review" : "select")}
          />
        )}
      </Screen>
      {step !== "done" && !busy && (
        <View
          style={[
            styles.row,
            { padding: 12, borderTopWidth: 1, borderColor: palette.line },
          ]}
        >
          <Button
            secondary
            label="Cancelar"
            style={{ flex: 1, paddingHorizontal: 6 }}
            onPress={close}
          />
          {selecting && (
            <Button
              label={"Revisar (" + picked.size + ")"}
              disabled={!picked.size}
              style={{ flex: 1, paddingHorizontal: 6 }}
              onPress={() => go("review")}
            />
          )}
        </View>
      )}
    </View>
  );
}

function BatchRow({
  item,
  favorite,
  selected,
  outcome,
  onToggle,
}: {
  item: Entry;
  favorite: boolean;
  selected: boolean;
  outcome?: Outcome;
  onToggle?: () => void;
}) {
  const { palette } = useDevice();
  const { index, uploadingIds } = useLibrary();
  const memory = index.conversations.get(item.id);
  const content = (
    <>
      <Icon
        name={
          outcome
            ? outcome.ok
              ? "check-circle"
              : "alert-circle"
            : onToggle
              ? selected
                ? "check-square"
                : "square"
              : item.documentKind
                ? "file-text"
                : "headphones"
        }
        color={outcome && !outcome.ok ? palette.error : palette.primary}
      />
      <View style={{ flex: 1, gap: 4 }}>
        <Copy kind="label">{item.title}</Copy>
        <Copy kind="small">
          {new Date(item.createdAt).toLocaleString("es-ES", {
            dateStyle: "medium",
            timeStyle: "short",
          })}
          {item.documentKind ? " · " + item.documentKind : ""}
          {favorite ? " · Favorito" : ""}
        </Copy>
        {outcome && (
          <Copy
            kind="small"
            style={{
              color: outcome.ok ? palette.success : palette.error,
            }}
          >
            {outcome.message}
          </Copy>
        )}
      </View>
    </>
  );
  const style = [
    styles.row,
    {
      padding: 14,
      borderRadius: 14,
      backgroundColor: selected ? palette.mint : palette.card,
      borderWidth: 1,
      borderColor: selected ? palette.primary : palette.line,
    },
  ];
  return onToggle ? (
    <Pressable
      style={style}
      accessibilityRole="checkbox"
      accessibilityLabel={
        memory
          ? memoryDescription(memory, memoryStatus(memory, uploadingIds)) +
            (favorite ? ". En favoritos" : "")
          : [item.title, item.documentKind].join(" · ")
      }
      accessibilityState={{ checked: selected }}
      onPress={onToggle}
    >
      {content}
    </Pressable>
  ) : (
    <View style={style}>{content}</View>
  );
}

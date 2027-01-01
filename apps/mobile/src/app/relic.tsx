import { selectionColors } from "../components/theme";
import { useDevice } from "../state/DevicePreferences";
import { documentFormats, documentKinds } from "@raices/shared";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import {
  Field as TextInput,
  Button,
  Card,
  Copy,
  Icon,
  Screen,
  colors,
  styles,
} from "../components/ui";
import * as DocumentPicker from "expo-document-picker";
import { router, useLocalSearchParams } from "expo-router";
import { ApiError, requireAccount, uploadDocument } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";
import { disposeCopy } from "../lib/scan-files";
import { PhotoStudio } from "../components/PhotoStudio";
import {
  mimeOf,
  draftError,
  suggestion,
  type Draft,
} from "../lib/document-import";
import { LocalDocumentPreview } from "../components/LocalDocumentPreview";
import { SavedUpdate } from "../components/SavedUpdate";

function fileTitle(name: string) {
  return name.replace(/\.[^.]+$/, "");
}

export default function Relic() {
  const { palette } = useDevice();
  const lib = useLibrary();
  const params = useLocalSearchParams<{ kind?: string; subject?: string }>();
  const initial: Draft = {
    kind:
      documentKinds.find((item) => item === params.kind) ??
      "Documento familiar",
    title: "",
    author: "",
    date: "",
    perspective: "",
    prevent: true,
  };
  const [drafts, setDrafts] = useState([initial]);
  const [index, setIndex] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [query, search] = useState("");
  const [uploading, setUploading] = useState<number>();
  const [savedId, setSavedId] = useState<string>();
  const active = useRef(true);
  const scanCopies = useRef(new Set<DocumentPicker.DocumentPickerAsset>());
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const owned = urls.current;
    const copies = scanCopies.current;
    active.current = true;
    return () => {
      active.current = false;
      for (const url of owned) URL.revokeObjectURL(url);
      owned.clear();
      for (const copy of copies) disposeCopy(copy);
      copies.clear();
    };
  }, []);
  const draft = drafts[index];
  const { kind, title, author, perspective, prevent, file, date } = draft;
  const saving = uploading !== undefined;
  const batch = drafts.length > 1;
  const video = kind === "Vídeo";
  const photo = kind === "Fotografía antigua";
  const fileError = file && draftError(draft);
  const suggested = file && suggestion(file);
  const update = (patch: Partial<Draft>, position = index) =>
    setDrafts((list) =>
      list.map((item, i) => (i === position ? { ...item, ...patch } : item)),
    );
  const edit = (patch: Partial<Draft>) => {
    if (saving) return;
    const reset = patch.file || patch.kind || patch.prevent !== undefined;
    update({
      error: reset || !draft.duplicate ? undefined : draft.error,
      duplicate: reset ? undefined : draft.duplicate,
      ...patch,
    });
  };
  const choose = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: "*/*",
      multiple: !file,
      base64: false,
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets.length) return;
    for (const asset of result.assets)
      if (asset.uri.startsWith("blob:")) {
        if (active.current) urls.current.add(asset.uri);
        else URL.revokeObjectURL(asset.uri);
      }
    if (!active.current) return;
    if (file && urls.current.delete(file.uri)) URL.revokeObjectURL(file.uri);
    const selected = result.assets.map((asset, i) => ({
      ...(i === 0 ? draft : initial),
      file: asset,
      title:
        i === 0 && title.trim() && title !== fileTitle(file?.name ?? "")
          ? title
          : fileTitle(asset.name).slice(0, 180),
    }));
    if (file) edit({ file: selected[0].file, title: selected[0].title });
    else setDrafts(selected);
  };
  const scanSource =
    file && mimeOf(file).startsWith("image/") ? file : undefined;
  const acceptScan = (
    result: DocumentPicker.DocumentPickerAsset,
    originals: DocumentPicker.DocumentPickerAsset[],
  ) => {
    for (const asset of [result, ...originals])
      if (asset.uri.startsWith("blob:")) urls.current.add(asset.uri);
      else if (asset !== scanSource) scanCopies.current.add(asset);
    const kindForScan =
      result.mimeType === "application/pdf"
        ? photo || video
          ? "Documento familiar"
          : kind
        : kind === "Documento familiar" || video
          ? "Fotografía antigua"
          : kind;
    const updated = {
      ...draft,
      kind: kindForScan,
      file: result,
      duplicate: undefined,
      error: undefined,
      title:
        title.trim() && title !== fileTitle(file?.name ?? "")
          ? title
          : fileTitle(result.name).slice(0, 180),
    };
    setDrafts([
      ...drafts.slice(0, index),
      updated,
      ...originals.map((original) => ({
        ...initial,
        kind: "Fotografía antigua" as const,
        file: original,
        title: fileTitle(original.name).slice(0, 180),
      })),
      ...drafts.slice(index + 1),
    ]);
    setScanning(false);
  };
  const open = async (id: string) => {
    if (
      !lib.index.documents.has(id) &&
      !(await lib.refreshAfterSave({ kind: "document", id }))
    ) {
      lib.setError(
        "No se pudo actualizar la biblioteca. Vuelve a abrir el documento.",
      );
      return;
    }
    if (active.current)
      router.push({
        pathname: "/document/[id]",
        params: { id, subject: params.subject },
      });
  };
  const pending = drafts.flatMap((item, i) =>
    item.saved || item.duplicate || item.error || draftError(item) ? [] : [i],
  );
  const save = async (positions: number[]) => {
    if (saving || savedId || !positions.length) return;
    if (!lib.user)
      return lib.setError("Inicia sesión para guardar documentos privados");
    lib.setError("");
    let changed = false;
    try {
      for (const i of positions) {
        const item = drafts[i];
        if (!active.current) break;
        if (!item.file || item.saved || draftError(item)) continue;
        requireAccount(lib.user, "Vuelve a seleccionar los documentos.");
        setUploading(i);
        try {
          const result = await uploadDocument(
            item.file,
            item.title.trim(),
            item.kind,
            item.author,
            item.perspective,
            item.prevent,
            item.date,
          );
          changed = true;
          update({ saved: result.id, error: undefined }, i);
          if (!batch) setSavedId(result.id);
        } catch (e) {
          const duplicate =
            e instanceof ApiError && e.status === 409
              ? e.existingId
              : undefined;
          update(
            {
              duplicate,
              error:
                e instanceof Error
                  ? e.message
                  : "No se pudo guardar el archivo.",
            },
            i,
          );
          if (e instanceof ApiError && [401, 403, 429].includes(e.status))
            break;
        }
      }
      if (batch && changed) await lib.refresh();
    } finally {
      setUploading(undefined);
    }
  };
  if (savedId)
    return (
      <Screen back title="Importar">
        <SavedUpdate
          save={{ kind: "document", id: savedId }}
          onReady={() =>
            router.replace({
              pathname: "/document/[id]",
              params: { id: savedId, subject: params.subject },
            })
          }
        />
      </Screen>
    );
  return (
    <Screen back title="Importar">
      {scanning && (
        <PhotoStudio
          source={scanSource}
          cancel={() => setScanning(false)}
          finish={acceptScan}
        />
      )}
      <Copy kind="title">Añadir al archivo familiar</Copy>
      <Copy style={{ color: colors.muted }}>
        Los documentos se analizan para proponer personas y parentescos con
        citas. Los vídeos se guardan sin transcripción.
      </Copy>
      {batch && (
        <Card>
          <Copy kind="heading">Archivos seleccionados</Copy>
          <View accessibilityLiveRegion="polite">
            <Copy>
              {drafts.filter((d) => d.saved).length} de {drafts.length}{" "}
              guardados
            </Copy>
          </View>
          {drafts.map((item, i) => (
            <Button
              key={i}
              secondary={i !== index}
              disabled={saving}
              label={
                item.file?.name +
                " · " +
                (item.saved
                  ? "Guardado"
                  : uploading === i
                    ? "Enviando…"
                    : item.duplicate
                      ? "Repetido"
                      : item.error
                        ? "Error"
                        : draftError(item)
                          ? "Revisar"
                          : "Listo")
              }
              onPress={() => {
                setIndex(i);
                search("");
                lib.setError("");
              }}
            />
          ))}
          <Button
            label={
              saving ? "Guardando…" : "Guardar listos (" + pending.length + ")"
            }
            disabled={saving || !pending.length}
            onPress={() => void lib.run(() => save(pending))}
          />
          <Copy kind="small">
            Revisa cada archivo antes de guardar. Los que necesitan cambios se
            quedan aquí.
          </Copy>
        </Card>
      )}
      {draft.saved ? (
        <Button
          label="Abrir documento guardado"
          disabled={saving}
          onPress={() => void lib.run(() => open(draft.saved!))}
        />
      ) : (
        <View style={{ gap: 16 }} pointerEvents={saving ? "none" : "auto"}>
          <View style={{ gap: 12 }}>
            <Copy kind="label">Tipo de archivo</Copy>
            <View style={[styles.row, { flexWrap: "wrap" }]}>
              {documentKinds.map((item) => {
                const { color, backgroundColor } = selectionColors(
                  palette,
                  kind === item,
                );
                return (
                  <Pressable
                    key={item}
                    accessibilityRole="button"
                    accessibilityState={{ selected: kind === item }}
                    aria-selected={kind === item}
                    disabled={saving}
                    onPress={() => edit({ kind: item })}
                    style={{
                      backgroundColor,
                      paddingVertical: 12,
                      minHeight: 48,
                      paddingHorizontal: 13,
                      borderRadius: 12,
                    }}
                  >
                    <Copy kind="small" style={{ color }}>
                      {item}
                    </Copy>
                  </Pressable>
                );
              })}
            </View>
            <Card
              style={{
                backgroundColor: palette.mint,
                alignItems: "center",
                paddingVertical: 20,
              }}
            >
              {file && !fileError ? (
                <LocalDocumentPreview key={file.uri} file={file} />
              ) : (
                <View
                  style={[
                    styles.logo,
                    { width: 64, height: 64, borderRadius: 32 },
                  ]}
                >
                  <Icon
                    name={
                      fileError
                        ? "alert-circle"
                        : video
                          ? "video"
                          : photo
                            ? "camera"
                            : "file-text"
                    }
                    size={30}
                  />
                </View>
              )}
              <Copy kind="heading" style={{ textAlign: "center" }}>
                {file?.name || "Tu documento"}
              </Copy>
              <Copy kind="small" style={{ textAlign: "center" }}>
                {documentFormats(kind)} · hasta 20 MB · original privado
              </Copy>
              {!video && !photo && (
                <Copy kind="small" style={{ textAlign: "center" }}>
                  TXT, Markdown y GEDCOM en UTF-8. Hasta 300 000 caracteres de
                  texto, también en DOCX.
                </Copy>
              )}
              {suggested && suggested !== kind && (
                <Button
                  secondary
                  label={"Usar categoría sugerida · " + suggested}
                  onPress={() => edit({ kind: suggested })}
                />
              )}
              {!file && (
                <Copy kind="small">Puedes seleccionar varios archivos.</Copy>
              )}
              {fileError && (
                <View
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                >
                  <Copy
                    kind="small"
                    style={{ color: palette.error, textAlign: "center" }}
                  >
                    {fileError}
                  </Copy>
                </View>
              )}
              <Button
                secondary
                label={file ? "Cambiar archivo" : "Elegir archivo"}
                icon="upload"
                disabled={saving}
                onPress={() => void lib.run(choose)}
              />
              {(!file || scanSource) && !video && (
                <Button
                  icon="camera"
                  label={
                    scanSource ? "Editar foto o escanear" : "Cámara y escáner"
                  }
                  disabled={saving}
                  onPress={() => setScanning(true)}
                />
              )}
            </Card>
          </View>
          <View style={{ gap: 7 }}>
            <Copy kind="label">Título</Copy>
            <TextInput
              editable={!saving}
              accessibilityLabel="Título"
              value={title}
              maxLength={180}
              onChangeText={(title) => edit({ title })}
              placeholder="Ej.: Partida de nacimiento de Juan García"
              style={styles.input}
            />
          </View>
          <Card>
            <Copy kind="label">Fecha aproximada (opcional)</Copy>
            <TextInput
              editable={!saving}
              style={styles.input}
              maxLength={80}
              value={date}
              accessibilityLabel="Fecha aproximada"
              onChangeText={(date) => edit({ date })}
              placeholder="Ej.: verano de 1950 o entre 1940 y 1945"
            />
            <Copy kind="label">Autor original (opcional)</Copy>
            <TextInput
              editable={!saving}
              style={styles.input}
              maxLength={180}
              value={author}
              onChangeText={(author) => edit({ author })}
              placeholder="Nombre del autor"
            />
            <Copy kind="label">
              ¿Desde qué persona está escrito este documento?
            </Copy>
            {perspective ? (
              <Button
                secondary
                label={
                  (lib.data.people.find((p) => p.id === perspective)?.name ??
                    "Referencia") + " · Cambiar"
                }
                onPress={() => edit({ perspective: "" })}
              />
            ) : (
              <>
                <TextInput
                  editable={!saving}
                  style={styles.input}
                  value={query}
                  onChangeText={search}
                  placeholder="Buscar en el árbol (opcional)"
                />
                {!!query &&
                  lib.data.people
                    .filter((p) =>
                      p.name.toLowerCase().includes(query.toLowerCase()),
                    )
                    .slice(0, 8)
                    .map((p) => (
                      <Button
                        secondary
                        key={p.id}
                        label={p.name}
                        onPress={() => edit({ perspective: p.id })}
                      />
                    ))}
              </>
            )}
          </Card>
          <Card style={{ backgroundColor: palette.soft, borderWidth: 0 }}>
            <Copy kind="label">Revisión de identidades</Copy>
            <Copy kind="small">
              Los nombres completos con apellidos podrán vincularse a una
              persona existente si coinciden de forma única. Los nombres
              ambiguos quedarán separados para que puedas revisarlos.
            </Copy>
          </Card>
          <Button
            secondary
            label={
              prevent
                ? "Evitar archivos repetidos · Sí"
                : "Evitar archivos repetidos · No"
            }
            onPress={() => edit({ prevent: !prevent })}
          />
          {!!draft.error && (
            <View accessibilityRole="alert">
              <Copy style={{ color: palette.error }}>{draft.error}</Copy>
            </View>
          )}
          {draft.duplicate ? (
            <Button
              label="Abrir documento existente"
              disabled={saving}
              onPress={() => void lib.run(() => open(draft.duplicate!))}
            />
          ) : (
            <Button
              label={
                uploading === index
                  ? "Guardando…"
                  : draft.error
                    ? "Reintentar este archivo"
                    : batch
                      ? "Guardar este archivo"
                      : video
                        ? "Guardar vídeo"
                        : "Guardar y analizar"
              }
              icon="bookmark"
              disabled={!file || !!fileError || saving}
              onPress={() => void lib.run(() => save([index]))}
            />
          )}
        </View>
      )}
      {!!lib.error && (
        <Copy kind="small" style={{ color: colors.error }}>
          {lib.error}
        </Copy>
      )}
    </Screen>
  );
}

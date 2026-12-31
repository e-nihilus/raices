import { useDevice } from "../state/DevicePreferences";
import {
  documentFileError,
  documentFormats,
  documentKinds,
  documentMime,
} from "@raices/shared";
import { useState } from "react";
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
import { uploadDocument } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";
import { SavedUpdate } from "../components/SavedUpdate";

function fileTitle(name: string) {
  return name.replace(/\.[^.]+$/, "");
}

export default function Relic() {
  const { palette } = useDevice();
  const lib = useLibrary();
  const params = useLocalSearchParams<{ kind?: string; subject?: string }>();
  const [kind, setKind] = useState(
    documentKinds.find((item) => item === params.kind) ?? "Documento familiar",
  );
  const [author, setAuthor] = useState(""),
    [perspective, select] = useState(""),
    [query, search] = useState("");
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(
    null,
  );
  const [title, setTitle] = useState("");
  const [prevent, setPrevent] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string>();
  const video = kind === "Vídeo";
  const photo = kind === "Fotografía antigua";
  const fileError = file
    ? documentFileError(
        kind,
        documentMime(file.name, file.file?.type || file.mimeType),
        file.file?.size ?? file.size,
      )
    : null;
  const choose = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: video
        ? "video/mp4"
        : photo
          ? ["image/jpeg", "image/png", "image/webp"]
          : "*/*",
      copyToCacheDirectory: true,
    });
    if (!result.canceled) {
      const selected = result.assets[0];
      setFile(selected);
      if (!title.trim() || (file && title === fileTitle(file.name)))
        setTitle(fileTitle(selected.name));
    }
  };
  const save = async () => {
    if (!file || fileError || saving || savedId) return;
    if (!lib.user) {
      lib.setError("Inicia sesión para guardar documentos privados");
      return;
    }
    setSaving(true);
    try {
      await lib.run(async () => {
        const result = await uploadDocument(
          file,
          title.trim(),
          kind,
          author,
          perspective,
          prevent,
        );
        setSavedId(result.id);
      });
    } finally {
      setSaving(false);
    }
  };
  if (savedId)
    return (
      <Screen back title="Documento familiar">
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
    <Screen back title="Documento familiar">
      <Copy kind="title">Añadir al archivo familiar</Copy>
      <Copy style={{ color: colors.muted }}>
        Los documentos se analizan para proponer personas y parentescos con
        citas. Los vídeos se guardan sin transcripción.
      </Copy>
      <View style={{ gap: 12 }}>
        <Copy kind="label">Tipo de archivo</Copy>
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          {documentKinds.map((item) => (
            <Pressable
              key={item}
              accessibilityRole="button"
              accessibilityState={{ selected: kind === item }}
              disabled={saving}
              onPress={() => setKind(item)}
              style={{
                backgroundColor: kind === item ? colors.primary : palette.soft,
                paddingVertical: 12,
                minHeight: 48,
                paddingHorizontal: 13,
                borderRadius: 12,
              }}
            >
              <Copy
                kind="small"
                style={{ color: kind === item ? "white" : colors.primary }}
              >
                {item}
              </Copy>
            </Pressable>
          ))}
        </View>
        <Card
          style={{
            backgroundColor: palette.mint,
            alignItems: "center",
            paddingVertical: 20,
          }}
        >
          <View
            style={[styles.logo, { width: 64, height: 64, borderRadius: 32 }]}
          >
            <Icon
              name={
                fileError
                  ? "alert-circle"
                  : file
                    ? "check"
                    : video
                      ? "video"
                      : photo
                        ? "camera"
                        : "file-text"
              }
              size={30}
            />
          </View>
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
          {fileError && (
            <View accessibilityRole="alert" accessibilityLiveRegion="polite">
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
        </Card>
      </View>
      <View style={{ gap: 7 }}>
        <Copy kind="label">Título</Copy>
        <TextInput
          accessibilityLabel="Título"
          value={title}
          onChangeText={setTitle}
          placeholder="Ej.: Partida de nacimiento de Juan García"
          style={styles.input}
        />
      </View>
      <Card>
        <Copy kind="label">Autor original (opcional)</Copy>
        <TextInput
          style={styles.input}
          maxLength={180}
          value={author}
          onChangeText={setAuthor}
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
            onPress={() => select("")}
          />
        ) : (
          <>
            <TextInput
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
                    onPress={() => select(p.id)}
                  />
                ))}
          </>
        )}
      </Card>
      <Card style={{ backgroundColor: palette.soft, borderWidth: 0 }}>
        <Copy kind="label">Revisión de identidades</Copy>
        <Copy kind="small">
          Los nombres completos con apellidos podrán vincularse a una persona
          existente si coinciden de forma única. Los nombres ambiguos quedarán
          separados para que puedas revisarlos.
        </Copy>
      </Card>
      <Button
        secondary
        label={
          prevent
            ? "Evitar archivos repetidos · Sí"
            : "Evitar archivos repetidos · No"
        }
        onPress={() => setPrevent(!prevent)}
      />
      <Button
        label={
          saving ? "Guardando…" : video ? "Guardar vídeo" : "Guardar y analizar"
        }
        icon="bookmark"
        disabled={!file || !!fileError || !title.trim() || saving}
        onPress={() => void save()}
      />
      {!!lib.error && (
        <Copy kind="small" style={{ color: colors.terra }}>
          {lib.error}
        </Copy>
      )}
    </Screen>
  );
}

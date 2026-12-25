import { useDevice } from "../state/DevicePreferences";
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

export default function Relic() {
  const { palette } = useDevice();
  const lib = useLibrary();
  const params = useLocalSearchParams<{ kind?: string; subject?: string }>();
  const [kind, setKind] = useState(params.kind ?? "Documento familiar");
  const [author, setAuthor] = useState(""),
    [perspective, select] = useState(""),
    [query, search] = useState("");
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(
    null,
  );
  const [title, setTitle] = useState("");
  const [prevent, setPrevent] = useState(true);
  const [saving, setSaving] = useState(false);
  const choose = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type:
        kind === "Vídeo"
          ? "video/mp4"
          : kind === "Fotografía antigua"
            ? "image/*"
            : "*/*",
      copyToCacheDirectory: true,
    });
    if (!result.canceled) {
      setFile(result.assets[0]);
      if (!title.trim())
        setTitle(result.assets[0].name.replace(/\.[^.]+$/, ""));
    }
  };
  const save = async () => {
    if (!file || saving) return;
    if (!lib.user) {
      lib.setError("Inicia sesión para guardar documentos privados");
      return;
    }
    if ((file.size || 0) > 20 * 1024 * 1024) {
      lib.setError("El documento debe ocupar menos de 20 MB");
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
        await lib.refresh();
        router.replace({
          pathname: "/document/[id]",
          params: { id: result.id, subject: params.subject },
        } as never);
      });
    } finally {
      setSaving(false);
    }
  };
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
          {[
            "Documento familiar",
            "Fotografía antigua",
            "Documento oficial",
            "Carta",
            "Objeto familiar",
            "Vídeo",
          ].map((item) => (
            <Pressable
              key={item}
              accessibilityRole="button"
              accessibilityState={{ selected: kind === item }}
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
            <Icon name={file ? "check" : "camera"} size={30} />
          </View>
          <Copy kind="heading" style={{ textAlign: "center" }}>
            {file?.name || "Tu documento"}
          </Copy>
          <Copy kind="small" style={{ textAlign: "center" }}>
            PDF, TXT, Markdown, GEDCOM en UTF-8, DOCX, JPG, PNG, WebP o MP4 ·
            hasta 20 MB · original privado
          </Copy>
          <Button
            secondary
            label={file ? "Cambiar archivo" : "Elegir archivo"}
            icon="upload"
            onPress={() => void choose()}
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
        label={saving ? "Guardando…" : "Guardar y analizar"}
        icon="bookmark"
        disabled={!file || !title.trim() || saving}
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

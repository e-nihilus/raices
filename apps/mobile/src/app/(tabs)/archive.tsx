import { ArchiveHistory } from "../../components/ArchiveHistory";
import { ArchiveActions } from "../../components/ArchiveActions";
import { remember } from "../../lib/archive-history";
import { useArchiveHistory } from "../../state/useArchiveHistory";
import {
  UniversalSearch,
  useUniversalSearch,
  renderSearchRow,
  type SearchRow,
} from "../../components/UniversalSearch";
import { selectionColors } from "../../components/theme";
import { ArchiveAnswer } from "../../components/ArchiveAnswer";
import { useDevice } from "../../state/DevicePreferences";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import {
  Field as TextInput,
  Button,
  Card,
  Copy,
  Icon,
  Screen,
  styles,
} from "../../components/ui";
import { router } from "expo-router";
import { useLibrary } from "../../state/LibraryProvider";

import { archiveResponses } from "../../lib/archive-responses";
import { documentKinds, type FamilyDocument } from "@raices/shared";

export default function Archive() {
  const { demo, user } = useLibrary();
  return <ArchiveContent key={demo ? "demo" : user} />;
}
function ArchiveContent() {
  const { palette } = useDevice();
  const { data, index: library, demo, user } = useLibrary();
  const archiveStore = useArchiveHistory(demo ? null : (user ?? "local"));
  const [mode, select] = useState<"Preguntar" | "Explorar" | "Aportar">(
    "Preguntar",
  );
  const [query, setQuery] = useState("");
  const results = useUniversalSearch(mode === "Explorar" ? query : "");
  const hasQuery = !!results.term;
  const rows = useMemo(
    () =>
      mode === "Explorar" && !hasQuery
        ? (data.documents ?? []).map((doc) => ({
            key: "document:" + doc.id,
            doc,
          }))
        : results.rows,
    [data.documents, hasQuery, mode, results.rows],
  );
  const [question, setQuestion] = useState("");
  const [draft, setDraft] = useState("");
  const [picked, setPicked] = useState<Record<number, string>>({});
  const answers = useMemo(
    () => archiveResponses(data, library, question, picked),
    [data, library, question, picked],
  );
  const example = library.people.get(
    data.referencePersonId || data.relationships?.[0]?.toId || "",
  );
  const kinds = ["Preguntar", "Explorar", "Aportar"] as const;

  const ask = (value: string, edit = false) => {
    if (!edit && value.trim() && !demo && archiveStore.history?.automatic)
      archiveStore.update((h) => remember(h, value));
    setPicked({});
    setDraft(value);
    setQuestion(edit ? "" : value.trim());
  };
  return (
    <Screen<ArchiveItem | SearchRow>
      list={{ data: rows, renderItem: renderArchiveItem }}
    >
      <Copy kind="title">Archivo IA</Copy>
      <View
        style={[
          styles.row,
          {
            gap: 4,
            flexWrap: "wrap",
            padding: 4,
            borderRadius: 18,
            backgroundColor: palette.soft,
          },
        ]}
      >
        {kinds.map((name) => {
          const { color, backgroundColor } = selectionColors(
            palette,
            mode === name,
          );
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === name }}
              aria-selected={mode === name}
              onPress={() => select(name)}
              style={{
                flexGrow: 1,
                minHeight: 48,
                paddingHorizontal: 8,
                borderRadius: 14,
                justifyContent: "center",
                alignItems: "center",
                backgroundColor,
              }}
            >
              <Copy kind="label" style={{ color }}>
                {name}
              </Copy>
            </Pressable>
          );
        })}
      </View>
      {mode === "Preguntar" && (
        <>
          {!question && (
            <Copy>
              Pregunta por una persona o una historia. Abre las citas para
              comprobar la respuesta.
            </Copy>
          )}
          <View
            style={[
              styles.row,
              {
                backgroundColor: palette.card,
                borderRadius: 18,
                padding: 6,
                borderWidth: 1,
                borderColor: palette.control,
              },
            ]}
          >
            <TextInput
              accessibilityLabel="Pregunta al Archivo IA"
              multiline
              submitBehavior="submit"
              numberOfLines={2}
              value={draft}
              onChangeText={(value) => {
                setDraft(value);
                setQuestion("");
              }}
              onSubmitEditing={() => ask(draft)}
              placeholder="Escribe tu pregunta…"
              style={[
                styles.input,
                {
                  flex: 1,
                  minWidth: 0,
                  minHeight: 64,
                  borderWidth: 0,
                  paddingVertical: 8,
                  paddingHorizontal: 6,
                },
              ]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Enviar pregunta"
              disabled={!draft.trim()}
              accessibilityState={{ disabled: !draft.trim() }}
              onPress={() => ask(draft)}
              style={{
                opacity: draft.trim() ? 1 : 0.5,
                width: 48,
                height: 48,
                borderRadius: 24,
                backgroundColor: palette.accent,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="arrow-up" color={palette.onAccent} />
            </Pressable>
          </View>
          {!demo && (
            <ArchiveHistory
              store={archiveStore}
              question={question}
              resume={ask}
            />
          )}
          {question ? (
            <>
              <View style={{ gap: 14 }}>
                {answers.map((answer, index) => (
                  <View
                    style={{ gap: 8 }}
                    key={JSON.stringify([question, index, picked[index]])}
                  >
                    <ArchiveAnswer
                      answer={answer}
                      position={index + 1}
                      total={answers.length}
                      selected={picked[index]}
                      choose={(id) =>
                        setPicked((prev) => ({ ...prev, [index]: id }))
                      }
                    />
                    {!demo && (
                      <ArchiveActions
                        answer={answer}
                        question={question}
                        picked={picked}
                        position={index}
                      />
                    )}
                  </View>
                ))}
                <Button
                  secondary
                  icon="rotate-ccw"
                  label="Otra pregunta"
                  onPress={() => ask("")}
                />
              </View>
            </>
          ) : (
            <View style={{ gap: 9 }}>
              <Copy kind="label">Preguntas sugeridas</Copy>
              {[
                ...(example && !demo
                  ? ["¿Qué familiares tiene " + example.name + " en el árbol?"]
                  : []),
                "¿Qué sabemos de nuestra familia?",
                "¿Qué historias siguen sin comprobar?",
                "¿Qué documentos tenemos?",
              ].map((suggestion) => (
                <Pressable
                  accessibilityRole="button"
                  key={suggestion}
                  onPress={() => ask(suggestion)}
                  style={{
                    backgroundColor: palette.mint,
                    minHeight: 48,
                    justifyContent: "center",
                    padding: 12,
                    borderRadius: 14,
                  }}
                >
                  <View style={styles.row}>
                    <Icon name="corner-down-right" size={18} />
                    <Copy kind="label" style={{ flex: 1 }}>
                      {suggestion}
                    </Copy>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}
      {mode === "Aportar" && (
        <>
          <Copy kind="heading">Añadir documento u objeto</Copy>
          {user && !demo ? (
            <>
              <Copy>
                Elige una categoría para abrir el formulario. Puedes cambiarla
                antes de guardar el archivo.
              </Copy>
              <Card>
                {documentKinds.map((kind) => (
                  <Button
                    secondary
                    key={kind}
                    label={kind}
                    icon={
                      kind === "Vídeo"
                        ? "video"
                        : kind === "Fotografía antigua"
                          ? "camera"
                          : "file-text"
                    }
                    onPress={() =>
                      router.push({ pathname: "/relic", params: { kind } })
                    }
                  />
                ))}
              </Card>
            </>
          ) : (
            <Copy>
              {demo
                ? "Sal del ejemplo para aportar documentos a tu familia."
                : "Inicia sesión para guardar documentos privados."}
            </Copy>
          )}
        </>
      )}
      {mode === "Explorar" && (
        <>
          <UniversalSearch results={results} query={query} change={setQuery} />
          {!hasQuery && (
            <>
              <Copy kind="heading">Documentos familiares</Copy>
              {!rows.length && (
                <Copy>Aún no hay documentos en el archivo.</Copy>
              )}
            </>
          )}
        </>
      )}
    </Screen>
  );
}

type ArchiveItem = { key: string; doc: FamilyDocument };

function renderArchiveItem({ item }: { item: ArchiveItem | SearchRow }) {
  if ("hit" in item) return renderSearchRow({ item });
  const { doc } = item;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        router.push({
          pathname: "/document/[id]",
          params: { id: doc.id },
        })
      }
    >
      <Card style={{ gap: 4 }}>
        <View
          style={[
            styles.row,
            { flexWrap: "wrap", justifyContent: "space-between" },
          ]}
        >
          <Copy kind="heading">{doc.title}</Copy>
          <Copy kind="small">
            {new Date(doc.createdAt).toLocaleDateString("es-ES")}
          </Copy>
        </View>
        <Copy kind="small">
          {doc.status === "ready"
            ? `${doc.personIds.length} ${doc.personIds.length === 1 ? "persona" : "personas"} · ${doc.relationships.length} ${doc.relationships.length === 1 ? "relación" : "relaciones"}`
            : doc.status === "failed"
              ? "Análisis fallido · toca para reintentar"
              : "Procesando documento…"}
        </Copy>
      </Card>
    </Pressable>
  );
}

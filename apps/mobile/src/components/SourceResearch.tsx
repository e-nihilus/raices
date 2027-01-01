import type { SourceSearch } from "@raices/shared";
import { useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";
import { request } from "../lib/api";
import { useDevice } from "../state/DevicePreferences";
import { ResearchResult } from "./ResearchResult";
import { Button, Card, Copy, styles, Field as TextInput } from "./ui";

export function SourceResearch({
  personId,
  name,
  suggestions,
}: {
  personId: string;
  name: string;
  suggestions: string[];
}) {
  const { palette } = useDevice();
  const [query, setQuery] = useState(name);
  const [searches, setSearches] = useState<SourceSearch[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    request<SourceSearch[]>(`/people/${personId}/sources`)
      .then((results) => {
        if (active) setSearches(results);
      })
      .catch(() => {
        if (active) setError("No se pudieron cargar las búsquedas anteriores.");
      });
    return () => {
      active = false;
    };
  }, [personId]);
  return (
    <Card>
      <Copy kind="small">
        Busca noticias y documentos relacionados con esta persona. Una
        coincidencia de nombre no confirma su identidad ni demuestra que el
        recuerdo sea cierto.
      </Copy>
      <Button
        secondary
        label={open ? "Cerrar búsqueda" : "Buscar fuentes"}
        icon="search"
        onPress={() => setOpen(!open)}
      />
      {open && (
        <>
          {!!suggestions.length && (
            <Copy kind="small">Puedes partir de un dato guardado:</Copy>
          )}
          {suggestions.slice(0, 5).map((suggestion, i) => (
            <Button
              key={`${i}-${suggestion}`}
              secondary
              label={suggestion}
              onPress={() => setQuery(suggestion)}
            />
          ))}
          <TextInput
            accessibilityLabel="Texto que se buscará en internet"
            style={styles.input}
            value={query}
            onChangeText={setQuery}
            multiline
            maxLength={500}
          />
          <Copy kind="small">
            Al buscar, este texto se enviará a OpenAI y podrá utilizarse en
            consultas a proveedores de búsqueda. Incluye solo los datos que
            quieras compartir.
          </Copy>
          <Button
            label={busy ? "Buscando fuentes…" : "Buscar en internet"}
            icon="search"
            loading={busy}
            disabled={query.trim().length < 5}
            onPress={() =>
              void (async () => {
                setBusy(true);
                setError("");
                try {
                  const result = await request<SourceSearch>(
                    `/people/${personId}/sources`,
                    { method: "POST", body: JSON.stringify({ query }) },
                  );
                  setSearches((previous) => [result, ...previous].slice(0, 20));
                  setOpen(false);
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "No se pudo buscar",
                  );
                } finally {
                  setBusy(false);
                }
              })()
            }
          />
        </>
      )}
      {!!error && <Copy kind="small">{error}</Copy>}
      {searches.map((search) => {
        const citations = [...search.citations].sort(
          (a, b) => a.start - b.start,
        );
        let cursor = 0;
        const fragments: React.ReactNode[] = [];
        for (const citation of citations) {
          if (
            !/^https?:\/\//i.test(citation.url) ||
            citation.start < cursor ||
            citation.end > search.text.length
          )
            continue;
          fragments.push(search.text.slice(cursor, citation.start));
          fragments.push(
            <Text
              key={`${citation.start}-${citation.url}`}
              accessibilityRole="link"
              onPress={() =>
                void Linking.openURL(citation.url).catch(() =>
                  setError("No se pudo abrir el enlace."),
                )
              }
              style={{
                color: palette.primary,
                textDecorationLine: "underline",
              }}
            >
              {search.text.slice(citation.start, citation.end)} [
              {citation.title}]
            </Text>,
          );
          cursor = citation.end;
        }
        fragments.push(search.text.slice(cursor));
        return (
          <View
            key={search.id}
            style={{
              gap: 8,
              borderTopWidth: 1,
              borderTopColor: palette.line,
              paddingTop: 12,
            }}
          >
            <Copy kind="label">{search.query}</Copy>
            <Copy kind="small">
              {new Date(search.createdAt).toLocaleDateString("es-ES")} · Resumen
              de búsqueda · Revisa cada enlace
            </Copy>
            <Copy>{fragments}</Copy>
            {Array.from(search.citations.keys(), (index) => (
              <ResearchResult
                key={index}
                index={index}
                search={search}
                personId={personId}
                refresh={async () =>
                  setSearches(
                    await request<SourceSearch[]>(
                      `/people/${personId}/sources`,
                    ),
                  )
                }
              />
            ))}
            {!citations.length && (
              <Copy kind="small">
                No se encontraron enlaces citados para comprobar este resultado.
              </Copy>
            )}
          </View>
        );
      })}
    </Card>
  );
}

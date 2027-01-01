import { useMemo, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { formatTime } from "@raices/shared";
import {
  findTestimonies,
  testimony,
  type TestimonyRef,
} from "../lib/questions";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Copy, Field, styles } from "./ui";

export function QuestionSource({ source }: { source: TestimonyRef }) {
  const { index } = useLibrary();
  const match = testimony(index.conversations, source);
  if (!match)
    return (
      <Copy kind="small">
        El fragmento ya no está disponible en esta biblioteca.
      </Copy>
    );
  const { memory, segment } = match;
  return (
    <>
      <Copy>«{segment.text}»</Copy>
      <Button
        secondary
        icon="book-open"
        label={
          "Abrir testimonio · " +
          memory.title +
          " · " +
          formatTime(segment.start)
        }
        onPress={() =>
          router.push({
            pathname: "/memory/[id]",
            params: { id: memory.id, segment: segment.id },
          })
        }
      />
    </>
  );
}

export function SourcePicker({
  value,
  change,
  only,
}: {
  only?: import("@raices/shared").Conversation;
  value?: TestimonyRef;
  change: (ref?: TestimonyRef) => void;
}) {
  const { data } = useLibrary();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(5);
  const matches = useMemo(
    () =>
      searching
        ? findTestimonies(only ? [only] : data.conversations, query, limit + 1)
        : [],
    [searching, data.conversations, query, limit, only],
  );
  return (
    <>
      {value && <QuestionSource source={value} />}
      <Button
        secondary
        icon="search"
        label={
          searching
            ? "Cerrar búsqueda"
            : value
              ? "Cambiar fragmento"
              : "Elegir fragmento"
        }
        onPress={() => setSearching(!searching)}
      />
      {value && !searching && (
        <Button secondary label="Quitar fragmento" onPress={() => change()} />
      )}
      {searching && (
        <>
          <Field
            style={styles.input}
            placeholder="Buscar por recuerdo o palabras"
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              setLimit(5);
            }}
          />
          {!matches.length && (
            <Copy kind="small">
              No hay fragmentos disponibles para esta búsqueda. Puedes volver
              cuando tengas un recuerdo transcrito.
            </Copy>
          )}
          {matches.slice(0, limit).map(({ memory, segment }) => (
            <View
              key={JSON.stringify([memory.id, segment.id])}
              style={{ gap: 6 }}
            >
              <Copy kind="small">
                {memory.title} · {formatTime(segment.start)}
              </Copy>
              <Copy>«{segment.text}»</Copy>
              <Button
                secondary
                label="Usar este fragmento"
                onPress={() => {
                  change({ memory: memory.id, segment: segment.id });
                  setSearching(false);
                }}
              />
            </View>
          ))}
          {matches.length > limit && (
            <Button
              secondary
              label="Más fragmentos"
              onPress={() => setLimit(limit + 5)}
            />
          )}
        </>
      )}
    </>
  );
}

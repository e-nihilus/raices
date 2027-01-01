import { useMemo, useState } from "react";
import { View } from "react-native";
import { normalizeName } from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { useQuestions } from "../state/useQuestions";
import {
  maxQuestions,
  moveQuestion,
  suggestions,
  validPrompt,
  type InterviewPlan,
  type InterviewItem,
} from "../lib/interview-plan";
import { GuestOptions } from "./MemoryOptions";
import { Button, Card, Copy, Field, Screen, styles } from "./ui";

export function InterviewPreparation({
  account,
  initial,
  selected,
  apply,
  cancel,
}: {
  account: string;
  initial?: InterviewPlan;
  selected: string[];
  apply: (plan: InterviewPlan) => void;
  cancel: () => void;
}) {
  const { data, index } = useLibrary();
  const { rows, error, retry } = useQuestions(account, false);
  const [id, select] = useState(
    initial?.personId ?? (selected.length === 1 ? selected[0] : ""),
  );
  const [items, setItems] = useState<InterviewItem[]>(initial?.items ?? []);
  const [limit, setLimit] = useState(6);
  const people = useMemo(
    () =>
      data.people.map((p) => ({
        ...p,
        name: index.personName(p.id) ?? p.name,
      })),
    [data, index],
  );
  const options = useMemo(
    () => suggestions(data, id, rows ?? []),
    [data, id, rows],
  );
  const selectedQuestions = new Set(items.map((i) => i.questionId));
  const selectedTexts = new Set(items.map((i) => normalizeName(i.text)));
  const available = options.filter(
    (o) =>
      !(o.questionId && selectedQuestions.has(o.questionId)) &&
      !selectedTexts.has(normalizeName(o.text)),
  );
  const valid =
    items.every((i) => validPrompt(i.text)) &&
    selectedTexts.size === items.length;
  return (
    <Screen back title="Preparar entrevista" hideSettings>
      <Copy>
        Elige a quién vas a entrevistar y añade solo las preguntas que quieras
        usar. Puedes empezar sin guion.
      </Copy>
      {people.length ? (
        <GuestOptions
          guests={people}
          required
          label="Persona entrevistada"
          value={id}
          change={(next) => {
            if (id === next) return;
            select(next);
            setLimit(6);
            setItems([]);
          }}
        />
      ) : (
        <Copy>Añade una persona en Familia para recibir sugerencias.</Copy>
      )}
      {!!items.length && (
        <Copy kind="small">
          Si cambias de persona se vaciará este guion. Editarlo no cambia las
          preguntas guardadas en tu bandeja.
        </Copy>
      )}
      {index.people.has(id) && (
        <>
          <Copy kind="heading">
            Guion · {items.length} de {maxQuestions}
          </Copy>
          {items.map((item, i) => (
            <Card key={i}>
              <Copy kind="label">
                {i + 1} · {item.topic}
              </Copy>
              <Field
                style={styles.input}
                multiline
                accessibilityLabel={"Pregunta " + (i + 1)}
                value={item.text}
                onChangeText={(text) =>
                  setItems(
                    items.map((entry, j) =>
                      i === j ? { ...entry, text } : entry,
                    ),
                  )
                }
              />
              {!validPrompt(item.text) && (
                <Copy kind="small">Escribe entre 8 y 240 caracteres.</Copy>
              )}
              <View style={[styles.row, { flexWrap: "wrap" }]}>
                {i > 0 && (
                  <Button
                    secondary
                    icon="arrow-up"
                    label="Subir"
                    onPress={() => setItems(moveQuestion(items, i, -1))}
                  />
                )}
                {i < items.length - 1 && (
                  <Button
                    secondary
                    icon="arrow-down"
                    label="Bajar"
                    onPress={() => setItems(moveQuestion(items, i, 1))}
                  />
                )}
                <Button
                  secondary
                  label="Quitar"
                  onPress={() => setItems(items.filter((_, j) => i !== j))}
                />
              </View>
            </Card>
          ))}
          {!valid && (
            <Copy>Revisa la longitud de las preguntas y evita repetirlas.</Copy>
          )}
          <Button
            label={items.length ? "Usar este guion" : "Continuar sin preguntas"}
            disabled={!valid}
            onPress={() =>
              apply({
                personId: id,
                items: items.map((i) => ({ ...i, text: i.text.trim() })),
              })
            }
          />
          {items.length < maxQuestions && (
            <>
              <Button
                secondary
                label="Escribir otra pregunta"
                onPress={() =>
                  setItems([...items, { topic: "Personal", text: "" }])
                }
              />
              <Copy kind="heading">Sugerencias</Copy>
              {!!error && (
                <>
                  <Copy>{error}</Copy>
                  <Button label="Reintentar carga" onPress={retry} />
                </>
              )}
              {available.slice(0, limit).map((o, i) => (
                <Card key={i}>
                  <Copy kind="small">{o.topic}</Copy>
                  <Copy>{o.text}</Copy>
                  <Button
                    secondary
                    icon="plus"
                    label="Añadir al guion"
                    onPress={() => setItems([...items, o])}
                  />
                </Card>
              ))}
              {available.length > limit && (
                <Button
                  secondary
                  label="Más sugerencias"
                  onPress={() => setLimit(limit + 6)}
                />
              )}
            </>
          )}
        </>
      )}
      <Button secondary label="Cancelar preparación" onPress={cancel} />
    </Screen>
  );
}

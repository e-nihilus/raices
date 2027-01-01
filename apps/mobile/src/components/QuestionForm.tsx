import { useState } from "react";
import { Button, Card, Copy, Field, Screen, styles } from "./ui";
import { SourcePicker } from "./QuestionSource";
import { testimony, type Question } from "../lib/questions";
import { useLibrary } from "../state/LibraryProvider";

export function QuestionNotice() {
  return (
    <Copy kind="small">
      Solo en este dispositivo y para tu cuenta. Responder no une fichas ni
      cambia el árbol.
    </Copy>
  );
}

export function QuestionForm({
  question: q,
  answer,
  busy,
  error,
  persist,
  close,
}: {
  question: Question;
  answer: boolean;
  busy: boolean;
  error: string;
  persist: (q: Question) => Promise<void>;
  close: () => void;
}) {
  const { index } = useLibrary();
  const [text, setText] = useState(answer ? (q.answer?.text ?? "") : q.text);
  const [context, setContext] = useState(q.context);
  const [source, setSource] = useState(answer ? q.answer?.source : q.source);
  const valid =
    text.trim() &&
    (!answer || source) &&
    (!source || testimony(index.conversations, source));
  return (
    <Screen back title={answer ? "Responder pregunta" : "Preparar pregunta"}>
      <QuestionNotice />
      <Card>
        <Copy kind="heading">
          {[q.personId, q.candidateId]
            .filter(Boolean)
            .map((id) => index.personName(id!) ?? "Ficha no disponible")
            .join(" · ")}
        </Copy>
        {answer ? (
          <>
            <Copy>{q.text}</Copy>
            {!!q.context && <Copy kind="small">{q.context}</Copy>}
          </>
        ) : null}
        <Copy kind="label">{answer ? "Respuesta" : "Pregunta"}</Copy>
        <Field
          style={styles.input}
          multiline
          maxLength={answer ? 3000 : 500}
          accessibilityLabel={answer ? "Respuesta" : "Pregunta"}
          value={text}
          onChangeText={setText}
        />
        {!answer && (
          <>
            <Copy kind="label">Contexto (opcional)</Copy>
            <Field
              style={styles.input}
              multiline
              maxLength={2000}
              accessibilityLabel="Contexto"
              value={context}
              onChangeText={setContext}
            />
          </>
        )}
        <Copy kind="label">
          {answer
            ? "Testimonio de la respuesta (obligatorio)"
            : "Fragmento de origen (opcional)"}
        </Copy>
        <SourcePicker value={source} change={setSource} />
        {!!error && <Copy kind="label">{error}</Copy>}
        <Button
          label={answer ? "Guardar respuesta" : "Guardar pregunta"}
          disabled={!valid || busy}
          onPress={() =>
            void persist(
              answer && source
                ? {
                    ...q,
                    status: "answered",
                    answer: { text: text.trim(), source },
                  }
                : { ...q, text: text.trim(), context: context.trim(), source },
            )
          }
        />
        <Button secondary label="Cancelar" disabled={busy} onPress={close} />
      </Card>
    </Screen>
  );
}

import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { View } from "react-native";
import type { Conversation } from "@raices/shared";
import {
  proposeAnswers,
  questionForReview,
  type InterviewPlan,
} from "../lib/interview-plan";
import { readPlan } from "../lib/interview-storage";
import type { TestimonyRef } from "../lib/questions";
import { useLibrary } from "../state/LibraryProvider";
import { useQuestions } from "../state/useQuestions";
import { Button, Card, Copy } from "./ui";
import { SourcePicker } from "./QuestionSource";

export function InterviewReview({ memory }: { memory: Conversation }) {
  const { user, demo } = useLibrary();
  const [plan, setPlan] = useState<InterviewPlan>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!user || demo) return;
    let active = true;
    void readPlan(user, memory.id)
      .then((value) => {
        if (active) setPlan(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [user, demo, memory.id]);
  if (failed) return <Copy>No se pudo leer el guion de la entrevista.</Copy>;
  if (!user || demo || !plan) return null;
  if (memory.status !== "ready")
    return (
      <Card>
        <Copy kind="heading">
          Guion guardado ·{" "}
          {plan.items.length === 1
            ? "1 pregunta"
            : plan.items.length + " preguntas"}
        </Copy>
        <Copy>
          Cuando esté lista la transcripción, abre este recuerdo para revisar
          las posibles respuestas.
        </Copy>
      </Card>
    );
  return <Review plan={plan} memory={memory} owner={user} />;
}

function Review({
  plan,
  memory,
  owner,
}: {
  plan: InterviewPlan;
  memory: Conversation;
  owner: string;
}) {
  const [active, setActive] = useState<number>();
  const [source, setSource] = useState<TestimonyRef>();
  const { rows, persist, busy, error, retry, clearError } = useQuestions(
    owner,
    active !== undefined,
  );
  const proposed = useMemo(() => proposeAnswers(memory, plan), [memory, plan]);
  const { index } = useLibrary();
  if (!rows)
    return error ? (
      <Button label="Reintentar lectura de preguntas" onPress={retry} />
    ) : null;
  const fragment =
    source?.memory === memory.id
      ? memory.segments.find((s) => s.id === source.segment)
      : undefined;
  return (
    <Card>
      <Copy kind="heading">Revisar el guion</Copy>
      <Copy kind="small">
        Las sugerencias se basan en{" "}
        {plan.durations ? "los tiempos de cada turno" : "palabras en común"}.
        Solo se guardará la respuesta que confirmes en Preguntas pendientes.
      </Copy>
      {plan.items.map((item, i) => {
        const q = questionForReview(plan, i, memory.id, rows);
        const match = proposed[i];
        const available =
          q &&
          index.people.has(q.personId) &&
          (!q.candidateId || index.people.has(q.candidateId));
        return (
          <View key={i} style={{ gap: 8 }}>
            <Copy kind="label">
              {i + 1}. {item.text}
            </Copy>
            {q && q.text !== item.text && (
              <Copy kind="small">Pregunta guardada · {q.text}</Copy>
            )}
            {!q || !available ? (
              <Copy kind="small">
                La pregunta o su ficha ha cambiado o ya no está disponible.
              </Copy>
            ) : q.status === "answered" ? (
              <Copy kind="small">Respuesta guardada</Copy>
            ) : q.status === "later" ? (
              <Copy kind="small">Aplazada</Copy>
            ) : active === i ? (
              <>
                <SourcePicker value={source} change={setSource} only={memory} />
                {!!error && <Copy>{error}</Copy>}
                <Button
                  disabled={!fragment?.text.trim() || busy}
                  label="Confirmar respuesta"
                  onPress={async () => {
                    if (!source || !fragment?.text.trim()) return;
                    if (
                      await persist({
                        ...q,
                        status: "answered",
                        answer: { source, text: fragment.text },
                      })
                    )
                      setActive(undefined);
                  }}
                />
                <Button
                  secondary
                  disabled={busy}
                  label="Dejar sin responder"
                  onPress={() => setActive(undefined)}
                />
              </>
            ) : (
              <Button
                secondary
                disabled={busy}
                label={
                  match
                    ? "Revisar posible respuesta"
                    : "Buscar respuesta en la entrevista"
                }
                onPress={() => {
                  clearError();
                  setActive(i);
                  setSource(
                    match
                      ? { memory: memory.id, segment: match.id }
                      : undefined,
                  );
                }}
              />
            )}
          </View>
        );
      })}
      <Button
        secondary
        label="Ver preguntas"
        onPress={() => router.push("/questions")}
      />
    </Card>
  );
}

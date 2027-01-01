import { router, useLocalSearchParams } from "expo-router";
import { randomUUID } from "expo-crypto";
import { useState } from "react";
import { Badge, Button, Card, Copy, Screen } from "../components/ui";
import { Choices, GuestOptions } from "../components/MemoryOptions";
import { QuestionForm, QuestionNotice } from "../components/QuestionForm";
import { QuestionSource } from "../components/QuestionSource";
import type { Question } from "../lib/questions";
import { useQuestions } from "../state/useQuestions";
import { useLibrary } from "../state/LibraryProvider";

const labels = {
  pending: "Pendientes",
  later: "Aplazadas",
  answered: "Respondidas",
};
type Draft = { question: Question; mode: "edit" | "answer" };

export default function Questions() {
  const { user, demo, loaded } = useLibrary();
  const { personId, candidateId } = useLocalSearchParams<{
    personId?: string;
    candidateId?: string;
  }>();
  if (!loaded || demo)
    return (
      <Screen back title="Preguntas pendientes">
        <Copy>
          {demo ? "Disponible en tu biblioteca personal." : "Cargando…"}
        </Copy>
      </Screen>
    );
  const owner = user ?? "local";
  return (
    <Notebook
      key={JSON.stringify([owner, personId, candidateId])}
      owner={owner}
      personId={personId}
      candidateId={candidateId}
    />
  );
}

function Notebook({
  owner,
  personId,
  candidateId,
}: {
  owner: string;
  personId?: string;
  candidateId?: string;
}) {
  const { index, data } = useLibrary();
  const [status, setStatus] = useState<Question["status"]>("pending");
  const [draft, setDraft] = useState<Draft | undefined>(() =>
    personId ? start(personId, candidateId) : undefined,
  );
  const [creating, setCreating] = useState(!!personId);
  const [deleting, setDeleting] = useState("");
  const {
    rows,
    busy,
    error,
    persist: save,
    clearError,
    retry,
  } = useQuestions(owner, !!draft);
  function start(id: string, otherId?: string): Draft {
    const person = index.people.get(id);
    const other = otherId ? index.people.get(otherId) : undefined;
    const match = person?.matches?.find((m) => m.id === otherId);
    return {
      mode: "edit",
      question: {
        id: randomUUID(),
        personId: id,
        candidateId: otherId,
        text:
          person && other
            ? "¿" + person.name + " y " + other.name + " eran la misma persona?"
            : "",
        context: match?.reason ?? "",
        status: "pending",
      },
    };
  }
  function close() {
    setCreating(false);
    setDraft(undefined);
    clearError();
    setDeleting("");
    if (personId) router.replace("/questions");
  }
  async function persist(q: Question, remove = false) {
    if (await save(q, remove)) {
      if (!remove) setStatus(q.status);
      close();
    }
  }
  const title = "Preguntas pendientes";
  const warning = error ? <Copy kind="label">{error}</Copy> : null;
  if (!rows)
    return (
      <Screen back title={title}>
        {error ? (
          <>
            {warning}
            <Button label="Reintentar carga" onPress={retry} />
          </>
        ) : (
          <Copy>Cargando preguntas…</Copy>
        )}
      </Screen>
    );
  if (creating && personId) {
    if (
      !index.people.has(personId) ||
      (candidateId && !index.people.has(candidateId))
    )
      return (
        <Screen back title={title}>
          <Copy>La ficha de origen ya no está disponible.</Copy>
          <Button label="Ver preguntas" onPress={close} />
        </Screen>
      );
  }
  if (draft)
    return (
      <QuestionForm
        question={draft.question}
        answer={draft.mode === "answer"}
        busy={busy}
        error={error}
        persist={persist}
        close={close}
      />
    );
  if (creating)
    return (
      <Screen back title="Nueva pregunta">
        {data.people.length ? (
          <GuestOptions
            guests={data.people.map((p) => ({
              ...p,
              name: index.personName(p.id) ?? p.name,
            }))}
            label="¿Sobre quién quieres preguntar?"
            required
            value=""
            change={(id) => {
              if (id) setDraft(start(id));
            }}
          />
        ) : (
          <Copy>
            Añade una persona a tu familia para preparar una pregunta.
          </Copy>
        )}
        <Button secondary label="Cancelar" onPress={close} />
      </Screen>
    );
  const visible = rows.filter((q) => q.status === status);
  return (
    <Screen
      back
      title={title}
      list={{
        data: visible,
        keyExtractor: (q) => q.id,
        renderItem: ({ item: q }) => {
          const available =
            index.people.has(q.personId) &&
            (!q.candidateId || index.people.has(q.candidateId));
          return (
            <Card>
              <Badge>
                {[q.personId, q.candidateId]
                  .filter(Boolean)
                  .map((id) => index.personName(id!) ?? "Ficha no disponible")
                  .join(" · ")}
              </Badge>
              <Copy kind="heading">{q.text}</Copy>
              {!!q.context && <Copy>{q.context}</Copy>}
              {available && (
                <Button
                  secondary
                  icon="user"
                  label={q.candidateId ? "Abrir coincidencia" : "Abrir ficha"}
                  onPress={() =>
                    q.candidateId
                      ? router.push({
                          pathname: "/candidate",
                          params: {
                            personId: q.personId,
                            candidateId: q.candidateId,
                          },
                        })
                      : router.push({
                          pathname: "/person/[id]",
                          params: { id: q.personId },
                        })
                  }
                />
              )}
              {q.source && (
                <>
                  <Copy kind="label">Origen</Copy>
                  <QuestionSource source={q.source} />
                </>
              )}
              {q.answer && (
                <>
                  <Copy kind="label">
                    {q.status === "answered"
                      ? "Respuesta"
                      : "Respuesta anterior"}
                  </Copy>
                  <Copy>{q.answer.text}</Copy>
                  <QuestionSource source={q.answer.source} />
                </>
              )}
              {q.status === "pending" && (
                <Button
                  disabled={busy}
                  label="Responder"
                  onPress={() => setDraft({ mode: "answer", question: q })}
                />
              )}
              <Button
                secondary
                disabled={busy}
                label={q.status === "pending" ? "Aplazar" : "Reabrir"}
                onPress={() =>
                  void persist({
                    ...q,
                    status: q.status === "pending" ? "later" : "pending",
                  })
                }
              />
              <Button
                secondary
                disabled={busy}
                label="Editar pregunta"
                onPress={() => setDraft({ mode: "edit", question: q })}
              />
              {deleting === q.id ? (
                <>
                  <Copy>
                    Se eliminarán la pregunta y su respuesta de este
                    dispositivo. El recuerdo se conserva.
                  </Copy>
                  <Button
                    destructive
                    disabled={busy}
                    label="Confirmar eliminación"
                    onPress={() => void persist(q, true)}
                  />
                  <Button
                    secondary
                    disabled={busy}
                    label="Cancelar"
                    onPress={() => setDeleting("")}
                  />
                </>
              ) : (
                <Button
                  secondary
                  disabled={busy}
                  label="Eliminar pregunta"
                  onPress={() => setDeleting(q.id)}
                />
              )}
            </Card>
          );
        },
      }}
    >
      <QuestionNotice />
      <Button
        icon="plus"
        label="Nueva pregunta"
        onPress={() => setCreating(true)}
      />
      <Choices<Question["status"]>
        label="Estado"
        choices={(Object.keys(labels) as Question["status"][]).map((k) => [
          k,
          labels[k] + " · " + rows.filter((q) => q.status === k).length,
        ])}
        value={status}
        change={(s) => {
          setStatus(s);
          setDeleting("");
        }}
      />
      {warning}
      {!visible.length && (
        <Copy>No hay preguntas {labels[status].toLowerCase()}.</Copy>
      )}
    </Screen>
  );
}

import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { randomUUID } from "expo-crypto";
import { router, useIsFocused } from "expo-router";
import { answerCopy, unanswered } from "../lib/archive-history";
import {
  archiveResponses,
  type ArchiveResponse,
} from "../lib/archive-responses";
import { archiveParts } from "../lib/archive-answer";
import { libraryIndex } from "../lib/library-index";
import { requireAccount } from "../lib/api";
import { shareCopy } from "../lib/audio-files";
import { useLibrary } from "../state/LibraryProvider";
import { useQuestions } from "../state/useQuestions";
import { useDeviceLocked } from "./DeviceLock";
import { GuestOptions } from "./MemoryOptions";
import { Button, Card, Copy, Field, styles } from "./ui";

function PendingQuestion({
  question,
  close,
}: {
  question: string;
  close: () => void;
}) {
  const { user, data, index } = useLibrary();
  const { rows, persist, busy, error, retry } = useQuestions(
    user ?? "local",
    true,
  );
  const [personId, select] = useState("");
  const [text, change] = useState(question);
  const valid =
    index.people.has(personId) && !!text.trim() && text.length <= 500;
  return (
    <Card>
      <Copy kind="heading">Preparar pregunta pendiente</Copy>
      <Field
        style={styles.input}
        multiline
        accessibilityLabel="Texto de la pregunta pendiente"
        value={text}
        onChangeText={change}
      />
      {text.length > 500 && <Copy>Acorta la pregunta a 500 caracteres.</Copy>}
      <GuestOptions
        required
        guests={data.people.map((p) => ({
          ...p,
          name: index.personName(p.id) ?? p.name,
        }))}
        label="Persona a la que preguntar"
        value={personId}
        change={select}
      />
      {!data.people.length && (
        <Copy>
          Añade una persona en Familia para poder guardar la pregunta.
        </Copy>
      )}
      {!!error && <Copy>{error}</Copy>}
      {!rows && !!error && (
        <Button secondary label="Reintentar carga" onPress={retry} />
      )}
      <Button
        disabled={!rows || busy || !valid}
        label="Guardar como pendiente"
        onPress={async () => {
          if (
            await persist({
              id: randomUUID(),
              text: text.trim(),
              personId,
              context: "",
              status: "pending",
            })
          ) {
            close();
            router.push("/questions");
          }
        }}
      />
      <Button secondary disabled={busy} label="Cancelar" onPress={close} />
    </Card>
  );
}

export function ArchiveActions({
  answer,
  question,
  picked,
  position,
}: {
  answer: ArchiveResponse;
  question: string;
  picked: Record<number, string>;
  position: number;
}) {
  const { data, user, refreshForReview } = useLibrary();
  const focused = useIsFocused();
  const locked = useDeviceLocked();
  const [preview, setPreview] = useState("");
  const [pending, setPending] = useState(false);
  const [error, warn] = useState("");
  const [busy, setBusy] = useState(false);
  const operation = useRef(0);
  useEffect(
    () => () => {
      operation.current++;
    },
    [focused, locked],
  );
  const { parts } = archiveParts(question);
  const copy = user ? answerCopy(data, answer) : undefined;
  async function confirm() {
    if (!user || locked || !focused || !preview || copy !== preview || busy)
      return;
    const token = ++operation.current;
    setBusy(true);
    warn("");
    try {
      const latest = await refreshForReview();
      if (!latest || operation.current !== token) throw Error();
      requireAccount(user);
      const current = archiveResponses(
        latest,
        libraryIndex(latest),
        question,
        picked,
      )[position];
      if (!current || answerCopy(latest, current) !== preview) {
        warn(
          "La respuesta o los permisos han cambiado. Revisa las fuentes de nuevo.",
        );
        setPreview("");
        return;
      }
      await shareCopy(preview, "answer");
      setPreview("");
    } catch {
      warn(
        "No se pudo verificar o compartir la respuesta. Revisa la conexión y los permisos.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {unanswered(answer) &&
        (pending ? (
          <PendingQuestion
            question={parts.length > 1 ? parts[position].trim() : question}
            close={() => setPending(false)}
          />
        ) : (
          <Button
            secondary
            label="Crear pregunta pendiente"
            onPress={() => setPending(true)}
          />
        ))}
      {!!error && <Copy>{error}</Copy>}
      {copy &&
        (!preview ? (
          <Button
            secondary
            icon="share"
            label="Vista previa para compartir"
            onPress={() => {
              warn("");
              setPreview(copy);
            }}
          />
        ) : (
          <Card>
            <Copy kind="heading">Compartir respuesta y referencias</Copy>
            <Copy kind="small">
              Revisa los nombres y los datos personales. Solo se compartirá este
              texto.
            </Copy>
            {preview === copy ? (
              <>
                <Copy>{preview}</Copy>
                <Button
                  disabled={busy}
                  label={
                    Platform.OS === "web"
                      ? "Descargar respuesta"
                      : "Compartir respuesta"
                  }
                  onPress={() => void confirm()}
                />
              </>
            ) : (
              <Copy>
                La respuesta ha cambiado. Cierra la vista previa y revísala de
                nuevo.
              </Copy>
            )}
            <Button
              secondary
              label="Cancelar"
              onPress={() => {
                operation.current++;
                setPreview("");
              }}
            />
          </Card>
        ))}
      {!!user && answer.supported && !copy && (
        <Copy kind="small">
          Para compartir la respuesta, todas las fuentes deben permitir su
          inclusión.
        </Copy>
      )}
    </>
  );
}

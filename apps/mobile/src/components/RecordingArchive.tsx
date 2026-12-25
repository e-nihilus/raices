import { assistantName, followSeconds } from "../lib/voice-dialogue";
import { useMemo, useState } from "react";
import { Keyboard, View } from "react-native";
import { formatTime } from "@raices/shared";
import { recordingAnswers } from "../lib/recording-archive";
import { useLibrary } from "../state/LibraryProvider";
import { Button, Card, Copy, Field, styles } from "./ui";

export function RecordingArchive({
  close,
  children,
}: {
  close: () => void;
  children: React.ReactNode;
}) {
  const { data, syncState, voice } = useLibrary();
  const q = voice.query;
  const busy = q.turn !== "idle";
  const [draft, setDraft] = useState("");
  const [question, setQuestion] = useState("");
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [expanded, setExpanded] = useState<number | null>(null);
  const [limit, setLimit] = useState(3);
  const results = useMemo(() => {
    try {
      if (q.reply && q.reply.origin !== "archive") return [];
      return recordingAnswers(data, q.question || question, picked);
    } catch {
      return null;
    }
  }, [data, question, picked, q.question, q.reply]);
  function ask() {
    if (!(q.question || draft).trim() || busy) return;
    if (q.question) {
      setDraft(q.question);
      setQuestion(q.question);
      q.cancel();
      return;
    }
    Keyboard.dismiss();
    setPicked({});
    setExpanded(null);
    setLimit(3);
    setQuestion(draft.trim());
  }
  return (
    <>
      <Card>
        <Copy kind="heading">Memoria familiar</Copy>
        <Copy kind="small">
          Consulta el archivo guardado en este dispositivo. Las preguntas
          escritas se resuelven aquí.
        </Copy>
        {syncState !== "ready" && (
          <Copy kind="small">La copia local puede estar incompleta.</Copy>
        )}
        {voice.active && (
          <>
            {!busy ? (
              <Button
                icon="mic"
                label="Preguntar por voz"
                onPress={() => {
                  Keyboard.dismiss();
                  setDraft("");
                  setQuestion("");
                  setPicked({});
                  setExpanded(null);
                  setLimit(3);
                  q.ask();
                }}
              />
            ) : (
              <>
                <Copy accessibilityLiveRegion="polite">
                  {q.turn === "waiting"
                    ? "Puedes seguir preguntando durante " +
                      followSeconds +
                      " segundos. Di «Gracias, " +
                      assistantName +
                      "» para cerrar."
                    : q.turn === "listening"
                      ? "Escuchando pregunta…"
                      : q.turn === "processing"
                        ? "Consultando el archivo…"
                        : "Respondiendo en voz alta…"}
                </Copy>
                {q.turn === "listening" && (
                  <Button
                    icon="send"
                    label="Enviar pregunta"
                    onPress={q.submit}
                  />
                )}
                <Button
                  secondary
                  label={
                    q.turn === "waiting"
                      ? "Cerrar conversación"
                      : q.turn === "speaking"
                        ? "Detener voz"
                        : "Cancelar consulta"
                  }
                  onPress={q.cancel}
                />
              </>
            )}
            {!!q.notice && <Copy>{q.notice}</Copy>}
            {!busy && (
              <Copy kind="small">
                Al pulsar, ElevenLabs transcribe tu pregunta y lee la respuesta
                para todos los presentes. Usa auriculares para reducir el eco.
              </Copy>
            )}
          </>
        )}
        <Field
          accessibilityLabel="Pregunta al archivo"
          placeholder="¿Cuándo nació Carmen?"
          style={styles.input}
          editable={!busy}
          autoFocus={!voice.active}
          maxLength={300}
          returnKeyType="search"
          value={q.question || draft}
          onChangeText={(value) => {
            if (q.question) q.cancel();
            setDraft(value);
            setQuestion("");
          }}
          onSubmitEditing={ask}
        />
        <View style={styles.row}>
          <Button
            label="Consultar"
            icon="search"
            disabled={busy || !(q.question || draft).trim()}
            onPress={ask}
            style={{ flex: 1 }}
          />
          <Button
            label="Cerrar"
            secondary
            onPress={close}
            style={{ flex: 1 }}
          />
        </View>
      </Card>
      {q.reply && q.reply.origin !== "archive" && <Copy>{q.reply.spoken}</Copy>}
      {!results && (
        <Copy>
          No se pudo consultar el archivo. La grabación sigue en curso.
        </Copy>
      )}
      {results?.map(({ text }, index) => (
        <View key={index} style={{ gap: 6 }}>
          <Copy kind="label">
            {results.length > 1
              ? "Respuesta " + (index + 1)
              : "Respuesta del archivo"}
          </Copy>
          <Copy accessibilityLiveRegion="polite">{text}</Copy>
        </View>
      ))}
      {children}
      {results?.map(({ choices, sources, versions }, index) =>
        !choices?.length && !sources.length && !picked[index] ? null : (
          <Card key={index}>
            {results.length > 1 && (
              <Copy kind="label">Detalles de la respuesta {index + 1}</Copy>
            )}
            {choices?.map((person) => (
              <Button
                key={person.id}
                secondary
                label={[person.name, ...person.aliases].join(" · ")}
                onPress={() =>
                  setPicked((previous) => ({ ...previous, [index]: person.id }))
                }
              />
            ))}
            {!!picked[index] && (
              <Button
                secondary
                label="Elegir otra persona"
                onPress={() =>
                  setPicked((previous) => ({ ...previous, [index]: "" }))
                }
              />
            )}
            {!!sources.length && (
              <Button
                secondary
                icon="book-open"
                label={
                  expanded === index
                    ? "Ocultar fuentes"
                    : "Ver fuentes (" + sources.length + ")"
                }
                onPress={() => {
                  setLimit(3);
                  setExpanded(expanded === index ? null : index);
                }}
              />
            )}
            {expanded === index &&
              sources.slice(0, limit).map((source, i) => (
                <View key={i} style={{ gap: 6 }}>
                  <Copy kind="label">
                    {[
                      source.title,
                      source.speaker,
                      source.start != null && formatTime(source.start),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Copy>
                  {versions
                    ?.filter((v) => v.sources.includes(source))
                    .map((v) => (
                      <Copy key={v.text}>{v.text}</Copy>
                    ))}
                  <Copy>«{source.quote}»</Copy>
                  {source.document && source.citation && (
                    <Copy kind="small">
                      {source.confirmed
                        ? "Documento confirmado"
                        : "Documento pendiente"}
                    </Copy>
                  )}
                  {source.baseline && (
                    <Copy kind="small">Versión conservada al migrar</Copy>
                  )}
                  {source.revised && (
                    <Copy kind="small">
                      {source.correctedQuote
                        ? "Corrección posterior · «" +
                          source.correctedQuote +
                          "»"
                        : "Existe una corrección posterior"}
                    </Copy>
                  )}
                  {source.qualified && (
                    <Copy kind="small">Requiere revisión</Copy>
                  )}
                  {source.disputed && (
                    <Copy kind="small">En contradicción</Copy>
                  )}
                </View>
              ))}
            {expanded === index && sources.length > limit && (
              <Button
                secondary
                label="Ver más fuentes"
                onPress={() => setLimit(limit + 3)}
              />
            )}
          </Card>
        ),
      )}
    </>
  );
}

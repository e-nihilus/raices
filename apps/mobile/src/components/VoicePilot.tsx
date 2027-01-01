import { useEffect, useState } from "react";
import { View } from "react-native";
import {
  assignments,
  manualScore,
  speakers,
  voicePilot,
  type ManualAnswer,
  type Signal,
} from "../lib/voice-pilot";
import { Badge, Button, Card, Copy, colors } from "./ui";
import { SpeakerReview } from "./SpeakerReview";

export function VoicePilot() {
  const [engine] = useState(voicePilot);
  const [view, setView] = useState(engine.snapshot);
  const [answers, setAnswers] = useState<ManualAnswer[]>([]);
  const [start, setStart] = useState<number>();
  const [assisted, help] = useState(false);
  const [enabled, enable] = useState(false);
  const task = assignments[answers.length];
  const score = task ? null : manualScore(answers);
  useEffect(() => () => engine.clear(), [engine]);
  function answer(choice: string | null) {
    if (start == null || !task) return;
    const next = [
      ...answers,
      { choice, help: assisted, ms: Math.max(0, Date.now() - start) },
    ];
    if (next.length === assignments.length) engine.assess(next);
    setAnswers(next);
    help(false);
    setStart(Date.now());
  }
  function toggle(id: Signal) {
    if (view.enrolled.includes(id)) engine.revoke(id);
    else engine.enroll(id, true);
    setView(engine.snapshot());
  }
  function clear() {
    engine.clear();
    setView(engine.snapshot());
    enable(false);
    setAnswers([]);
    setStart(undefined);
    help(false);
  }
  return (
    <>
      <Copy kind="heading">Identificación entre sesiones</Copy>
      <Card>
        <Badge>Evaluación manual</Badge>
        <Copy>
          Prueba el selector habitual con tres ejemplos ficticios. Elige una
          ficha solo si el texto identifica a la persona. Las respuestas duran
          hasta salir de la prueba.
        </Copy>
        {start === undefined ? (
          <Button
            label="Empezar selección manual"
            onPress={() => setStart(Date.now())}
          />
        ) : task ? (
          <>
            <Copy kind="label">
              Caso {answers.length + 1} de {assignments.length}
            </Copy>
            <Copy>{task.clue}</Copy>
            <SpeakerReview
              key={answers.length}
              people={speakers}
              preferred={task.preferred}
              label={"Voz " + (answers.length + 1)}
              assign={(id) => answer(id ?? null)}
            />
            <Button
              secondary
              label="Dejar sin identificar"
              onPress={() => answer(null)}
            />
            <Button
              secondary
              label={assisted ? "✓ He necesitado ayuda" : "He necesitado ayuda"}
              onPress={() => help(!assisted)}
            />
          </>
        ) : (
          score && (
            <>
              <Copy kind="heading">Resultado manual</Copy>
              <Copy>
                {answers.length - score.wrong} de {answers.length} decisiones
                correctas · {score.seconds} s · {score.help} con ayuda
              </Copy>
              <Copy>
                {score.barrier
                  ? "Hubo dificultades. Conviene revisar primero el selector manual."
                  : "Esta prueba no muestra una barrera en la selección manual."}
              </Copy>
              <Copy kind="small">
                Una sola prueba no justifica activar el reconocimiento de
                personas. El archivo familiar mantiene la identificación manual.
              </Copy>
              {!enabled && (
                <Button
                  secondary
                  label="Ensayar solo con señales sintéticas"
                  onPress={() => enable(true)}
                />
              )}
            </>
          )
        )}
      </Card>
      {enabled && (
        <Card>
          <Badge warm>Simulación sin voces reales</Badge>
          <Copy kind="heading">Primera sesión · Permisos</Copy>
          <Copy>
            Elige señales de prueba generadas en memoria. No se usa el
            micrófono. Al retirar un permiso se elimina su muestra, su
            representación numérica y toda la comparación. Salir borra el
            ensayo.
          </Copy>
          {(["A", "B"] as const).map((id) => (
            <Button
              secondary
              key={id}
              label={
                (view.enrolled.includes(id)
                  ? "Revocar permiso de "
                  : "Autorizar señal ") + id
              }
              onPress={() => toggle(id)}
            />
          ))}
          <Copy kind="small">
            Muestras · {view.samples} · Representaciones · {view.vectors}
          </Copy>
          {!!view.samples && !view.matches.length && (
            <Button
              label="Comparar segunda sesión"
              onPress={() => {
                engine.compare();
                setView(engine.snapshot());
              }}
            />
          )}
        </Card>
      )}
      {!!view.matches.length && (
        <>
          <Copy kind="heading">Segunda sesión · Revisión</Copy>
          <Copy>
            Usa la referencia del ensayo para confirmar o rechazar cada
            sugerencia. Hay señales parecidas que pueden inducir a error.
          </Copy>
          {view.matches.map((m, i) => (
            <Card key={i}>
              <Copy kind="label">
                Fragmento {i + 1} · Referencia {m.truth ?? "desconocida"}
              </Copy>
              <Copy>
                {m.choice
                  ? "Propuesta · Señal " + m.choice
                  : "Sin propuesta por falta de coincidencia clara."}
              </Copy>
              {m.choice && (
                <View style={{ gap: 6 }}>
                  <Button
                    secondary={m.vote !== "confirmed"}
                    label={"Confirmar fragmento " + (i + 1)}
                    onPress={() => {
                      engine.review(i, true);
                      setView(engine.snapshot());
                    }}
                  />
                  <Button
                    secondary={m.vote !== "rejected"}
                    label={"Rechazar fragmento " + (i + 1)}
                    onPress={() => {
                      engine.review(i, false);
                      setView(engine.snapshot());
                    }}
                  />
                </View>
              )}
            </Card>
          ))}
          <Card>
            <Copy kind="heading">Resultados de la simulación</Copy>
            <Copy>
              {view.matches.length} fragmentos · {view.abstentions} abstenciones
              · {view.errors} propuestas erróneas
            </Copy>
            <Copy>
              {view.pending} pendientes · {view.confirmed} confirmadas ·{" "}
              {view.confirmedErrors} confirmaciones erróneas
            </Copy>
            <Copy style={{ color: colors.warning }}>
              Estas medidas describen tonos de prueba. No miden la precisión con
              voces humanas.
            </Copy>
          </Card>
        </>
      )}
      {start !== undefined && (
        <Button secondary destructive label="Borrar ensayo y permisos" onPress={clear} />
      )}
    </>
  );
}

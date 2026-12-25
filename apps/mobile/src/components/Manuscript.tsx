import { useState } from "react";
import { View } from "react-native";
import { Field as TextInput , Button, Card, Copy, colors } from "./ui";
import {
  compareManuscript,
  reviewSavings,
  type ManuscriptLine,
} from "@raices/shared";
const input = {
  minHeight: 46,
  borderWidth: 1,
  borderColor: colors.primary,
  borderRadius: 10,
  padding: 10,
  fontSize: 16,
};
const terms = (s: string) =>
  s
    .split(";")
    .map((t) => t.trim())
    .filter(Boolean);
const costs = [
  "Minutos de revisión actual",
  "Minutos con el especialista",
  "Coste por hora en euros",
  "Coste adicional del lector en euros",
];
export function Manuscript({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState(""),
    [alternative, setAlternative] = useState(""),
    [names, setNames] = useState(""),
    [dates, setDates] = useState("");
  const [index, select] = useState(0);
  const [lines, setLines] = useState<(ManuscriptLine & { index: number })[]>(
    [],
  );
  const [error, setError] = useState("");
  const [values, setValues] = useState(["", "", "", ""]);
  const parts = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const current = parts[index] ?? "";
  const [result, setResult] = useState<ReturnType<typeof compareManuscript>>();
  const numbers = values.map((v) => Number(v.replace(",", ".")));
  const saving =
    values.every((v) => v.trim()) &&
    numbers.every((v) => Number.isFinite(v) && v >= 0)
      ? reviewSavings(numbers[0], numbers[1], numbers[2], numbers[3])
      : null;
  const reset = () => {
    setReference("");
    setAlternative("");
    setNames("");
    setDates("");
    setError("");
  };
  if (!open)
    return (
      <Button
        secondary
        label="Comparar lectura manuscrita"
        onPress={() => setOpen(true)}
      />
    );
  return (
    <Card>
      <Copy kind="heading">Comparación de manuscritos</Copy>
      <Copy kind="small">
        Compara la misma línea del original con una transcripción humana y la
        salida de un lector especializado. El análisis se hace en este
        dispositivo y no modifica el documento. La muestra se pierde al salir.
      </Copy>
      <Copy kind="label">
        Lectura actual · Línea {index + 1} de {Math.max(parts.length, 1)}
      </Copy>
      <Copy>{current || "Sin texto detectado"}</Copy>
      <Button
        secondary
        label="Línea anterior"
        disabled={!index}
        onPress={() => {
          select(index - 1);
          reset();
        }}
      />
      <Button
        secondary
        label="Línea siguiente"
        disabled={index + 1 >= parts.length}
        onPress={() => {
          select(index + 1);
          reset();
        }}
      />
      {[
        [reference, setReference, "Transcripción humana"],
        [alternative, setAlternative, "Lectura especializada"],
        [names, setNames, "Nombres separados por punto y coma"],
        [dates, setDates, "Fechas separadas por punto y coma"],
      ].map(([value, change, label]) => (
        <View key={String(label)} style={{ gap: 4 }}>
          <Copy kind="small">{String(label)}</Copy>
          <TextInput
            style={input}
            accessibilityLabel={String(label)}
            multiline
            maxLength={1000}
            value={String(value)}
            onChangeText={change as (s: string) => void}
          />
        </View>
      ))}
      <Copy kind="small">
        Deja la lectura especializada en blanco solo si el lector no reconoció
        nada.
      </Copy>
      <Button
        label="Evaluar línea"
        onPress={() => {
          try {
            const next = [
              ...lines.filter((l) => l.index !== index),
              {
                index,
                reference,
                current,
                specialist: alternative,
                names: terms(names),
                dates: terms(dates),
              },
            ].sort((a, b) => a.index - b.index);
            setResult(compareManuscript(next));
            setLines(next);
            setError("");
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      />
      {!!error && <Copy>{error}</Copy>}
      {result && (
        <>
          <Copy kind="heading">
            Muestra de {lines.length} {lines.length === 1 ? "línea" : "líneas"}
          </Copy>
          {(["current", "specialist"] as const).map((key) => {
            const r = result[key];
            return (
              <View key={key} style={{ gap: 6 }}>
                <Copy kind="label">
                  {key === "current" ? "Actual" : "Especialista"} ·{" "}
                  {(100 * r.rate).toFixed(1)} % de error de caracteres
                </Copy>
                <Copy>
                  Errores en nombres · {r.wrongNames} de {r.names}. En fechas ·{" "}
                  {r.wrongDates} de {r.dates}.
                </Copy>
                {r.doubts.map((d) => (
                  <Copy key={d.line} kind="small">
                    Revisar línea {lines[d.line - 1].index + 1} · {d.edits}{" "}
                    cambios ·{" "}
                    {[...d.missingNames, ...d.missingDates].join(", ") ||
                      "Diferencias en el texto"}
                  </Copy>
                ))}
              </View>
            );
          })}
          {costs.map((label, i) => (
            <TextInput
              style={input}
              accessibilityLabel={label}
              placeholder={label}
              keyboardType="decimal-pad"
              key={label}
              value={values[i]}
              onChangeText={(v) =>
                setValues(values.map((old, j) => (j === i ? v : old)))
              }
            />
          ))}
          {saving !== null && (
            <Copy>
              Ahorro estimado en esta muestra · {saving.toFixed(2)} €. Comprueba
              siempre los nombres y fechas antes de decidir.
            </Copy>
          )}
        </>
      )}
      <Button
        secondary
        label="Cerrar comparación"
        onPress={() => setOpen(false)}
      />
    </Card>
  );
}

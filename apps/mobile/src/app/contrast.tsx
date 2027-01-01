import { useMemo, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { conflictingDates } from "@raices/shared";
import { DateVersion } from "../components/DateVersion";
import {
  Badge,
  Button,
  Card,
  Copy,
  Field,
  Screen,
  styles,
} from "../components/ui";
import {
  currentDecision,
  historyFor,
  versionKey,
  type DateGroup,
} from "../lib/date-decisions";
import { useDateDecisions } from "../state/useDateDecisions";
import { useLibrary } from "../state/LibraryProvider";

export default function Contrast() {
  const { personId, fact } = useLocalSearchParams<{
    personId: string;
    fact: string;
  }>();
  const { data, user, demo } = useLibrary();
  const group = useMemo(
    () =>
      conflictingDates(data).find(
        (g) => g.personId === personId && g.fact === fact,
      ),
    [data, personId, fact],
  );
  if (!group || demo)
    return (
      <Screen back title="Comparar versiones">
        <Copy>
          Esta comparación ya no está disponible en la biblioteca actual.
        </Copy>
      </Screen>
    );
  return (
    <Comparison
      key={JSON.stringify([
        user,
        personId,
        fact,
        group.versions.map(versionKey).sort(),
      ])}
      group={group}
    />
  );
}

function Comparison({ group }: { group: DateGroup }) {
  const { index } = useLibrary();
  const { rows, error, busy, save, retry } = useDateDecisions();
  const [choice, choose] = useState<string | null>();
  const [note, setNote] = useState("");
  const versions = [...group.versions].sort((a, b) => a.year - b.year);
  const current = currentDecision(group, rows ?? []);
  const history = historyFor(group, rows ?? []);
  const describe = (ref: string | null) => {
    if (ref === null) return "Duda abierta";
    const v = versions.find((v) => versionKey(v) === ref);
    return v
      ? "Referencia · " + v.year + " · " + v.title
      : "Referencia anterior no disponible";
  };
  const form = choice !== undefined && (
    <Card>
      <Copy kind="heading">{describe(choice)}</Copy>
      <Field
        style={styles.input}
        multiline
        maxLength={500}
        accessibilityLabel="Motivo de la decisión"
        placeholder="Motivo de la decisión (opcional)"
        value={note}
        onChangeText={setNote}
      />
      <Copy kind="small">
        {choice
          ? "La comparación pasará al historial de la bandeja. Puedes cambiar la referencia cuando quieras."
          : "La comparación seguirá pendiente en la bandeja."}
      </Copy>
      <Button
        label="Guardar decisión"
        disabled={busy}
        onPress={async () => {
          if (await save(group, choice, note)) {
            choose(undefined);
            setNote("");
          }
        }}
      />
      <Button
        secondary
        disabled={busy}
        label="Cancelar"
        onPress={() => {
          choose(undefined);
          setNote("");
        }}
      />
    </Card>
  );
  return (
    <Screen back title="Comparar versiones">
      <Copy kind="heading">
        {group.fact} de {index.personName(group.personId) ?? group.name}
      </Copy>
      <Copy>
        Elige una fuente de referencia para tu revisión o deja la duda abierta.
        Se conservan las versiones originales y la fecha de la ficha familiar.
      </Copy>
      <Copy kind="small">
        Tu decisión se guarda en esta cuenta y en este dispositivo.
      </Copy>
      {current ? (
        <Badge warm={!current.reference}>{describe(current.reference)}</Badge>
      ) : (
        !!history.length && (
          <Copy>
            Han cambiado las versiones. Revisa las fuentes antes de volver a
            elegir.
          </Copy>
        )
      )}
      {versions.map((v) => {
        const ref = versionKey(v);
        return (
          <Card key={ref}>
            {current?.reference === ref && <Badge>Mi referencia</Badge>}
            <DateVersion version={v} />
            <Button
              secondary={choice !== ref}
              disabled={!rows || busy}
              label={
                choice === ref
                  ? "Seleccionada · " + v.year
                  : "Elegir " + v.year + " como referencia"
              }
              onPress={() => choose(ref)}
            />
            {choice === ref && form}
          </Card>
        );
      })}
      <Button
        secondary={choice !== null}
        disabled={!rows || busy}
        label="Mantener la duda"
        onPress={() => choose(null)}
      />
      {choice === null && form}
      {!!error && (
        <>
          <Copy>{error}</Copy>
          {!rows && <Button label="Reintentar carga" onPress={retry} />}
        </>
      )}
      <Copy kind="heading">Historial de decisiones</Copy>
      {rows && !history.length && (
        <Copy>Todavía no has guardado ninguna decisión.</Copy>
      )}
      {history.map((entry, i) => (
        <Card key={entry.at + i}>
          <Copy kind="label">{describe(entry.reference)}</Copy>
          <Copy kind="small">{new Date(entry.at).toLocaleString("es-ES")}</Copy>
          {!!entry.note && <Copy>{entry.note}</Copy>}
        </Card>
      ))}
    </Screen>
  );
}

import { cleanup } from "../lib/cleanup-device";
import { useEffect, useState } from "react";
import { View } from "react-native";
import {readPrivate} from "../lib/private-store";
import { Badge, Button, Card, Copy, colors, styles } from "./ui";
import {
  budgets,
  fonds,
  investigate,
  maxQueries,
  profiles,
  researchScore,
  restoreTrial,
  reviewFinding,
  spent,
  type Budget,
  type CaseId,
  type Decision,
  type Trial,
} from "../lib/history-pilot";
const options: [Decision, string][] = [
  ["useful", "Útil"],
  ["false", "No corresponde"],
  ["uncertain", "Dudoso"],
];
export function HistoryPilot({ account }: { account: string }) {
  const [id, select] = useState<CaseId>("luz");
  return (
    <>
      <Copy kind="heading">Investigación histórica</Copy>
      <Copy>
        Elige una ficha inventada. No se consultan archivos externos ni se crean
        vínculos en tu árbol.
      </Copy>
      {profiles.map((person) => (
        <Button
          key={person.id}
          label={person.name}
          secondary={id !== person.id}
          onPress={() => select(person.id)}
        />
      ))}
      <Investigation key={account + "/" + id} account={account} id={id} />
    </>
  );
}
function Investigation({ account, id }: { account: string; id: CaseId }) {
  const person = profiles.find((p) => p.id === id)!;
  const key = "origins-history-pilot-v1/" + account + "/" + id;
  const [trial, update] = useState<Trial>();
  const [budget, choose] = useState<Budget>(7);
  const [busy, work] = useState(true);
  const [error, warn] = useState("");
  const [position, move] = useState(0);
  useEffect(() => {
    let active = true;
    void readPrivate(key)
      .then((raw) => {
        if (active) {
          update(restoreTrial(raw, id));
          work(false);
        }
      })
      .catch(() => {
        if (active)
          warn(
            "No se pudo leer el ensayo guardado. Se bloquean nuevas consultas para conservar los límites.",
          );
      });
    return () => {
      active = false;
    };
  }, [id, key]);
  async function save(next: Trial) {
    work(true);
    try {
      const saved = restoreTrial(await readPrivate(key), id);
      if (!trial && saved) {
        update(saved);
        return;
      }
      await cleanup.write(account, key, JSON.stringify(next));
      update(next);
      warn("");
    } catch {
      warn("No se pudo guardar la prueba en este dispositivo.");
    } finally {
      work(false);
    }
  }
  const score = trial && researchScore(trial);
  const current = trial?.findings[position];
  return (
    <>
      <Card>
        <Badge>Datos ficticios</Badge>
        <Copy kind="heading">{person.name}</Copy>
        <Copy>
          También figura como {person.alias}. Nacimiento en {person.place},{" "}
          {person.born}. {person.clue}
        </Copy>
        <Copy kind="small">{fonds}</Copy>
        {!!error && <Copy style={{ color: colors.terra }}>{error}</Copy>}
        {!trial ? (
          <>
            <Copy>
              Una ejecución por ficha y dispositivo. Hasta {maxQueries}{" "}
              consultas en orden de padrón, oficios y prensa. Los costes son
              ficticios. Elige el límite de esta prueba.
            </Copy>
            {budgets.map((n) => (
              <Button
                key={n}
                disabled={busy}
                secondary={n !== budget}
                label={n + " céntimos simulados"}
                onPress={() => choose(n)}
              />
            ))}
            <Button
              disabled={busy}
              label="Autorizar y consultar el fondo local"
              onPress={() =>
                void save(
                  investigate(id, budget, true, new Date().toISOString()),
                )
              }
            />
          </>
        ) : (
          <>
            <Copy kind="label">
              {trial.queries.length} de {maxQueries} consultas · {spent(trial)}{" "}
              de {trial.budget} céntimos simulados
            </Copy>
            <Copy kind="small">
              {trial.queries
                .map((q) => q.series + " (" + q.price + " ¢)")
                .join(" · ")}
            </Copy>
            <Copy>
              {trial.stop === "budget"
                ? "La siguiente consulta superaría el presupuesto."
                : "Se alcanzó el límite de consultas."}{" "}
              Gasto real de 0 €.
            </Copy>
          </>
        )}
      </Card>
      {trial && score && current && (
        <Card>
          <Copy kind="heading">
            Revisión · {position + 1} de {trial.findings.length}
          </Copy>
          <Copy kind="small">
            Compara cada registro con la ficha. Las propuestas automáticas se
            muestran al terminar la revisión.
          </Copy>
          <Copy kind="label">
            {current.series} · {current.ref}
          </Copy>
          <Copy>
            {current.name} · {current.place} · Nacimiento en {current.born}
          </Copy>
          <Copy>«{current.excerpt}»</Copy>
          <Copy kind="small">
            {current.fonds} · Registro del {current.date} · Consultado el{" "}
            {new Date(current.consulted).toLocaleDateString("es-ES")}
          </Copy>
          {options.map(([value, label]) => (
            <Button
              key={value}
              secondary={value !== current.decision}
              disabled={busy}
              label={(current.decision === value ? "✓ " : "") + label}
              onPress={() =>
                void save(
                  reviewFinding(
                    trial,
                    current.ref,
                    value,
                    new Date().toISOString(),
                  ),
                )
              }
            />
          ))}
          {!!current.reviewed && (
            <Copy kind="small">
              Revisado el{" "}
              {new Date(current.reviewed).toLocaleDateString("es-ES")}
            </Copy>
          )}
          <View style={[styles.row, { flexWrap: "wrap" }]}>
            <Button
              secondary
              label="Registro anterior"
              disabled={busy || !position}
              onPress={() => move(position - 1)}
            />
            <Button
              secondary
              label="Siguiente registro"
              disabled={busy || position + 1 === trial.findings.length}
              onPress={() => move(position + 1)}
            />
          </View>
          {score.pending ? (
            <Copy>Pendientes de revisión · {score.pending}</Copy>
          ) : (
            <>
              <Copy kind="heading">Comparación con tu revisión</Copy>
              <Copy>
                De {score.total} propuestas, {score.useful} útiles y{" "}
                {score.falsePositives} falsos positivos.
              </Copy>
              <Copy>
                Registros dudosos · {score.uncertain}. Útiles descartados por el
                filtro · {score.missed}.
              </Copy>
              {trial.findings.map((f) => (
                <Copy key={f.ref} kind="small">
                  {f.ref} · {f.proposed ? "Propuesto" : "Descartado"} ·{" "}
                  {f.reason} · Tu valoración «
                  {options.find(([v]) => v === f.decision)?.[1]}»
                </Copy>
              ))}
            </>
          )}
        </Card>
      )}
    </>
  );
}

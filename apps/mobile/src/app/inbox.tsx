import { useReviewInbox } from "../state/useReviewInbox";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Choices, GuestOptions } from "../components/MemoryOptions";
import { History } from "../components/Corrections";
import { Badge, Button, Card, Copy, Screen } from "../components/ui";
import { categories, type ReviewSource, type Task } from "../lib/review-inbox";
import { useLibrary } from "../state/LibraryProvider";

function openSource(target: ReviewSource) {
  const { id } = target;
  switch (target.kind) {
    case "person":
      return router.push({
        pathname: "/person/[id]",
        params: { id, section: "matches", candidate: target.candidate },
      });
    case "document":
      return router.push({
        pathname: "/document/[id]",
        params: { id, citation: target.citation },
      });
    case "memory":
      return router.push({
        pathname: "/memory/[id]",
        params: {
          id,
          segment: target.segment,
          section: target.people ? "people" : undefined,
        },
      });
  }
}

function ReviewCard({ item }: { item: Task }) {
  const { comparison } = item;
  return (
    <Card tone={item.category === "conflict" ? "warning" : undefined}>
      <Badge warm={item.state !== "done"}>{categories[item.category]}</Badge>
      <Copy kind="label">{item.title}</Copy>
      {!!item.reason && <Copy kind="small">{item.reason}</Copy>}
      {comparison && (
        <>
          {!!comparison.status && <Copy kind="small">{comparison.status}</Copy>}
          <Button
            label="Comparar versiones"
            icon="list"
            onPress={() =>
              router.push({
                pathname: "/contrast",
                params: {
                  personId: comparison.personId,
                  fact: comparison.fact,
                },
              })
            }
          />
        </>
      )}
      {item.sources.map(({ label, target }, i) => (
        <Button
          secondary
          icon="book-open"
          key={i}
          label={
            target.kind === "memory" &&
            target.people &&
            item.category === "voice"
              ? "Identificar voz"
              : "Abrir fuente · " + label
          }
          onPress={() => openSource(target)}
        />
      ))}
      {item.claim && (
        <Button
          label={item.state === "later" ? "Recuperar dato" : "Revisar dato"}
          onPress={() =>
            router.push({
              pathname: "/review",
              params: {
                claimId: item.claim,
                deferred: item.state === "later" ? "1" : undefined,
              },
            })
          }
        />
      )}
    </Card>
  );
}

export default function Inbox() {
  const lib = useLibrary();
  return <InboxView key={lib.user ?? "local"} />;
}

function InboxView() {
  const { data, index, deferrals, demo } = useLibrary();
  const [state, setState] = useState<Task["state"]>("pending");
  const [person, setPerson] = useState("");
  const [mode, setMode] = useState<"person" | "branch">("person");
  const [filters, setFilters] = useState(false);
  const selected = index.people.has(person) ? person : "";
  const { filtered, pending, decisions } = useReviewInbox(
    selected,
    mode === "branch",
  );
  const people = useMemo(
    () =>
      filters
        ? data.people.map((p) => ({
            ...p,
            name: index.personName(p.id) ?? p.name,
          }))
        : [],
    [data, index, filters],
  );
  const later = filtered.filter((t) => t.state === "later").length;
  const done = filtered.length - pending - later;
  const rows = filtered.filter((t) => t.state === state);
  const claims = rows.filter((t) => t.claim).length;
  if (demo || !deferrals.ids)
    return (
      <Screen back title="Bandeja de revisión">
        {demo ? (
          <Copy>Disponible en tu biblioteca personal.</Copy>
        ) : deferrals.failed ? (
          <Button label="Reintentar carga" onPress={deferrals.retry} />
        ) : (
          <Copy>Cargando revisión…</Copy>
        )}
      </Screen>
    );
  return (
    <Screen
      back
      title="Bandeja de revisión"
      list={{
        data: rows,
        keyExtractor: (item) => item.key,
        renderItem: ({ item }) => <ReviewCard item={item} />,
      }}
    >
      <Copy kind="heading">
        {done} de {filtered.length} resueltos
      </Copy>
      <Button
        secondary
        icon="help-circle"
        label="Preguntas pendientes"
        onPress={() => router.push("/questions")}
      />
      {!!decisions.error && (
        <>
          <Copy>{decisions.error}</Copy>
          <Button
            secondary
            label="Reintentar historial"
            onPress={decisions.retry}
          />
        </>
      )}
      <Choices<Task["state"]>
        label="Estado de la revisión"
        choices={[
          ["pending", "Pendientes · " + pending],
          ["later", "Aplazados · " + later],
          ["done", "Historial · " + done],
        ]}
        value={state}
        change={setState}
      />
      {state !== "done" && claims > 0 && (
        <Button
          icon={state === "later" ? "clock" : "message-circle"}
          label={
            state === "later"
              ? "Ver datos aplazados · " + claims
              : "Revisar datos de audio · " + claims
          }
          onPress={() =>
            router.push({
              pathname: "/review",
              params: {
                series: "1",
                person: selected,
                branch: mode === "branch" ? "1" : "0",
                deferred: state === "later" ? "1" : "0",
              },
            })
          }
        />
      )}
      <Button
        secondary
        icon="filter"
        label={
          filters
            ? "Cerrar filtros"
            : selected
              ? (mode === "branch" ? "Rama de " : "Persona · ") +
                index.personName(selected)
              : "Filtrar por persona o rama"
        }
        onPress={() => setFilters(!filters)}
      />
      {filters && (
        <Card>
          <Choices<"person" | "branch">
            label="Incluir"
            choices={[
              ["person", "Solo esta persona"],
              ["branch", "Su rama"],
            ]}
            value={mode}
            change={setMode}
          />
          {mode === "branch" && (
            <Copy kind="small">
              Incluye a la persona elegida y a sus descendientes en el árbol.
            </Copy>
          )}
          <GuestOptions
            label="Persona de la familia"
            guests={people}
            value={selected}
            change={setPerson}
          />
        </Card>
      )}
      {state === "done" ? (
        <>
          <Copy kind="small">
            Datos confirmados, voces identificadas y fechas con referencia
            elegida. El historial de correcciones incluye a toda la familia.
          </Copy>
          <History />
        </>
      ) : state === "pending" && !!rows.length ? (
        <Copy kind="small">
          Primero las contradicciones, las posibles coincidencias y los
          parentescos. Abre la fuente para comprobar cada caso.
        </Copy>
      ) : null}
      {!rows.length && (
        <Copy>
          {state === "pending"
            ? "No hay tareas pendientes"
            : state === "later"
              ? "No hay datos aplazados"
              : "Sin datos resueltos"}
          {selected ? " para este filtro." : "."}
        </Copy>
      )}
    </Screen>
  );
}

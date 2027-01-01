import { Excerpts } from "./ClaimSource";
import { useState } from "react";
import {
  gedcomFamilies,
  ancestors,
  relativeGenerations,
  normalizeName,
  type FamilyDocument,
} from "@raices/shared";
import { Badge, Button, Card, Copy, Field, styles } from "./ui";
import { useLibrary } from "../state/LibraryProvider";
import { request } from "../lib/api";

export function ImportPreview({
  doc,
  distinct,
}: {
  doc: FamilyDocument;
  distinct: string[];
}) {
  const lib = useLibrary();
  const [open, show] = useState(false),
    [selected, set] = useState<string[]>([]),
    [query, search] = useState(""),
    [undo, warn] = useState(false);
  const [limit, more] = useState(10);
  const [root, choose] = useState(
    doc.perspectiveId ?? lib.data.referencePersonId ?? "",
  );
  if (!open)
    return (
      <Button
        secondary
        icon="git-branch"
        label="Vista previa y aprobación por grupos"
        onPress={() => show(true)}
      />
    );
  const people = new Map(
    [...lib.data.people, ...(doc.people ?? [])].map((p) => [p.id, p]),
  );
  const name = (id: string) => people.get(id)?.name ?? "Sin identificar";
  const known = new Set(lib.data.people.map((p) => p.id));
  const links = doc.relationships.filter((r) => selected.includes(r.claimId));
  const levels = ancestors(root, [...(lib.data.relationships ?? []), ...links]);
  const phrases = [
    ...new Map(
      relativeGenerations(doc.originalText ?? doc.text).map((m) => [
        normalizeName(m.phrase),
        m,
      ]),
    ).values(),
  ];
  const families =
    doc.mimeType === "text/vnd.familysearch.gedcom"
      ? gedcomFamilies(doc.originalText ?? doc.text)
      : [];
  const submit = (reverse: boolean) =>
    void lib.run(async () => {
      const items = (reverse ? (doc.approvedIds ?? []) : selected).map((id) => {
        const person = doc.claims.find((c) => c.id === id)?.personId;
        return {
          id,
          reviewedIds: [
            ...new Set([
              ...doc.relationships
                .filter((r) => r.claimId === id)
                .flatMap((r) => [r.fromId, r.toId]),
              ...(person ? [person] : []),
            ]),
          ],
        };
      });
      await request("/documents/" + doc.id + "/review", {
        method: "POST",
        body: JSON.stringify({ undo: reverse, items, distinct }),
      });
      set([]);
      warn(false);
      await lib.refresh();
    });
  return (
    <Card>
      <Copy kind="heading">Vista previa del árbol</Copy>
      <Copy>Autor original · {doc.author || "Sin identificar"}</Copy>
      <Copy>
        Perspectiva original ·{" "}
        {doc.perspectiveId ? name(doc.perspectiveId) : "Sin especificar"}
      </Copy>
      {doc.perspectiveId &&
        phrases.map((m) => (
          <Copy key={m.phrase}>
            «{m.phrase}» · generación {m.generation} desde{" "}
            {name(doc.perspectiveId!)}
          </Copy>
        ))}
      <Copy kind="small">
        Cambia la vista sin modificar la fuente. Las generaciones incluyen las
        propuestas seleccionadas.
      </Copy>
      <Field
        style={styles.input}
        placeholder="Buscar persona de referencia"
        value={query}
        onChangeText={search}
      />
      {!!query &&
        [...people.values()]
          .filter((p) => normalizeName(p.name).includes(normalizeName(query)))
          .slice(0, 8)
          .map((p) => (
            <Button
              secondary
              key={p.id}
              label={p.name}
              onPress={() => {
                choose(p.id);
                search("");
              }}
            />
          ))}
      {!!root &&
        [...levels].map(([id, n]) => (
          <Copy key={id}>
            G{n} · {name(id)} ·{" "}
            {known.has(id) ? "En el árbol" : "Nueva propuesta"}
          </Copy>
        ))}
      {!!families.length && (
        <>
          <Copy kind="label">Familias GEDCOM · inferidas por estructura</Copy>
          <Copy kind="small">
            Las referencias FAM no determinan por sí solas la filiación
            biológica. No se incorporan automáticamente.
          </Copy>
          {families.slice(0, limit).map((f, i) => (
            <Copy key={i}>
              {f.id} · {f.parents.join(" + ")} → {f.children.join(", ")}
            </Copy>
          ))}
          {families.length > limit && (
            <Button
              secondary
              label="Más familias"
              onPress={() => more(limit + 10)}
            />
          )}
        </>
      )}
      <Copy kind="label">
        Selecciona hasta 30 datos, empezando por la rama conocida
      </Copy>
      <Copy kind="small">
        Revisa las coincidencias y contradicciones en Detecciones. Si falla una
        validación, se cancela todo el grupo.
      </Copy>
      <Badge tone={selected.length ? "success" : "pending"}>
        Selección · {selected.length} de 30
      </Badge>
      {doc.claims
        .filter(
          (c) =>
            c.certainty === "pending" &&
            (!c.reviewReason || c.reviewReason.startsWith("Vincula primero")) &&
            (!c.evidence ||
              (c.evidence.reasoning === "direct" &&
                !c.evidence.stale &&
                c.evidence.review !== "contradictory")),
        )
        .map((c) => (
          <Card key={c.id}>
            <Badge tone={selected.includes(c.id) ? "success" : "pending"}>
              {selected.includes(c.id) ? "Seleccionado" : "Pendiente"}
            </Badge>
            <Copy>{c.statement}</Copy>
            <Excerpts claim={c} source={doc} />
            {doc.relationships
              .filter((r) => r.claimId === c.id)
              .map((r) => (
                <Copy key={r.id}>
                  {name(r.fromId)} · {r.type} de {name(r.toId)}
                </Copy>
              ))}
            <Button
              icon={selected.includes(c.id) ? "check-square" : "square"}
              secondary={!selected.includes(c.id)}
              label={
                selected.includes(c.id) ? "Quitar del grupo" : "Seleccionar"
              }
              onPress={() =>
                set((ids) =>
                  ids.includes(c.id)
                    ? ids.filter((i) => i !== c.id)
                    : ids.length < 30
                      ? [...ids, c.id]
                      : ids,
                )
              }
            />
          </Card>
        ))}
      <Button
        disabled={lib.busy || !selected.length}
        label={"Aprobar grupo · " + selected.length}
        onPress={() => submit(false)}
      />
      {!!doc.approvedIds?.length && (
        <>
          <Button
            secondary
            destructive
            disabled={lib.busy}
            label={
              undo
                ? "Confirmar retirada de " +
                  doc.approvedIds.length +
                  " aprobaciones"
                : "Deshacer importación"
            }
            onPress={() => (undo ? submit(true) : warn(true))}
          />
          {undo && (
            <>
              <Copy>
                Se retirarán las aprobaciones registradas de este documento. Se
                conservan el original, las propuestas, las decisiones de
                identidad y los datos de otras fuentes.
              </Copy>
              <Button secondary label="Cancelar" onPress={() => warn(false)} />
            </>
          )}
        </>
      )}
      <Button
        secondary
        label="Cerrar vista previa"
        onPress={() => show(false)}
      />
    </Card>
  );
}

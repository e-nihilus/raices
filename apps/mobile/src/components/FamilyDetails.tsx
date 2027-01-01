import { useState } from "react";
import {
  parentChildEdge,
  directKind,
  type Person,
  type Relationship,
} from "@raices/shared";
import { Button, Card, Copy } from "./ui";

// Show recorded edges only. A shared descendant never establishes a couple.
export function FamilyDetails({
  people,
  links,
  embedded = false,
  personName,
}: {
  people: Person[];
  links: Relationship[];
  embedded?: boolean;
  personName?: (id: string) => string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const names = new Map(people.map((p) => [p.id, personName?.(p.id) ?? p.name]));
  const recorded = links.filter(
    (r) => names.has(r.fromId) && names.has(r.toId),
  );
  if (!recorded.length) return null;
  const parents = new Map<string, Map<string, string>>();
  for (const r of recorded) {
    const edge = parentChildEdge(r.fromId, r.toId, r.type);
    if (!edge) continue;
    const [parent, child] = edge;
    if (!parents.has(child)) parents.set(child, new Map());
    parents
      .get(child)!
      .set(
        parent,
        names.get(parent)! +
          (r.fromId === parent
            ? " (" + r.type + ")"
            : /adopt/i.test(r.type)
              ? " (adopción)"
              : ""),
      );
  }
  const other = recorded.filter(
    (r) => !parentChildEdge(r.fromId, r.toId, r.type),
  );
  return (
    <>
      {!embedded && (
        <Button
          secondary
          label={open ? "Cerrar vínculos" : "Ver vínculos y filiaciones"}
          onPress={() => setOpen(!open)}
        />
      )}
      {(embedded || open) && (
        <Card>
          <Copy kind="heading">Vínculos registrados</Copy>
          {other.map((r) => (
            <Copy key={r.id}>
              {names.get(r.fromId)} · {r.type}{" "}
              {directKind(r.type) === "partner" ? "con" : "de"}{" "}
              {names.get(r.toId)}
            </Copy>
          ))}
          {!!parents.size && <Copy kind="label">Filiación por hijo</Copy>}
          {[...parents].map(([child, group]) => (
            <Copy key={child}>
              {names.get(child)} · {[...group.values()].join(" y ")}
              {group.size === 1 ? " · Solo consta un progenitor" : ""}
            </Copy>
          ))}
          <Copy kind="small">
            Los hijos se muestran con sus progenitores registrados. Una pareja
            no implica filiación.
          </Copy>
        </Card>
      )}
    </>
  );
}

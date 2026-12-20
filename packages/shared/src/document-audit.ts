import {
  normalizeName,
  relationshipIdentityKey,
  type FamilyDocument,
  type Person,
  type Relationship,
} from "./index.ts";
type Detection = NonNullable<FamilyDocument["detections"]>[number];
type Claim = FamilyDocument["claims"][number];
const plain = (s: string) =>
  normalizeName(s)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export const literalName = (text: string, name: string) =>
  !!plain(name) && (" " + plain(text) + " ").includes(" " + plain(name) + " ");
export function citationIssue(
  text: string,
  quote: string,
  ids: string[],
  detections: Detection[],
) {
  if (!quote.trim() || !text.includes(quote))
    return "No se localiza la cita en el texto conservado.";
  if (
    ids.some(
      (id) =>
        !detections.some(
          (p) => p.targetId === id && literalName(quote, p.name),
        ),
    )
  )
    return "La cita no contiene todos los nombres completos detectados. Comprueba el original.";
}
export const auditLabels = {
  incorporated: "Incorporados",
  identified: "Fichas identificadas",
  pending: "Pendientes",
  excluded: "Excluidos",
  conflict: "Contradicciones",
  match: "Coincidencias",
  duplicate: "Posibles duplicados",
  unverified: "Sin respaldo literal",
};
export type AuditStatus = keyof typeof auditLabels;
export type AuditEntry = {
  code: string;
  label: string;
  status: "excluded" | "incorporated" | "identified" | "pending" | "conflict";
  reason: string;
  duplicate: boolean;
  match: boolean;
  unverified: boolean;
  targetId?: string;
  claimIds: string[];
  endpoints: string[];
  literal: boolean;
};
const code = (prefix: string, i: number) =>
  prefix + String(i + 1).padStart(2, "0");
const ordered = <T extends { id: string }>(xs: T[]) =>
  [...xs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
export function documentAudit(
  doc: FamilyDocument,
  people: Person[],
  known: Relationship[],
) {
  const visible = new Map(people.map((p) => [p.id, p]));
  const current = new Map(doc.people?.map((p) => [p.id, p]));
  const rows = [...(doc.detections ?? [])];
  for (const p of current.values())
    if (!rows.some((r) => r.targetId === p.id))
      rows.push({
        id: p.id,
        targetId: p.id,
        name: p.name,
        decision: "baseline",
      });
  const detections = ordered(rows);
  const text = doc.originalText ?? doc.text;
  const claims = ordered(doc.claims);
  const original = (c: Claim) => c.originalQuote ?? c.quote;
  const disputed = (c: Claim) =>
    c.certainty === "contradictory" ||
    c.evidence?.review === "contradictory" ||
    !!c.reviewReason?.match(
      /contradic|incompatible|ciclo|distintos|ya tiene dos/i,
    );
  const names = (id: string) =>
    current.get(id)?.name ?? visible.get(id)?.name ?? "Ficha sin identificar";
  const refs = (id: string) =>
    detections.flatMap((p, i) => (p.targetId === id ? [code("P", i)] : []));
  const persons: AuditEntry[] = detections.map((p, i) => {
    const id = p.targetId;
    const links = doc.relationships.filter(
      (r) => r.fromId === id || r.toId === id,
    );
    const events = doc.events.filter((e) => !!id && e.personIds.includes(id));
    const cited = claims.filter(
      (c) =>
        (!!id && c.personId === id) ||
        links.some((r) => r.claimId === c.id) ||
        events.some((e) => e.claimIds.includes(c.id)),
    );
    const match = !!id && !!current.get(id)?.matches?.length;
    const duplicate = detections.some(
      (other) =>
        other.id !== p.id &&
        (plain(other.name) === plain(p.name) ||
          (!!id && other.targetId === id)),
    );
    const literal = literalName(text, p.name);
    const identified = !!id && visible.has(id);
    const incorporated =
      identified &&
      cited.some(
        (c) =>
          c.certainty === "confirmed" &&
          (c.personId === id || links.some((r) => r.claimId === c.id)),
      );
    const conflict = cited.some(disputed);
    const reason = !id
      ? "La ficha de destino ya no está disponible."
      : identified
        ? (p.decision === "linked"
            ? "Vinculada manualmente"
            : p.decision === "merged"
              ? "Ficha unificada"
              : incorporated
                ? "Con dato confirmado"
                : "Ficha del árbol") +
          " · " +
          names(id)
        : !cited.length
          ? "Sin afirmación, relación ni acontecimiento asociado."
          : conflict
            ? "Hay datos incompatibles por revisar."
            : match
              ? "Compara las posibles fichas antes de vincular."
              : !literal
                ? "El nombre completo no aparece en el texto conservado."
                : (cited.find((c) => c.reviewReason)?.reviewReason ??
                  "Pendiente de confirmar su dato y su identidad.");
    return {
      code: code("P", i),
      label: p.name,
      status: conflict
        ? "conflict"
        : incorporated
          ? "incorporated"
          : identified
            ? "identified"
            : "pending",
      reason,
      duplicate,
      match,
      unverified: !literal,
      literal,
      targetId: id ?? undefined,
      claimIds: cited.map((c) => c.id),
      endpoints: [],
    };
  });
  const links = ordered(doc.relationships);
  const relations: AuditEntry[] = links.map((r, i) => {
    const c = claims.find((c) => c.id === r.claimId);
    const key = relationshipIdentityKey(r);
    const existing = known.some(
      (k) => k.id !== r.id && relationshipIdentityKey(k) === key,
    );
    const duplicate =
      existing ||
      links.some((l) => l.id !== r.id && relationshipIdentityKey(l) === key);
    const endpoints = [...refs(r.fromId), ...refs(r.toId)];
    const issue = c
      ? citationIssue(text, original(c), [r.fromId, r.toId], detections)
      : "Falta la cita.";
    const incorporated =
      c?.certainty === "confirmed" &&
      known.some((k) => relationshipIdentityKey(k) === key);
    const conflict = c && disputed(c);
    const reason = conflict
      ? "Revisa la contradicción antes de incorporar."
      : incorporated
        ? "Dato confirmado y vínculo visible."
        : (issue ?? c?.reviewReason ?? "Pendiente de confirmación explícita.");
    return {
      code: code("R", i),
      label: names(r.fromId) + " · " + r.type + " de " + names(r.toId),
      status: conflict ? "conflict" : incorporated ? "incorporated" : "pending",
      reason,
      duplicate,
      match: existing,
      unverified: !!issue,
      literal: !issue,
      claimIds: c ? [c.id] : [],
      endpoints,
    };
  });
  for (const entry of doc.exclusions ?? []) {
    const person = entry.kind === "person";
    (person ? persons : relations).push({
      code: code(person ? "XP" : "XR", entry.ordinal - 1),
      label: entry.label,
      status: "excluded",
      reason: entry.reason,
      duplicate: entry.label === "Vínculo repetido",
      match: false,
      unverified: entry.label !== "Vínculo repetido",
      literal: false,
      claimIds: [],
      endpoints: [],
    });
  }
  return { persons, relations, claims };
}

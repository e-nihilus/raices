import type { conflictingDates } from "@raices/shared";

export type DateGroup = ReturnType<typeof conflictingDates>[number];
export type DateVersion = DateGroup["versions"][number];
export type Decision = {
  personId: string;
  fact: string;
  at: string;
  versions: string[];
  reference: string | null;
  note: string;
};

// A year alone cannot identify a source. Keep references, not copies of testimony.
export function versionKey(v: DateVersion) {
  return JSON.stringify([
    v.document ? "document" : "memory",
    v.source,
    v.claim,
    v.segment ?? null,
    v.year,
    v.approximate,
  ]);
}
function snapshot(group: DateGroup) {
  return group.versions.map(versionKey).sort();
}
export function historyFor(group: DateGroup, rows: readonly Decision[]) {
  return rows.filter(
    (r) => r.personId === group.personId && r.fact === group.fact,
  );
}
export function currentDecision(group: DateGroup, rows: readonly Decision[]) {
  const last = rows.find(
    (r) => r.personId === group.personId && r.fact === group.fact,
  );
  if (
    !last ||
    JSON.stringify(last.versions) !== JSON.stringify(snapshot(group))
  )
    return;
  return last;
}
export function decide(
  rows: Decision[],
  group: DateGroup,
  reference: string | null,
  note: string,
  at = new Date().toISOString(),
): Decision[] {
  const versions = snapshot(group);
  if (reference !== null && !versions.includes(reference))
    throw Error("La versión elegida ya no está disponible.");
  const last = currentDecision(group, rows);
  if (last?.reference === reference && last.note === note.trim()) return rows;
  return [
    {
      personId: group.personId,
      fact: group.fact,
      at,
      versions,
      reference,
      note: note.trim(),
    },
    ...rows,
  ];
}
export function readDecisions(raw: string | null): Decision[] {
  const rows = JSON.parse(raw ?? "[]");
  if (
    !Array.isArray(rows) ||
    !rows.every(
      (r) =>
        typeof r?.personId === "string" &&
        typeof r.fact === "string" &&
        typeof r.note === "string" &&
        typeof r.at === "string" &&
        Number.isFinite(Date.parse(r.at)) &&
        Array.isArray(r.versions) &&
        r.versions.every((v: unknown) => typeof v === "string") &&
        (r.reference === null || r.versions.includes(r.reference)),
    )
  )
    throw Error("Historial no válido.");
  return rows;
}

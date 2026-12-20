import { normalizeName } from "@raices/shared";

// Closed, invented catalogue. No URLs, live family IDs or external adapters.
export const fonds = "Archivo de Valdeluz · colección didáctica 1";
export const profiles = [
  {
    id: "luz",
    name: "Luz Villar Prado",
    alias: "Luz Villar",
    born: 1898,
    place: "Valdeluz",
    clue: "Aprendió encuadernación en el taller del Puente.",
  },
  {
    id: "teo",
    name: "Teo Navas Soto",
    alias: "Teodoro Navas",
    born: 1902,
    place: "Villaclara",
    clue: "Trabajó en el molino del Este.",
  },
] as const;
export type CaseId = (typeof profiles)[number]["id"];
type Series = "padrón" | "oficios" | "prensa" | "escuela";
type Entry = {
  ref: string;
  series: Series;
  date: string;
  name: string;
  born: number;
  place: string;
  excerpt: string;
};
const catalogue: Entry[] = [
  {
    ref: "P-11 · f. 7",
    series: "padrón",
    date: "1910-01-03",
    name: "Luz Villar Prado",
    born: 1898,
    place: "Valdeluz",
    excerpt: "Casa del Puente, junto al taller de encuadernación.",
  },
  {
    ref: "P-11 · f. 19",
    series: "padrón",
    date: "1910-01-03",
    name: "Luz Villar Prado",
    born: 1870,
    place: "Puerto Claro",
    excerpt: "Nacida en Puerto Claro. Reside allí desde niña.",
  },
  {
    ref: "O-02 · f. 14",
    series: "oficios",
    date: "1916-07-12",
    name: "Luz Villar",
    born: 1898,
    place: "Valdeluz",
    excerpt: "Aprendiz de encuadernación en el taller del Puente.",
  },
  {
    ref: "D-09 · p. 8",
    series: "prensa",
    date: "1929-11-18",
    name: "Luz Villar",
    born: 1898,
    place: "Valdeluz",
    excerpt:
      "Fe de erratas. La firmante del artículo usaba ese nombre como seudónimo.",
  },
  {
    ref: "P-14 · f. 2",
    series: "padrón",
    date: "1920-03-19",
    name: "Teo Navas Soto",
    born: 1902,
    place: "Villaclara",
    excerpt: "Oficial en el molino del Este.",
  },
  {
    ref: "O-12 · f. 3",
    series: "oficios",
    date: "1921-06-17",
    name: "Teodoro Navas",
    born: 1903,
    place: "Villaclara",
    excerpt: "Segundo molinero del Este, natural de Villaclara. Edad estimada.",
  },
  {
    ref: "D-08 · p. 2",
    series: "prensa",
    date: "1925-10-12",
    name: "Teodoro Navas",
    born: 1902,
    place: "Valdeluz",
    excerpt: "El compositor de Valdeluz estrenó su segunda obra.",
  },
  {
    ref: "P-14 · f. 8",
    series: "padrón",
    date: "1920-03-19",
    name: "Teo Navas Soto",
    born: 1902,
    place: "Villaclara",
    excerpt: "El empadronado aclara que no es el molinero del Este.",
  },
  {
    ref: "O-01 · f. 2",
    series: "oficios",
    date: "1915-05-01",
    name: "Luz Villarreal",
    born: 1898,
    place: "Valdeluz",
    excerpt: "Dependienta de comercio.",
  },
];
const queries: { series: Series; price: number }[] = [
  { series: "padrón", price: 2 },
  { series: "oficios", price: 3 },
  { series: "prensa", price: 2 },
  { series: "escuela", price: 2 },
];
export const maxQueries = 3;
export const budgets = [4, 7] as const;
export type Budget = (typeof budgets)[number];
export type Decision = "useful" | "false" | "uncertain";
export type Finding = Entry & {
  fonds: string;
  consulted: string;
  proposed: boolean;
  reason: string;
  decision?: Decision;
  reviewed?: string;
};
export type Trial = {
  id: CaseId;
  budget: Budget;
  queries: { series: Series; price: number; time: string }[];
  findings: Finding[];
  stop: "budget" | "count";
};
export const spent = (trial: Trial) =>
  trial.queries.reduce((sum, q) => sum + q.price, 0);
export function investigate(
  id: CaseId,
  budget: Budget,
  authorized: boolean,
  time: string,
): Trial {
  const person = profiles.find((p) => p.id === id);
  if (!authorized || !person || !budgets.includes(budget))
    throw Error("Fondo o presupuesto no autorizado");
  const trial: Trial = { id, budget, queries: [], findings: [], stop: "count" };
  const names = [person.name, person.alias].map(normalizeName);
  for (const query of queries) {
    if (trial.queries.length >= maxQueries) break;
    if (spent(trial) + query.price > budget) {
      trial.stop = "budget";
      break;
    }
    trial.queries.push({ ...query, time });
    for (const record of catalogue) {
      if (
        record.series !== query.series ||
        !names.includes(normalizeName(record.name)) ||
        trial.findings.some((f) => f.ref === record.ref)
      )
        continue;
      const samePlace = person.place === record.place,
        nearYear = Math.abs(person.born - record.born) <= 1;
      trial.findings.push({
        ...record,
        fonds,
        consulted: time,
        proposed: samePlace && nearYear,
        reason: !samePlace
          ? "Localidad distinta"
          : !nearYear
            ? "Año incompatible"
            : "Nombre o variante, lugar y año compatible (±1)",
      });
    }
  }
  return trial;
}
export function reviewFinding(
  trial: Trial,
  ref: string,
  decision: Decision,
  time: string,
): Trial {
  if (!trial.findings.some((f) => f.ref === ref))
    throw Error("Referencia ajena a la consulta");
  return {
    ...trial,
    findings: trial.findings.map((f) =>
      f.ref === ref ? { ...f, decision, reviewed: time } : f,
    ),
  };
}
export function researchScore(trial: Trial) {
  const proposed = trial.findings.filter((f) => f.proposed);
  return {
    total: proposed.length,
    useful: proposed.filter((f) => f.decision === "useful").length,
    falsePositives: proposed.filter((f) => f.decision === "false").length,
    missed: trial.findings.filter((f) => !f.proposed && f.decision === "useful")
      .length,
    uncertain: trial.findings.filter((f) => f.decision === "uncertain").length,
    pending: trial.findings.filter((f) => !f.decision).length,
  };
}
// Reconstruct facts and charges from the catalogue. Never execute a stored query.
export function restoreTrial(
  raw: string | null,
  id: CaseId,
): Trial | undefined {
  if (!raw) return;
  const data = JSON.parse(raw) as Trial;
  const time = data.queries?.[0]?.time;
  if (data.id !== id || !time || !Number.isFinite(Date.parse(time)))
    throw Error("Ensayo inválido");
  let trial = investigate(id, data.budget, true, time);
  for (const f of data.findings)
    if (
      f.reviewed &&
      Number.isFinite(Date.parse(f.reviewed)) &&
      f.decision &&
      ["useful", "false", "uncertain"].includes(f.decision)
    )
      trial = reviewFinding(trial, f.ref, f.decision, f.reviewed);
  return trial;
}

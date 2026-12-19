import { z } from "zod";
export { familyLinkError } from "./family-rules.ts";
export { familyGraph, manualRelativeRestrictions, type FamilyGraph } from "./family-graph.ts";
export const certaintySchema = z.enum([
  "pending",
  "approximate",
  "inferred",
  "confirmed",
  "contradictory",
]);
export type Certainty = z.infer<typeof certaintySchema>;
export const segmentSchema = z.object({
  id: z.string(),
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  text: z.string(),
  speaker: z.string().nullable(),
  originalText: z.string().optional(),
  origin: z.enum(["baseline", "capture"]).optional(),
});
export type Segment = z.infer<typeof segmentSchema>;
export const extractionSchema = z.object({
  summary: z.string(),
  people: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      aliases: z.array(z.string()),
    }),
  ),
  claims: z.array(
    z.object({
      key: z.string(),
      personKey: z.string().nullable(),
      segmentId: z.string(),
      quote: z.string(),
      statement: z.string(),
      certainty: certaintySchema,
    }),
  ),
  relationships: z.array(
    z.object({
      fromKey: z.string(),
      toKey: z.string(),
      type: z.string(),
      claimKey: z.string(),
    }),
  ),
  events: z.array(
    z.object({
      key: z.string(),
      description: z.string(),
      type: z.string(),
      year: z.number().int().nullable(),
      place: z.string().nullable(),
      certainty: certaintySchema,
      personKeys: z.array(z.string()),
      claimKeys: z.array(z.string()),
    }),
  ),
});
export type Extraction = z.infer<typeof extractionSchema>;
export type Person = {
  id: string;
  name: string;
  aliases: string[];
  candidateIds: string[];
};
export type Claim = {
  id: string;
  conversationId: string;
  personId: string | null;
  segmentId: string;
  quote: string;
  originalQuote?: string;
  originalStatement?: string;
  statement: string;
  certainty: Certainty;
};
export type FamilyEvent = {
  id: string;
  conversationId: string;
  description: string;
  type: string;
  year: number | null;
  place: string | null;
  certainty: Certainty;
  personIds: string[];
  claimIds: string[];
};
export type ConversationStatus =
  "local" | "queued" | "transcribing" | "extracting" | "ready" | "failed";
export type Conversation = {
  id: string;
  title: string;
  createdAt: string;
  duration: number;
  status: ConversationStatus;
  summary: string;
  error: string | null;
  audioUri?: string;
  mimeType?: string;
  segments: Segment[];
  claims: Claim[];
  events: FamilyEvent[];
  bookmarks: number[];
  demo?: boolean;
  pendingPeople?: Person[];
  speakers?: { label: string; personId: string | null; revision: number }[];
  evidenceLinks?: Relationship[];
};
export type Relationship = {
  id: string;
  fromId: string;
  toId: string;
  type: string;
  claimId: string;
  sourceDocumentId?: string;
};
export type FamilyLink = Pick<Relationship, "fromId" | "toId" | "type">;

export function directKind(type: string) {
  const kind = normalizeName(type).replace(/[_-]+/g, " ").replace(/^(?:es |su )+/, "").replace(/ (?:de|of)$/, "");
  if (["padre", "father"].includes(kind)) return "father";
  if (["madre", "mother"].includes(kind)) return "mother";
  if (["progenitor", "progenitora", "parent"].includes(kind)) return "parent";
  if (["hijo", "hija", "son", "daughter", "child"].includes(kind)) return "child";
  if (["hermano", "hermana", "brother", "sister", "sibling"].includes(kind)) return "sibling";
  if (["pareja", "novio", "novia", "conyuge", "esposo", "esposa", "marido", "mujer", "casado", "casada", "partner", "spouse", "husband", "wife", "casado con", "casada con"].includes(kind)) return "partner";
  return null;
}

export function parentChildEdge(fromId: string, toId: string, type: string): [string, string] | null {
  const kind = directKind(type);
  if (kind === "father" || kind === "mother" || kind === "parent") return [fromId, toId];
  return kind === "child" ? [toId, fromId] : null;
}

export function relationshipIdentityKey(relation: FamilyLink): string {
  const edge = parentChildEdge(relation.fromId, relation.toId, relation.type);
  if (edge) return JSON.stringify(["parent", ...edge]);
  const kind = directKind(relation.type);
  if (kind === "partner" || kind === "sibling") return JSON.stringify([kind, ...[relation.fromId, relation.toId].sort()]);
  return JSON.stringify([normalizeName(relation.type), relation.fromId, relation.toId]);
}

/** Show a family link once, retaining a recorded father/mother role when available. */
export function uniqueFamilyLinks(links: Relationship[]): Relationship[] {
  const unique = new Map<string, Relationship>();
  const specific = (type: string) => ["father", "mother"].includes(directKind(type) || "");
  for (const link of links) {
    const key = relationshipIdentityKey(link);
    const previous = unique.get(key);
    if (!previous) unique.set(key, link);
    else if (specific(link.type) && !specific(previous.type)) unique.set(key, { ...link, id: previous.id });
  }
  return [...unique.values()];
}

/** True when adding parent → child would make someone their own ancestor. */
export function createsAncestryCycle(parentsByChild: Map<string, Set<string>>, parent: string, child: string): boolean {
  if (parent === child) return true;
  const pending = [parent];
  const seen = new Set<string>();
  while (pending.length) {
    const current = pending.pop()!;
    if (current === child) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const ancestor of parentsByChild.get(current) || []) pending.push(ancestor);
  }
  return false;
}
export type FamilyDocument = {
  id: string;
  title: string;
  kind: string;
  fileName: string;
  mimeType: string;
  createdAt: string;
  status: "queued" | "reading" | "extracting" | "ready" | "failed";
  summary: string;
  text: string;
  originalText?: string;
  origin?: "baseline" | "capture";
  error: string | null;
  personIds: string[];
  people?: (Person & { matches?: { id: string; reason: string }[] })[];
  claims: {
    reviewReason?: string;
    id: string;
    personId: string | null;
    quote: string;
    originalQuote?: string;
    originalStatement?: string;
    statement: string;
    certainty: Certainty;
  }[];
  relationships: Relationship[];
  events: {
    id: string;
    description: string;
    type: string;
    year: number | null;
    place: string | null;
    certainty: Certainty;
    personIds: string[];
    claimIds: string[];
  }[];
};
export type Library = {
  relationships?: Relationship[];
  conversations: Conversation[];
  people: Person[];
  documents?: FamilyDocument[];
  referencePersonId?: string | null;
};
export const normalizeName = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
export function identityCandidates(name: string, people: Person[]) {
  const normalized = normalizeName(name);
  return people.filter((p) =>
    [p.name, ...p.aliases].some((alias) => normalizeName(alias) === normalized),
  );
}
/** Validate references and quotations against the actual transcript, not merely the JSON shape. */
export function validateEvidence(
  input: unknown,
  segments: Segment[],
): Extraction {
  const result = extractionSchema.parse(input);
  const unique = (values: string[]) => new Set(values).size === values.length;
  if (
    ![result.people, result.claims, result.events].every((list) =>
      unique(list.map((x) => x.key)),
    )
  )
    throw new Error("Claves duplicadas en la extracción");
  const people = new Set(result.people.map((p) => p.key));
  const claims = new Set(result.claims.map((c) => c.key));
  for (const claim of result.claims) {
    const source = segments.find((s) => s.id === claim.segmentId);
    if (!source || !claim.quote.trim() || !source.text.includes(claim.quote))
      throw new Error("La afirmación no tiene una cita literal válida");
    if (claim.personKey && !people.has(claim.personKey))
      throw new Error("Persona de afirmación inexistente");
    // Models cannot certify a recollection as a verified fact.
    if (claim.certainty === "confirmed") claim.certainty = "pending";
  }
  for (const relation of result.relationships) {
    if (
      !people.has(relation.fromKey) ||
      !people.has(relation.toKey) ||
      relation.fromKey === relation.toKey ||
      !claims.has(relation.claimKey)
    )
      throw new Error("Relación sin personas o evidencia válidas");
  }
  for (const event of result.events) {
    if (
      !event.claimKeys.length ||
      event.claimKeys.some((k) => !claims.has(k)) ||
      event.personKeys.some((k) => !people.has(k))
    )
      throw new Error("Acontecimiento sin evidencia válida");
    if (event.certainty === "confirmed") event.certainty = "pending";
  }
  return result;
}
export const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0")}:${Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0")}`;
export const certaintyLabels: Record<Certainty, string> = {
  pending: "Por confirmar",
  approximate: "Aproximado",
  inferred: "Inferido por IA",
  confirmed: "Confirmado por ti",
  contradictory: "Versiones diferentes",
};

/** Detect one changed whole word for an explicitly reviewed library correction. */
export function singleWordCorrection(before: string, after: string) {
  const words = (text: string) => text.match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const oldWords = words(before),
    newWords = words(after);
  if (oldWords.length !== newWords.length) return null;
  const differences = oldWords
    .map((word, i) => (word === newWords[i] ? -1 : i))
    .filter((i) => i >= 0);
  if (differences.length !== 1) return null;
  const index = differences[0];
  return { from: oldWords[index], to: newWords[index] };
}
export * from "./voice-tree.ts";

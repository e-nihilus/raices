export * from "./library-sync.ts";
export * from "./processing-status.ts";
export type { ArchiveFile, ArchivePlan, StorageReport } from "./storage.ts";
export * from "./preferences.ts";
export * from "./document-file.ts";
export * from "./corrections.ts";
import type {EvidenceInfo} from "./corrections.ts";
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
  voiceOverride: z.object({personId:z.string().nullable(), inherit:z.boolean(), revision:z.number()}).optional(),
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
export * from "./identity.ts";
export * from "./aliases.ts";
export type Person = {
  aliasInfo?: import("./aliases.ts").AliasInfo[];
  matches?:import("./identity.ts").IdentityMatch[];
  id: string;
  name: string;
  aliases: string[];
  candidateIds: string[];
};
export type Claim = {
  blockReason?:string;
  evidence?:EvidenceInfo;
  id: string;
  conversationId: string;
  personId: string | null;
  segmentId: string;
  quote: string;
  quoteOrigin?: "capture" | "baseline";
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
export type SummaryProposal = { before:string; after:string; summary:string; segmentId:string; quote:string };
export type Conversation = {
  processingRevision?: string;
  media?: import("./media.ts").MediaSettings;
  originalCount?:number;
  interviewComparison?: {total:number;available:number;turnVoices:(number|null)[];mixVoices:number;sameWords:boolean|null;reused:boolean};
  participantIds?: string[];
  summaryProposal?: SummaryProposal;
  summaryHistory?: {revision:number;previous:string;accepted:string;createdAt:string}[];
  id: string;
  title: string;
  createdAt: string;
  duration: number;
  status: ConversationStatus;
  summary: string;
  error: string | null;
  audioAvailable?: boolean;
  canRetry?: boolean;
  audioUri?: string;
  mimeType?: string;
  segments: Segment[];
  claims: Claim[];
  events: FamilyEvent[];
  bookmarks: number[];
  recordingNotes?: import("./recording-marks.ts").RecordingNote[];
  highlights?: {start:number; title:string; marked:boolean; markedAt?:number}[];
  assistantRanges?: import("./recording-marks.ts").AssistantRange[];
  demo?: boolean;
  pendingPeople?: Person[];
  speakers?: { label: string; personId: string | null; revision: number }[];
  evidenceLinks?: Relationship[];
  pendingLinks?:Relationship[];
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

import {familyVariant} from "./family-types.ts";
export * from "./family-types.ts";
import {coupleKey,coupleType} from "./couple.ts";
export * from "./couple.ts";
export function directKind(type: string) {
  const variant=familyVariant(type);
  if(variant==="former")return "partner";
  if(variant==="half")return "sibling";
  if(variant==="adoptiveParent")return "parent";
  if(variant==="adoptedChild")return "child";
  const kind = normalizeName(type).replace(/[_-]+/g, " ").replace(/^(?:es |su )+/, "").replace(/ (?:de|of)$/, "");
  if (["padre", "father"].includes(kind)) return "father";
  if (["madre", "mother"].includes(kind)) return "mother";
  if (["progenitor", "progenitora", "parent"].includes(kind)) return "parent";
  if (["hijo", "hija", "son", "daughter", "child"].includes(kind)) return "child";
  if (["hermano", "hermana", "brother", "sister", "sibling"].includes(kind)) return "sibling";
  if (["pareja", "pareja actual", "novio", "novia", "conyuge", "esposo", "esposa", "marido", "mujer", "casado", "casada", "partner", "spouse", "husband", "wife", "casado con", "casada con", "matrimonio", "casados", "casadas"].includes(kind)) return "partner";
  return null;
}

export function parentChildEdge(fromId: string, toId: string, type: string): [string, string] | null {
  const kind = directKind(type);
  if (kind === "father" || kind === "mother" || kind === "parent") return [fromId, toId];
  return kind === "child" ? [toId, fromId] : null;
}

export function relationshipIdentityKey(relation: FamilyLink): string {
  const edge = parentChildEdge(relation.fromId, relation.toId, relation.type);
  if (edge) return JSON.stringify([familyVariant(relation.type)?"adoption":"parent", ...edge]);
  const kind = directKind(relation.type);
  if (kind === "partner" || kind === "sibling") return JSON.stringify([familyVariant(relation.type)??kind, ...[relation.fromId, relation.toId].sort()]);
  return JSON.stringify([normalizeName(relation.type), relation.fromId, relation.toId]);
}

/** Show a family link once, retaining a recorded father/mother role when available. */
export function uniqueFamilyLinks(links: Relationship[]): Relationship[] {
  const unique = new Map<string, Relationship>();
  const specific = (type: string) => ["father", "mother"].includes(directKind(type) || "");
  for (const link of links) {
    // A profile edit overrides source assertions only in the displayed tree.
    const status = coupleType(link.type);
    const key = status ? "couple:"+coupleKey(link.fromId,link.toId) : relationshipIdentityKey(link);
    const previous = unique.get(key);
    if (!previous) unique.set(key, link);
    else if (status) {
      const priority = (r:Relationship) => (r.claimId ? 0 : 4) + (familyVariant(r.type)==="former" ? 2 : coupleType(r.type)==="cónyuge" ? 1 : 0);
      if (priority(link)>priority(previous)) unique.set(key,link);
    }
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
  processingRevision?: string;
  approximateDate?: string; author?:string; perspectiveId?:string; approvedIds?:string[];
  media?: import("./media.ts").MediaSettings;
  identicalFiles?: string[];
  exclusions?:{kind:"person"|"relation";ordinal:number;label:string;reason:string}[];
  detections?: {id:string;name:string;targetId:string|null;decision:"baseline"|"pending"|"matched"|"linked"|"merged"}[];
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
  people?: Person[];
  claims: {
    passages?: import("./passages.ts").Passage[];
    passageRevision?: number;
    evidence?:EvidenceInfo;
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
export * from "./birthday.ts";
export const genderOptions = ["female", "male", "nonbinary", "unspecified"] as const;
export type PersonGender = typeof genderOptions[number];
export type Library = {
  genderOverrides?: Record<string, PersonGender>;
  birthdays?: Record<string, string>;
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
export * from "./document-audit.ts";
export * from "./research.ts";
export {directionIssue,conflictingDates} from "./claim-contrast.ts";

export * from "./passages.ts";

export * from "./media.ts";
export * from "./manuscript.ts";

export * from "./recording-marks.ts";

export type TreeReview = {
  total: number;
  pending: number;
  failed: number;
  proposals: {
    id: string;
    conversationId: string;
    title: string;
    quote: string;
    from: string;
    to?: string;
    type?: string;
    newPeople: string[];
    reason?:string;
    citations?:{conversationId:string;segmentId:string;title:string;start:number;speaker:string|null;quote:string}[];
  }[];
};
export * from "./person-book.ts";

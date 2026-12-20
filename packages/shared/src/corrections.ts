import { z } from "zod";

export const scopeLabels = {
  fragment: "Fragmento",
  conversation: "Conversación",
  person: "Persona",
  selection: "Selección de recuerdos",
  library: "Biblioteca completa",
  claim: "Afirmación",
  evidence: "Procedencia y valoración",
  summary: "Resumen",
  undo: "Deshacer",
  review: "Revisión",
  rename: "Nombre o título",
};
export const reasoningLabels = {
  direct: "Dato explícito",
  inferred: "Inferencia",
  hypothesis: "Hipótesis",
};
export const reviewLabels = {
  pending: "Información pendiente",
  supported: "Fuente revisada",
  contradictory: "Contradicción",
};
export const evidenceSchema = z.object({
  reasoning: z.enum(["direct", "inferred", "hypothesis"]),
  review: z.enum(["pending", "supported", "contradictory"]),
  origin: z.string().trim().max(120),
  fact: z.string().trim().max(180),
});
export type EvidenceNote = z.infer<typeof evidenceSchema>;
export type EvidenceInfo = EvidenceNote & {
  kind: "audio" | "document";
  independent: number;
  related: {
    title: string;
    kind: "audio" | "document";
    id: string;
    claimId: string;
    segmentId?: string;
  }[];
  stale: boolean;
  annotated: boolean;
};
const id = z.uuid();
const word = z.string().trim().min(1).max(200);
const text = z.string().trim().min(1).max(2000);
export const correctionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("replace"),
    kind: z.enum(["transcription", "interpretation"]),
    from: word,
    to: word,
    target: z.discriminatedUnion("scope", [
      z.object({ scope: z.literal("fragment"), segmentId: id }),
      z.object({ scope: z.literal("conversation"), conversationId: id }),
      z.object({ scope: z.literal("selection"), ids: z.array(id).min(1) }),
      z.object({ scope: z.literal("person"), personId: id }),
      z.object({ scope: z.literal("library") }),
    ]),
  }),
  z.object({
    action: z.literal("claim"),
    id,
    quote: text,
    statement: text,
    previousQuote: z.string(),
    previousStatement: z.string(),
  }),
  z.object({
    action: z.literal("evidence"),
    id,
    kind: z.enum(["audio", "document"]),
    note: evidenceSchema,
  }),
  z.object({ action: z.literal("undo"), version: z.number().int().positive() }),
]);
export type Correction = z.infer<typeof correctionSchema>;
export type Change = {
  table: string;
  id: string;
  field: string;
  before: string;
  after: string;
  label: string;
  sourceId?: string;
};
export type Preview = {
  token: string;
  changes: Change[];
  conflicts: string[];
  version: number;
};
export type HistoryEntry = {
  version: number;
  author: string;
  createdAt: string;
  reason: string;
  scope: keyof typeof scopeLabels;
  changes: Change[];
  undoOf: number | null;
  undone: boolean;
};

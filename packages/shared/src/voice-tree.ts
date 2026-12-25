import { z } from "zod";
import {
  familyLinkError,
  coupleKey,
  coupleType,
  uniqueFamilyLinks,
  type FamilyLink,
  manualRelativeRestrictions,
  normalizeName,
  relationshipIdentityKey,
  type Person,
  type Relationship,
} from "./index.ts";

import { relativeTypes, familyVariant } from "./family-types.ts";
export const voiceTypes = [
  ...relativeTypes,
  "cónyuge",
  "separación",
  "divorcio",
] as const;
export const voiceTurnLimit = 8;
export const voiceHistory = z
  .array(
    z.object({
      question: z.string().trim().min(1).max(300),
      answer: z.string().trim().min(1).max(2000),
    }),
  )
  .max(voiceTurnLimit);
export type VoiceTurn = z.infer<typeof voiceHistory>[number];
export type VoiceDraft = {
  question: string | null;
  speech?: { expires: string; sig: string };
  people: { key: string; name: string; existingId: string | null }[];
  links: {
    from: string;
    to: string;
    type: (typeof voiceTypes)[number];
    quote: string;
  }[];
  warnings: string[];
};
const endpoint = z.union([z.uuid(), z.string().regex(/^new-[0-9]+$/)]);
export const voiceBatch = z.object({
  id: z.uuid(),
  people: z
    .array(
      z.object({
        id: z.string().regex(/^new-[0-9]+$/),
        name: z.string().trim().min(1).max(180),
        allowDuplicate: z.boolean(),
      }),
    )
    .max(60),
  links: z
    .array(
      z.object({
        fromId: endpoint,
        toId: endpoint,
        type: z.enum(voiceTypes),
        previousType: z.string().max(100).optional(),
      }),
    )
    .min(1)
    .max(60),
});
export type VoiceBatch = z.infer<typeof voiceBatch>;
export function voiceMatches(name: string, people: Person[]) {
  const key = normalizeName(name);
  return people.filter((p) =>
    [p.name, ...p.aliases].some((n) => {
      const other = normalizeName(n);
      return (
        key &&
        other &&
        (other === key ||
          other.startsWith(key + " ") ||
          key.startsWith(other + " "))
      );
    }),
  );
}

export function sameCouple(a: FamilyLink, b: FamilyLink) {
  return (
    coupleKey(a.fromId, a.toId) === coupleKey(b.fromId, b.toId) &&
    !!coupleType(a.type) &&
    !!coupleType(b.type)
  );
}

export function voiceChange(
  relationships: Relationship[],
  link: VoiceBatch["links"][number],
) {
  const current =
    coupleType(link.type) && relationships.find((r) => sameCouple(r, link));
  return current ? { ...link, previousType: current.type } : link;
}

// Replace a couple in the disposable draft, leaving the saved tree untouched.
export function previewLinks(
  relationships: Relationship[],
  links: VoiceBatch["links"],
) {
  const updates = new Set(
    links
      .filter((l) => coupleType(l.type))
      .map((l) => coupleKey(l.fromId, l.toId)),
  );
  return [
    ...relationships.filter(
      (r) => !updates.has(coupleKey(r.fromId, r.toId)) || !coupleType(r.type),
    ),
    ...links.map((link, i) => ({
      ...link,
      id: "preview-" + (relationships.length + i),
      claimId: "",
    })),
  ];
}

// The preview and the transaction validate exactly the same ordered batch.
export function checkVoiceBatch(
  people: Person[],
  relationships: Relationship[],
  batch: VoiceBatch,
) {
  const known = new Set(people.map((p) => p.id));
  const all = [...people];
  for (const p of batch.people) {
    if (known.has(p.id) || !normalizeName(p.name))
      return "Revisa los nombres de las personas nuevas.";
    if (!p.allowDuplicate && voiceMatches(p.name, all).length)
      return (
        "Ya hay una ficha parecida a " +
        p.name +
        ". Elige su ficha o confirma que es otra persona."
      );
    known.add(p.id);
    all.push({ ...p, aliases: [], candidateIds: [] });
  }
  const graph = uniqueFamilyLinks(relationships);
  const couples = new Set<string>();
  const sorted = [...batch.links].sort(
    (a, b) =>
      Number(a.type.startsWith("herman")) - Number(b.type.startsWith("herman")),
  );
  for (const link of sorted) {
    if (!known.has(link.fromId) || !known.has(link.toId))
      return "Hay una ficha que ya no está disponible. Revisa las personas.";
    const error = familyLinkError(graph, link);
    if (error) return error;
    const status = coupleType(link.type);
    if (status) {
      const key = coupleKey(link.fromId, link.toId);
      if (couples.has(key)) return "Elige un único estado para cada pareja.";
      couples.add(key);
      const index = graph.findIndex((r) => sameCouple(r, link));
      const current = graph[index];
      if (current?.type !== link.previousType)
        return "El estado de la relación ha cambiado. Actualiza el árbol y revisa el dictado.";
      if (current && coupleType(current.type) === status)
        return "Este estado de pareja ya está registrado. Desmarca el vínculo para continuar.";
      if (current) graph.splice(index, 1);
    } else if (
      graph.some(
        (r) => relationshipIdentityKey(r) === relationshipIdentityKey(link),
      )
    ) {
      return "Uno de los vínculos ya existe o está repetido. Desmárcalo para continuar.";
    }
    const role = link.type;
    if (!status && !familyVariant(role)) {
      const child = role === "hijo" || role === "hija";
      const restrictions = manualRelativeRestrictions(
        all,
        graph,
        child ? link.fromId : link.toId,
      );
      const field = child ? "progenitor" : role;
      const reason = restrictions[field as keyof typeof restrictions];
      if (reason) return reason;
    }
    graph.push({ ...link, id: "preview-" + graph.length, claimId: "" });
  }
  const reached = new Set(people.map((p) => p.id));
  for (let i = 0; i < batch.people.length; i++)
    for (const { fromId, toId } of batch.links) {
      if (reached.has(fromId)) reached.add(toId);
      if (reached.has(toId)) reached.add(fromId);
    }
  if (batch.people.some((p) => !reached.has(p.id)))
    return "Conecta cada persona nueva con alguien del árbol o desmarca ese vínculo.";
  return null;
}

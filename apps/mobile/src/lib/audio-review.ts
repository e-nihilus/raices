import { normalizeName, type Claim, type Conversation } from "@raices/shared";
import { verifiedQuotes } from "./review-quotes";
import { effectiveVoice, voiceMap } from "./speaker-review";

type Memory = Pick<Conversation, "claims"> & Partial<Conversation>;
const hesitation =
  /\b(?:creo que|me parece que|tal vez|quiza[s]?|puede que|a lo mejor|no (?:estoy segur[oa]|se si|recuerdo si|recuerdo bien)|si mal no recuerdo|probablemente|posiblemente|inaudible|ininteligible)\b/;
const personal =
  /\b(?:mi|mis|nuestro|nuestra|yo|naci|vivi|trabaje|estudie|emigre|me case|me mude)\b/;

// Pending means the family hasn't certified the statement. A direct, traceable
// testimony can stay in the archive without generating a confirmation task.
export function audioReview(memory: Memory) {
  const segments = new Map(memory.segments?.map((s) => [s.id, s]));
  const voices = voiceMap({ speakers: memory.speakers });
  const reasons = new Map<string, string>();
  const voiceSegments = new Set<string>();
  const identities = new Set(memory.pendingPeople?.map((p) => p.id));
  const links = new Set(
    memory.pendingLinks
      ?.filter((r) => !identities.has(r.fromId) && !identities.has(r.toId))
      .map((r) => r.claimId),
  );
  const eventReasons = new Map<string, string>();
  for (const event of memory.events ?? []) {
    const reason =
      event.certainty === "contradictory"
        ? "Hay versiones diferentes del acontecimiento."
        : event.certainty === "inferred"
          ? "El acontecimiento se dedujo del relato."
          : event.certainty === "approximate"
            ? "La fecha o el dato son aproximados."
            : null;
    if (reason) for (const id of event.claimIds) eventReasons.set(id, reason);
  }
  function reasonFor(c: Claim) {
    const e = c.evidence;
    if (c.blockReason) return c.blockReason;
    if (c.certainty === "contradictory" || e?.review === "contradictory")
      return "Hay versiones diferentes de este dato.";
    if (c.certainty === "confirmed") return;
    if (links.has(c.id)) return "Falta resolver el parentesco.";
    if (e?.stale) return "El texto cambió después del análisis.";
    if (e?.annotated && e.review === "pending")
      return "La familia dejó la fuente pendiente de revisión.";
    if (e?.reasoning === "hypothesis")
      return "La interpretación es una hipótesis.";
    if (c.certainty === "inferred" || e?.reasoning === "inferred")
      return "La interpretación se dedujo del relato.";
    if (c.certainty === "approximate") return "El dato es aproximado.";
    const event = eventReasons.get(c.id);
    if (event) return event;
    const segment = segments.get(c.segmentId);
    const warning = verifiedQuotes(c, segment).warning;
    if (warning) return warning;
    const quote = normalizeName(c.quote);
    if (
      !c.statement.trim() ||
      /[¿?]/.test(c.quote) ||
      hesitation.test(quote) ||
      hesitation.test(normalizeName(c.statement))
    )
      return "El relato expresa dudas o deja la respuesta abierta.";
    const years = c.statement.match(/\b[12]\d{3}\b/g) ?? [];
    if (years.some((y) => !c.quote.includes(y)))
      return "El año interpretado no aparece en la cita.";
    if (segment && personal.test(quote) && !effectiveVoice(segment, voices)) {
      if (!segment.speaker && !segment.voiceOverride)
        return "Falta saber quién habla en primera persona.";
      voiceSegments.add(segment.id);
    }
  }
  for (const claim of memory.claims) {
    const reason = reasonFor(claim);
    if (reason) reasons.set(claim.id, reason);
  }
  return { reasons, voiceSegments };
}

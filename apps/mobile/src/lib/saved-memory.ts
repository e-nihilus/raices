import { audioReview } from "./audio-review";
import {
  certaintyLabels,
  normalizeName,
  type Conversation,
  type Person,
} from "@raices/shared";
import { questionPool } from "./daily-question";

export function saveReceipt(
  c: Conversation,
  uploading: boolean,
  localAvailable = true,
) {
  if (c.status === "local") {
    if (!c.audioUri || !localAvailable)
      return {
        title: "No se pudo verificar la copia local",
        detail: "Comprueba el guardado antes de salir.",
        missing: true,
      };
    return {
      title: "Guardada en este dispositivo",
      detail: uploading
        ? "Espera a que termine la subida antes de cerrar la aplicación."
        : "Ya puedes salir. Encontrarás la grabación en Recuerdos.",
    };
  }
  return {
    title:
      c.audioAvailable === false
        ? "Recuerdo recibido"
        : "Audio guardado en el servidor",
    detail:
      c.status === "failed"
        ? "Puedes salir y revisar el fallo en Recuerdos."
        : c.status === "ready"
          ? "El análisis ha terminado. Ya puedes salir."
          : "Puedes salir. Revisa el progreso en Recuerdos.",
  };
}

export function mentionedPeople(
  c: Conversation,
  byId: ReadonlyMap<string, Person>,
) {
  const ids = new Set<string>();
  for (const claim of c.claims) if (claim.personId) ids.add(claim.personId);
  for (const event of c.events) for (const id of event.personIds) ids.add(id);
  for (const link of [...(c.evidenceLinks ?? []), ...(c.pendingLinks ?? [])]) {
    ids.add(link.fromId);
    ids.add(link.toId);
  }
  return [...ids].flatMap((id) => byId.get(id) ?? []);
}

type Doubt = { label: string; section: "people" | "facts"; segment?: string };
// The same uncertainty may appear both as a claim and as the event it supports.
export function openDoubts(c: Conversation) {
  const doubts = new Map<string, Doubt>();
  if (c.status !== "ready") return [];
  for (const p of c.pendingPeople ?? [])
    doubts.set("person/" + p.id, {
      section: "people",
      label: "Persona por identificar · " + p.name,
    });
  const { reasons, voiceSegments } = audioReview(c);
  const knownClaims = new Set(c.claims.map((claim) => claim.id));
  for (const s of c.segments)
    if (voiceSegments.has(s.id)) {
      const label = s.speaker ?? "Voz";
      doubts.set(
        "voice/" + (s.voiceOverride && !s.voiceOverride.inherit ? s.id : label),
        {
          section: "people",
          label: "Identificar a quien habla · " + label,
          segment: s.id,
        },
      );
    }
  for (const claim of c.claims) {
    const certainty =
      claim.evidence?.review === "contradictory"
        ? "contradictory"
        : claim.certainty;
    const reason = reasons.get(claim.id);
    if (!reason) continue;
    const key = JSON.stringify([
      "claim",
      claim.personId,
      normalizeName(claim.statement),
    ]);
    doubts.set(key, {
      section: "facts",
      label:
        (certainty === "pending" ? reason : certaintyLabels[certainty]) +
        " · " +
        claim.statement,
      segment: claim.segmentId,
    });
  }
  for (const event of c.events) {
    if (
      event.certainty === "confirmed" ||
      event.claimIds.some((id) => knownClaims.has(id))
    )
      continue;
    const key = JSON.stringify([
      "event",
      [...event.personIds].sort(),
      normalizeName(event.description),
      event.year,
      event.place,
    ]);
    doubts.set(key, {
      section: "facts",
      label: certaintyLabels[event.certainty] + " · " + event.description,
    });
  }
  return [...doubts.values()];
}

export function savedResults(
  c: Conversation,
  byId: ReadonlyMap<string, Person>,
) {
  const people = mentionedPeople(c, byId);
  const doubts = openDoubts(c).map((row) => row.label);
  const questions = questionPool({ people, conversations: [c] }, 0)
    .filter((prompt) => prompt.id !== "childhood")
    .map((prompt) => prompt.text);
  if (!questions.length) {
    if (doubts.length)
      questions.push("¿Quién podría ayudarnos a contrastar estos datos?");
    else if (people.length)
      questions.push(`¿Qué otra historia recuerdas sobre ${people[0].name}?`);
    else if (c.summary.trim() || c.segments.length)
      questions.push(`¿Qué más recuerdas de «${c.title}»?`);
  }
  const moments = c.highlights?.length
    ? c.highlights
    : c.bookmarks.map((start) => ({ start, title: "Momento marcado" }));
  return { people, doubts, questions, moments };
}

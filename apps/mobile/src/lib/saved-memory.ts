import {
  certaintyLabels,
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

export function savedResults(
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
  const people = [...ids].flatMap((id) => byId.get(id) ?? []);
  const doubts = new Set<string>();
  for (const person of c.pendingPeople ?? [])
    doubts.add("Persona por identificar · " + person.name);
  for (const claim of c.claims) {
    const certainty =
      claim.evidence?.review === "contradictory"
        ? "contradictory"
        : claim.certainty;
    if (certainty !== "confirmed")
      doubts.add(certaintyLabels[certainty] + " · " + claim.statement);
  }
  for (const event of c.events) {
    if (event.certainty !== "confirmed")
      doubts.add(certaintyLabels[event.certainty] + " · " + event.description);
  }
  const questions = questionPool({ people, conversations: [c] }, 0)
    .filter((prompt) => prompt.id !== "childhood")
    .map((prompt) => prompt.text);
  if (!questions.length) {
    if (doubts.size)
      questions.push("¿Quién podría ayudarnos a contrastar estos datos?");
    else if (people.length)
      questions.push(`¿Qué otra historia recuerdas sobre ${people[0].name}?`);
    else if (c.summary.trim() || c.segments.length)
      questions.push(`¿Qué más recuerdas de «${c.title}»?`);
  }
  const moments = c.highlights?.length
    ? c.highlights
    : c.bookmarks.map((start) => ({ start, title: "Momento marcado" }));
  return { people, doubts: [...doubts], questions, moments };
}

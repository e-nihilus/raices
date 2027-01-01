import { formatTime, type Library } from "@raices/shared";
import { sourceNote, type ArchiveResponse } from "./archive-responses";

export type ArchiveHistory = {
  automatic: boolean;
  entries: { text: string; at: string; saved: boolean }[];
};
export function readArchiveHistory(raw: string | null): ArchiveHistory {
  if (raw === null) return { automatic: false, entries: [] };
  const data = JSON.parse(raw);
  if (typeof data?.automatic !== "boolean" || !Array.isArray(data.entries))
    throw Error("Historial inválido");
  const seen = new Set<string>();
  const entries = data.entries.map((row: ArchiveHistory["entries"][number]) => {
    if (
      typeof row?.text !== "string" ||
      !row.text.trim() ||
      seen.has(row.text) ||
      typeof row.at !== "string" ||
      !Number.isFinite(Date.parse(row.at)) ||
      typeof row.saved !== "boolean"
    )
      throw Error("Consulta inválida");
    seen.add(row.text);
    return { text: row.text, at: row.at, saved: row.saved };
  });
  return { automatic: data.automatic, entries };
}

export function remember(
  history: ArchiveHistory,
  input: string,
  manual = false,
  at = new Date().toISOString(),
) {
  const text = input.trim();
  if (!text || (!manual && !history.automatic)) return history;
  const previous = history.entries.find((e) => e.text === text);
  const entries = [
    { text, at, saved: manual || !!previous?.saved },
    ...history.entries.filter((e) => e.text !== text),
  ];
  let recent = 0;
  return {
    ...history,
    entries: entries.filter((e) => e.saved || ++recent <= 50),
  };
}

export function unanswered(a: ArchiveResponse) {
  return !a.supported && !a.choices && !a.tree?.relatives.length;
}

// The caller recomputes the answer on every permission check. Never
// substitute a subset of the sources for the evidence of a complete answer.
export function answerCopy(data: Library, a: ArchiveResponse) {
  if (!a.supported || !a.sources.length || a.choices || a.tree || a.versions)
    return;
  const lines = [a.text, "", "Fuentes"];
  for (const s of a.sources) {
    const item = s.document
      ? data.documents?.find((d) => d.id === s.id)
      : data.conversations.find((c) => c.id === s.id);
    if (
      !item ||
      item.status !== "ready" ||
      item.media?.policy !== "include" ||
      !s.quote.trim()
    )
      return;
    let location = "Documento";
    if ("segments" in item) {
      const segment = item.segments.find((seg) => seg.id === s.segment);
      if (!segment || !(segment.originalText ?? segment.text).includes(s.quote))
        return;
      location = "Testimonio · " + formatTime(segment.start);
    } else {
      const claim = item.claims.find((c) => c.id === s.citation);
      if (
        !claim ||
        (claim.originalQuote ?? claim.quote) !== s.quote ||
        !(item.originalText ?? item.text).includes(s.quote)
      )
        return;
    }
    lines.push("", item.title + " · " + location, "«" + s.quote + "»");
    const note = sourceNote(s);
    if (note) lines.push(note);
    if (s.revised) lines.push("Cita original con revisiones posteriores.");
  }
  return lines.join("\n");
}

import { photo, profilePieces, type Library } from "@raices/shared";
import { effectiveVoice, voiceMap } from "./speaker-review";
import { displayDate, type TimelineEntry } from "./timeline";

export function profileMedia(data: Library, id: string) {
  const pieces = profilePieces(data, id);
  const picture = pieces.find(
    (item) =>
      photo(item) &&
      item.media?.subjects.length === 1 &&
      "kind" in item &&
      /^(foto|fotografía antigua|fotografía)$/i.test(item.kind),
  );
  for (const item of pieces) {
    if (!("segments" in item) || item.demo || item.audioAvailable === false)
      continue;
    const voices = voiceMap(item);
    const segment = item.segments.find((s) => effectiveVoice(s, voices) === id);
    if (segment) return { picture, voice: { item, segment } };
  }
  return { picture };
}

export function profileDates(entries: TimelineEntry[], birthday?: string) {
  return (["birth", "death"] as const).flatMap((fact) => {
    const dates = entries.filter((entry) => entry.fact === fact);
    const saved = fact === "birth" ? birthday : undefined;
    if (!saved && !dates.length) return [];
    const entry =
      dates.find((e) => e.certainty === "confirmed" && !e.conflict) ?? dates[0];
    const different =
      !!saved &&
      dates.some(
        (e) =>
          e.year !== Number(saved.slice(0, 4)) ||
          (e.month && e.month !== Number(saved.slice(5, 7))) ||
          (e.day && e.day !== Number(saved.slice(8))),
      );
    const conflict =
      different || dates.some((e) => e.conflict || e.alternatives.length > 0);
    const date = saved
      ? saved.split("-").reverse().join("/")
      : displayDate(entry);
    const review =
      conflict ||
      entry?.citations.some((c) => c.revised) ||
      entry?.certainty === "pending" ||
      (!!saved && !!entry && entry.certainty !== "confirmed");
    return [
      {
        fact,
        entry,
        label: [
          fact === "birth" ? "Nacimiento" : "Fallecimiento",
          date,
          review && "Por revisar",
        ]
          .filter(Boolean)
          .join(" · "),
        conflict,
      },
    ];
  });
}

// Keep accents and punctuation. They matter in proper names and dates.
const clean = (s: string) =>
  s.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("es");
function distance(a: string, b: string) {
  const source = Array.from(a),
    target = Array.from(b);
  let row = Array.from({ length: target.length + 1 }, (_, i) => i);
  for (const letter of source) {
    const next = [row[0] + 1];
    for (let j = 0; j < target.length; j++)
      next.push(
        Math.min(
          row[j + 1] + 1,
          next[j] + 1,
          row[j] + Number(letter !== target[j]),
        ),
      );
    row = next;
  }
  return row[target.length];
}
export type ManuscriptLine = {
  reference: string;
  current: string;
  specialist: string;
  names: string[];
  dates: string[];
};
function contains(line: string, term: string) {
  return new RegExp(
    "(^|[^\\p{L}\\p{N}])" +
      clean(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
      "(?=$|[^\\p{L}\\p{N}])",
    "u",
  ).test(clean(line));
}
export function compareManuscript(lines: ManuscriptLine[]) {
  if (!lines.length) throw Error("Falta la transcripción humana.");
  for (const line of lines) {
    if (
      !clean(line.reference) ||
      [line.reference, line.current, line.specialist].some(
        (s) => s.length > 1000,
      )
    )
      throw Error("Revisa la referencia. Máximo de 1000 caracteres por línea.");
    if (
      [...line.names, ...line.dates].some(
        (t) => !clean(t) || !contains(line.reference, t),
      )
    )
      throw Error(
        "Cada nombre y fecha debe aparecer literalmente en la referencia.",
      );
  }
  function score(field: "current" | "specialist") {
    let errors = 0,
      characters = 0,
      names = 0,
      dates = 0,
      wrongNames = 0,
      wrongDates = 0;
    const doubts = lines.flatMap((line, index) => {
      const reference = clean(line.reference),
        reading = clean(line[field]);
      const missingNames = line.names.filter((n) => !contains(reading, n));
      const missingDates = line.dates.filter((n) => !contains(reading, n));
      names += line.names.length;
      dates += line.dates.length;
      wrongNames += missingNames.length;
      wrongDates += missingDates.length;
      characters += Array.from(reference).length;
      const edits = distance(reference, reading);
      errors += edits;
      return edits
        ? [{ line: index + 1, missingNames, missingDates, edits }]
        : [];
    });
    return {
      errors,
      characters,
      rate: errors / characters,
      wrongNames,
      names,
      wrongDates,
      dates,
      doubts,
    };
  }
  return { current: score("current"), specialist: score("specialist") };
}
export function reviewSavings(
  minutes: number,
  alternative: number,
  hourly: number,
  fee: number,
) {
  if (
    [minutes, alternative, hourly, fee].some(
      (n) => !Number.isFinite(n) || n < 0,
    )
  )
    throw Error("Revisa los tiempos y costes.");
  return ((minutes - alternative) * hourly) / 60 - fee;
}

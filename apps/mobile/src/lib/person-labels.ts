import { normalizeName, validBirthday, type Library } from "@raices/shared";

// Only an unambiguous birth can qualify a name. Never substitute the year
// or place of an unrelated family event for missing birth details.
export function homonymLabels(
  data: Library,
  duplicates: Set<string>,
  kinship: ReadonlyMap<string, string>,
) {
  const people = data.people.filter((p) => duplicates.has(p.name));
  const births = new Map(
    people.map((p) => [
      p.id,
      { years: new Set<number>(), places: new Map<string, string>() },
    ]),
  );
  for (const item of [...data.conversations, ...(data.documents ?? [])]) {
    if (item.status !== "ready") continue;
    for (const event of item.events ?? []) {
      if (event.personIds.length !== 1 || event.certainty !== "confirmed")
        continue;
      const birth = births.get(event.personIds[0]);
      if (
        !birth ||
        !/^(nacimiento|nacio|birth)$/.test(normalizeName(event.type))
      )
        continue;
      if (
        event.year &&
        Number.isInteger(event.year) &&
        event.year > 0 &&
        event.year <= new Date().getFullYear()
      )
        birth.years.add(event.year);
      const place = event.place?.trim();
      if (place) birth.places.set(normalizeName(place), place);
    }
  }
  const labels = new Map<string, string>();
  const groups = new Map<string, Set<string>>();
  for (const p of people) {
    const birth = births.get(p.id)!;
    const birthday = data.birthdays?.[p.id];
    const year =
      birthday && validBirthday(birthday)
        ? birthday.slice(0, 4)
        : birth.years.size === 1
          ? [...birth.years][0]
          : undefined;
    const place =
      birth.places.size === 1 ? [...birth.places.values()][0] : undefined;
    const details = [kinship.get(p.id), year, ...p.aliases, place].filter(
      Boolean,
    );
    const label = [p.name, ...details].join(" · ");
    labels.set(p.id, label);
    // Reordering the same aliases is not a meaningful distinction.
    const key = JSON.stringify([
      normalizeName(p.name),
      ...details.map((v) => normalizeName(String(v))).sort(),
    ]);
    const group = groups.get(key) ?? new Set<string>();
    group.add(p.id);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    if (group.size < 2) continue;
    const ids = [...group];
    let length = 6;
    while (new Set(ids.map((id) => id.slice(-length))).size < ids.length)
      length++;
    for (const id of ids)
      labels.set(id, labels.get(id) + " · " + id.slice(-length));
  }
  return labels;
}

import { directKind, parentChildEdge, type Library } from "@raices/shared";
export type Prompt = { id: string; text: string };
export function questionPool(data: Library, day: number) {
  const names = new Map(data.people.map((p) => [p.id, p.name]));
  const identity = new Map<string, string>(),
    dates = new Map<string, string>(),
    places = new Map<string, string>(),
    family = new Map<string, string>(),
    general = new Map<string, string>();
  const links = data.relationships ?? [];
  const docs = data.documents ?? [];
  for (const item of [...data.conversations, ...docs]) {
    if (item.status !== "ready") continue;
    const audio = "segments" in item;
    for (const p of (audio ? item.pendingPeople : item.people) ?? [])
      if (!names.has(p.id))
        identity.set(
          "who/" + p.id,
          `¿Quién es ${p.name} y qué recuerdas de esa persona?`,
        );
    for (const event of item.events) {
      if (
        event.certainty === "contradictory" ||
        item.claims.some(
          (c) =>
            event.claimIds.includes(c.id) &&
            (c.certainty === "contradictory" ||
              c.evidence?.review === "contradictory"),
        )
      )
        continue;
      const title = event.description.trim();
      if (!title) continue;
      if (!event.year)
        dates.set(
          "date/" + item.id + "/" + event.id,
          `En «${item.title}» se menciona «${title}». ¿En qué año ocurrió?`,
        );
      if (!event.place?.trim())
        places.set(
          "place/" + item.id + "/" + event.id,
          `En «${item.title}» se menciona «${title}». ¿Dónde ocurrió?`,
        );
    }
    const people = new Map(names);
    for (const p of (audio ? item.pendingPeople : item.people) ?? [])
      people.set(p.id, p.name);
    const pending = audio
      ? (item.pendingLinks ?? [])
      : item.relationships.filter((r) =>
          item.claims.some(
            (c) =>
              c.id === r.claimId &&
              c.certainty !== "confirmed" &&
              c.certainty !== "contradictory" &&
              c.evidence?.review !== "contradictory",
          ),
        );
    for (const r of pending) {
      const a = people.get(r.fromId),
        b = people.get(r.toId);
      if (a && b && a !== b)
        family.set(
          "link/" + [r.fromId, r.toId].sort().join("/"),
          `¿Qué relación había entre ${a} y ${b}? ¿Cómo lo sabes?`,
        );
    }
  }
  const parents = new Map<string, Set<string>>();
  for (const r of links) {
    const pair = parentChildEdge(r.fromId, r.toId, r.type);
    if (!pair) continue;
    if (!parents.has(pair[1])) parents.set(pair[1], new Set());
    parents.get(pair[1])!.add(pair[0]);
  }
  for (const [id, p] of parents)
    if (p.size === 1 && names.has(id))
      general.set(
        "parent/" + id,
        `¿Qué más recuerdas sobre la familia de origen de ${names.get(id)}?`,
      );
  for (const r of links)
    if (
      directKind(r.type) === "sibling" &&
      names.has(r.fromId) &&
      names.has(r.toId) &&
      ![...(parents.get(r.fromId) ?? [])].some((id) =>
        parents.get(r.toId)?.has(id),
      )
    )
      general.set(
        "siblings/" + [r.fromId, r.toId].sort().join("/"),
        `¿Qué sabes de los progenitores de ${names.get(r.fromId)} y ${names.get(r.toId)}?`,
      );
  // Alternate kinds of missing facts, then offer broader questions.
  const groups = [identity, dates, places, family].filter((g) => g.size);
  const rotate = <T>(values: T[], offset: number) =>
    values.length
      ? [
          ...values.slice(offset % values.length),
          ...values.slice(0, offset % values.length),
        ]
      : [];
  const result: Prompt[] = [];
  for (const group of [...rotate(groups, day), general]) {
    for (const [id, text] of rotate(
      [...group].sort(([a], [b]) => a.localeCompare(b)),
      Math.floor(day / Math.max(1, groups.length)),
    ))
      result.push({ id, text });
  }
  if (!result.length)
    result.push({
      id: "childhood",
      text: "¿Cómo era una tarde cualquiera en tu barrio de la infancia?",
    });
  return result;
}
export function nextPrompt(pool: Prompt[], skipped: string[]) {
  const hidden = new Set(skipped);
  return pool.find((p) => !hidden.has(p.id));
}
export function dailyQuestion(data: Library, day: number) {
  return questionPool(data, day)[0].text;
}

import { nickname, normalizeName, type Person } from "./index.ts";

export type AliasInfo = {
  origin: "manual" | "audio" | "document" | "merge" | "rename" | "unknown";
  confirmed?: boolean;
  sourceId?: string;
};

export function aliasConcern(person: Person, index: number, people: Person[]) {
  const alias = normalizeName(person.aliases[index]);
  if (person.aliasInfo?.[index]?.confirmed) return;
  const name = normalizeName(person.name);
  if (
    alias === name ||
    person.aliases.some((a, i) => i !== index && normalizeName(a) === alias)
  )
    return "Este alias está repetido en la ficha.";
  const other = people.find(
    (p) =>
      p.id !== person.id &&
      [p.name, ...p.aliases].some((n) => {
        const normalized = normalizeName(n);
        return (
          normalized === alias ||
          (normalized.split(" ")[0] === alias && name.split(" ")[0] !== alias)
        );
      }),
  );
  if (other) return "También coincide con la ficha de " + other.name + ".";
  if (person.aliasInfo?.[index]?.origin === "rename") return;
  const first = alias.split(" ")[0];
  if (!name.split(" ").includes(first) && !nickname(alias, name))
    return "No se reconoce como variante del nombre. ¿Es un apodo de esta persona?";
}

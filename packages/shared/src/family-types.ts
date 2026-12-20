import { normalizeName } from "./index.ts";

export const relativeTypes = [
  "padre",
  "madre",
  "hijo",
  "hija",
  "pareja",
  "expareja",
  "hermano",
  "hermana",
  "medio hermano",
  "media hermana",
  "padre adoptivo",
  "madre adoptiva",
  "hijo adoptivo",
  "hija adoptiva",
] as const;
export function familyVariant(type: string) {
  const role = normalizeName(type)
    .replace(/[_-]+/g, " ")
    .replace(/^(?:es |su )+/, "")
    .replace(/ (?:de|of)$/, "");
  if (
    /^(ex ?(pareja|conyuge|marido|mujer|espos[oa]|partner|spouse)|pareja anterior|antigua pareja|former partner|separacion|separad[oa]s?|divorcio|divorciad[oa]s?)$/.test(
      role,
    )
  )
    return "former";
  if (
    /^(medi[oa] herman[oa]|herman[oa] de (madre|padre)|half (brother|sister|sibling))$/.test(
      role,
    )
  )
    return "half";
  if (
    /^(padre adoptivo|madre adoptiva|progenitor adoptivo|adoptive (father|mother|parent))$/.test(
      role,
    )
  )
    return "adoptiveParent";
  if (/^(hijo adoptivo|hija adoptiva|adopted (son|daughter|child))$/.test(role))
    return "adoptedChild";
  return null;
}
// Do not reduce an explicit qualifier to a current partnership or full sibling link.
export function explicitVariant(type: string, quote: string) {
  const variant = familyVariant(type);
  const text = normalizeName(quote);
  const former =
    /\b(ex[ -]?(pareja|conyuge|marido|mujer|espos[oa]|partner|spouse)|pareja anterior|antigua pareja|former partner)\b/.test(
      text,
    );
  const half =
    /\b(medi[oa]s? herman[oa]s?|herman[oa]s? de (madre|padre)|half[ -](brother|sister|sibling))\b/.test(
      text,
    );
  if (variant === "former") return former;
  if (variant === "half") return half;
  const role = normalizeName(type);
  if (former && /^(pareja|conyuge|espos[oa]|partner|spouse)\b/.test(role))
    return false;
  if (half && /^(herman[oa]|sibling|brother|sister)\b/.test(role)) return false;
  if (variant) return /\badop(t|c)/.test(text);
  return true;
}

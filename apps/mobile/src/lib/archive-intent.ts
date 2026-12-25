import { normalizeName } from "@raices/shared";

export const words = (value: string) =>
  normalizeName(value)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export const roles =
  "madre|padre|herman[oa]|ti[oa]|abuel[oa]|prim[oa]|hij[oa]|sobrin[oa]|pareja|espos[oa]";
const kinship = new RegExp(
  `^(?:quien (?:es|era) (?:la |el )?|como se llama (?:la |el )?)?(${roles}) de (.+)$`,
);
const branch =
  /^(?:de que |a que )(rama)(?: familiar)? (?:es|era|pertenece|viene) (.+)$/;
const actions =
  "nacio|murio|fallecio|se caso|se mudo|vivio|trabajo|estudio|emigro";
const event = new RegExp(
  `^(cuando|donde|en que (?:ano|fecha|ciudad|lugar)|cuando y donde) (${actions}) (.+)$`,
);
const timeline =
  /^(?:que (?:acontecimientos|eventos|hechos) (?:hay|conocemos) (?:de|sobre)|que (?:le paso a|ocurrio con)|historia de) (.+)$/;

export function parseQuestion(text: string) {
  const q = words(text).replace(
    /^(de|a) que (?:lado|rama)(?: familiar)? (es|era|pertenece|viene) (?:(?:el|la|mi) (?:tio|tia|abuelo|abuela|primo|prima) )?/,
    "$1 que rama $2 ",
  );
  const byContext = q.match(/^que (?:paso|ocurrio|sucedio) en (.+)$/);
  if (byContext) return { role: "event", subject: byContext[1], context: true };
  const relation = q.match(kinship) ?? q.match(branch);
  if (relation) return { role: relation[1], subject: relation[2] };
  const e = q.match(event);
  if (e) return { role: "event", subject: e[3], action: e[2], focus: e[1] };
  const all = q.match(timeline);
  if (all) return { role: "event", subject: all[1] };
}
export const actionAtStart = new RegExp(`^(${actions})\\b`);

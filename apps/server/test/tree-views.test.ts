import test from "node:test";
import assert from "node:assert/strict";
import { familyGraph } from "@raices/shared";
import {
  initialFilter,
  visibleFamily,
  projectGraph,
  type TreeFilter,
} from "../../mobile/src/lib/tree-views.ts";
import {
  realMapLayout,
  realFamilySegments,
} from "../../mobile/src/components/family-layout.ts";

const people = [
  "me",
  "parent",
  "other",
  "grand",
  "sibling",
  "partner",
  "child",
  "grandchild",
  "isolated",
].map((id) => ({ id, name: id, aliases: [], candidateIds: [] }));
const links = [
  ["parent", "me"],
  ["other", "me"],
  ["grand", "parent"],
  ["grand", "other"],
  ["parent", "sibling"],
  ["me", "partner", "pareja"],
  ["me", "child"],
  ["child", "grandchild"],
].map(([fromId, toId, type = "progenitor"], i) => ({
  fromId,
  toId,
  type,
  id: String(i),
  claimId: "",
}));
const graph = familyGraph(people, links);
function view(filter: Partial<TreeFilter>) {
  return visibleFamily(people, graph, "me", { ...initialFilter, ...filter });
}
test("las vistas siguen la filiación en ambos sentidos y respetan el límite generacional", () => {
  assert.deepEqual(
    view({ scope: "ancestors" }).visible,
    new Set(["me", "parent", "other", "grand"]),
  );
  assert.deepEqual(
    view({ scope: "descendants" }).visible,
    new Set(["me", "child", "grandchild"]),
  );
  assert.deepEqual(
    view({ scope: "ancestors", generations: 1 }).visible,
    new Set(["me", "parent", "other"]),
  );
  assert.equal(view({ scope: "ancestors", generations: 1 }).depth, 2);
  assert.deepEqual(
    view({ generations: 1 }).visible,
    new Set(["me", "parent", "other", "sibling", "partner", "child"]),
  );
});
test("la familia cercana incluye hermanos por progenitor común y excluye generaciones lejanas", () => {
  assert.deepEqual(
    view({ scope: "close" }).visible,
    new Set(["me", "parent", "other", "sibling", "partner", "child"]),
  );
});
test("plegar mantiene el origen, otras familias y las ramas compartidas por otra vía", () => {
  const one = view({ folded: ["parent"] });
  assert.ok(one.visible.has("grand"));
  assert.ok(one.visible.has("isolated"));
  assert.ok(one.visible.has("parent"));
  assert.ok(!one.visible.has("sibling"));
  assert.ok(!view({ folded: ["parent", "other"] }).visible.has("grand"));
  assert.deepEqual(
    view({ folded: ["me"] }).visible,
    new Set(["me", "isolated"]),
  );
});
test("la proyección elimina las líneas ocultas y restaurar recupera el árbol sin mutaciones", () => {
  const before = structuredClone({ people, links, graph });
  const { visible } = view({ folded: ["child"] });
  const projected = projectGraph(graph, visible);
  assert.ok(!projected.parentsByChild.has("grandchild"));
  const { positions } = realMapLayout(
    people.filter((p) => visible.has(p.id)),
    projected,
    true,
  );
  assert.ok(!positions.grandchild);
  assert.ok(realFamilySegments(projected, positions).length);
  assert.deepEqual(view({}).visible, new Set(people.map((p) => p.id)));
  assert.deepEqual({ people, links, graph }, before);
});

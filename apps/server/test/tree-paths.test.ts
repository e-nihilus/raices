import test from "node:test";
import assert from "node:assert/strict";
import { familyGraph } from "@raices/shared";
import {
  realMapLayout,
  realFamilySegments,
} from "../../mobile/src/components/family-layout.ts";
import {
  treePaths,
  siblingPaths,
} from "../../mobile/src/components/tree-paths.ts";
const people = ["uno", "dos", "tres", "cuatro"].map((id) => ({
  id,
  name: id,
  aliases: [],
  candidateIds: [],
}));
function link(fromId: string, toId: string, type: string) {
  return { fromId, toId, type, id: fromId + toId, claimId: "" };
}
test("solo una pareja explícita lleva corazón, también cuando comparte hijos", () => {
  const relations = [
    link("uno", "tres", "madre"),
    link("dos", "tres", "padre"),
    link("uno", "cuatro", "madre"),
    link("dos", "cuatro", "padre"),
  ];
  for (const partner of [false, true]) {
    const graph = familyGraph(
      people,
      partner ? [...relations, link("uno", "dos", "pareja")] : relations,
    );
    const { positions } = realMapLayout(people, graph, true);
    const paths = treePaths(realFamilySegments(graph, positions));
    assert.equal(paths.markers.filter(m=>m.icon==="heart").length, partner ? 1 : 0);
    assert.equal(!!paths.couples, partner);
    assert.match(paths.branches, /Q/);
    assert.doesNotMatch(paths.branches, /NaN/);
  }
});
test("la unión de hermanos sin progenitores se distingue de la descendencia", () => {
  const sibling = link("uno", "dos", "hermano");
  const graph = familyGraph(people, [sibling]);
  const { positions } = realMapLayout(people, graph);
  assert.ok(siblingPaths(graph, positions));
  const parents = familyGraph(people, [
    sibling,
    link("tres", "uno", "madre"),
    link("tres", "dos", "madre"),
  ]);
  assert.equal(
    siblingPaths(parents, realMapLayout(people, parents).positions),
    "",
  );
});

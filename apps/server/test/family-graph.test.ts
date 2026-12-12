import { test } from "node:test";
import assert from "node:assert/strict";
import { familyGraph } from "../../mobile/src/components/family-graph.ts";
import { realMapLayout, realFamilySegments } from "../../mobile/src/components/family-layout.ts";
import type { Person, Relationship } from "@raices/shared";

const people: Person[] = ["father", "mother", "first", "second", "other"].map(
  (id) => ({ id, name: id, aliases: [], candidateIds: [] }),
);
const relation = (
  fromId: string,
  toId: string,
  type: string,
): Relationship => ({
  id: `${fromId}-${toId}-${type}`,
  fromId,
  toId,
  type,
  claimId: "claim",
});

test("dibuja la familia cuando las relaciones están en inglés", () => {
  const graph = familyGraph(people, [
    relation("first", "father", "son"),
    relation("first", "mother", "son"),
    relation("first", "second", "brother"),
  ]);
  assert.deepEqual([...graph.parentsByChild.get("first")!].sort(), [
    "father",
    "mother",
  ]);
  assert.deepEqual([...graph.parentsByChild.get("second")!].sort(), [
    "father",
    "mother",
  ]);
  assert.equal(graph.inferredSiblingParents, true);
});

test("no deduce los padres cuando hay conjuntos contradictorios", () => {
  const graph = familyGraph(people, [
    relation("first", "father", "hijo"),
    relation("second", "other", "hija"),
    relation("first", "second", "hermana"),
  ]);
  assert.deepEqual([...graph.parentsByChild.get("second")!], ["other"]);
  assert.equal(graph.inferredSiblingParents, false);
});

test("conecta la abuela materna con la madre identificada", () => {
  const graph = familyGraph(people, [
    relation("mother", "first", "madre"),
    relation("other", "first", "abuela materna"),
  ]);
  assert.deepEqual([...graph.parentsByChild.get("mother")!], ["other"]);
});

test("no asigna la abuela materna si hay varias madres registradas", () => {
  const graph = familyGraph(people, [
    relation("mother", "first", "madre"),
    relation("father", "first", "madre"),
    relation("other", "first", "abuela materna"),
  ]);
  assert.equal(graph.parentsByChild.has("mother"), false);
  assert.equal(graph.parentsByChild.has("father"), false);
});

test("mantiene juntas dos ramas de hermanos cuando sus miembros son pareja", () => {
  const names = ["Eugenio padre", "María", "Isidro", "Sonsoles", "Eugenio hijo", "Germán", "Sara", "Blanca"];
  const persons = names.map((name) => ({ id: name, name, aliases: [], candidateIds: [] }));
  const graph = familyGraph(persons, [
    relation("Eugenio padre", "Germán", "padre"), relation("María", "Germán", "madre"),
    relation("Germán", "Eugenio hijo", "hermano"),
    relation("Isidro", "Sara", "padre"), relation("Sonsoles", "Sara", "madre"),
    relation("Sara", "Blanca", "hermana"), relation("Sara", "Germán", "novia"),
  ]);
  assert.deepEqual([...graph.parentsByChild.get("Blanca")!].sort(), ["Isidro", "Sonsoles"]);
  assert.deepEqual([...graph.parentsByChild.get("Eugenio hijo")!].sort(), ["Eugenio padre", "María"]);
  const { positions } = realMapLayout(persons, graph);
  const order = ["Eugenio hijo", "Germán", "Sara", "Blanca"].sort((a, b) => positions[a].x - positions[b].x);
  assert.equal(Math.abs(order.indexOf("Germán") - order.indexOf("Eugenio hijo")), 1);
  assert.equal(Math.abs(order.indexOf("Sara") - order.indexOf("Blanca")), 1);
  assert.equal(Math.abs(order.indexOf("Germán") - order.indexOf("Sara")), 1);
  const y = positions.Germán.y;
  const bars = realFamilySegments(graph, positions).filter((s) => s.y1 === s.y2 && s.y1 < y && s.y1 > positions.María.y + 112);
  assert.equal(bars.length, 2);
  const [a, b] = bars.sort((x, z) => x.x1 - z.x1);
  assert.ok(a.x2 < b.x1, "las barras de hermanos no se superponen");
});

test("reconoce parentescos maternos con guiones bajos", () => {
  const graph = familyGraph(people, [relation("mother", "first", "madre"), relation("other", "first", "abuelo_materno")]);
  assert.deepEqual([...graph.parentsByChild.get("mother")!], ["other"]);
});

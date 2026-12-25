import { test } from "node:test";
import assert from "node:assert/strict";
import { familyGraph } from "../../mobile/src/components/family-graph.ts";
import { boundVerticalTranslation, realMapLayout, realFamilySegments } from "../../mobile/src/components/family-layout.ts";
import { manualRelativeRestrictions, type Person, type Relationship } from "@raices/shared";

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
  assert.deepEqual(graph.childrenWithInferredParents, ["second"]);
});

test("no deduce los padres cuando hay conjuntos contradictorios", () => {
  const graph = familyGraph(people, [
    relation("first", "father", "hijo"),
    relation("second", "other", "hija"),
    relation("first", "second", "hermana"),
  ]);
  assert.deepEqual([...graph.parentsByChild.get("second")!], ["other"]);
  assert.equal(graph.inferredSiblingParents, false);
  assert.deepEqual(graph.childrenWithInferredParents, []);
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

test("no coloca al hermano de la madre entre los padres ni cruza su ficha", () => {
  const names = ["Francisco abuelo", "Iluminada", "María", "Francisco hermano", "Eugenio padre", "Germán", "Eugenio hijo"];
  const persons = names.map((name) => ({ id: name, name, aliases: [], candidateIds: [] }));
  const graph = familyGraph(persons, [
    relation("Francisco abuelo", "María", "padre"), relation("Iluminada", "María", "madre"),
    relation("Francisco hermano", "María", "hermano"),
    relation("María", "Germán", "madre"), relation("Eugenio padre", "Germán", "padre"),
    relation("Eugenio hijo", "Germán", "hermano"),
  ]);
  assert.deepEqual([...graph.parentsByChild.get("Francisco hermano")!].sort(), ["Francisco abuelo", "Iluminada"]);
  const { positions } = realMapLayout(persons, graph);
  const row = names.filter((name) => positions[name].y === positions.María.y).sort((a, b) => positions[a].x - positions[b].x);
  assert.equal(Math.abs(row.indexOf("María") - row.indexOf("Eugenio padre")), 1);
  const lines = realFamilySegments(graph, positions);
  for (const segment of lines.filter((item) => item.y1 === item.y2)) {
    for (const point of Object.values(positions)) {
      const crosses = segment.y1 > point.y && segment.y1 < point.y + 112 && segment.x1 < point.x + 70 && segment.x2 > point.x - 70;
      assert.equal(crosses, false, "una línea horizontal atraviesa una ficha");
    }
  }
});

test("lleva la línea de pareja por debajo de una ficha interpuesta", () => {
  const persons = ["a", "b", "middle"].map((id) => ({ id, name: id, aliases: [], candidateIds: [] }));
  const graph = familyGraph(persons, [relation("a", "b", "pareja")]);
  const lines = realFamilySegments(graph, { a: { x: 100, y: 100 }, middle: { x: 300, y: 100 }, b: { x: 500, y: 100 } });
  assert.ok(lines.some((line) => line.y1 === 228 && line.y2 === 228));
  assert.ok(lines.every((line) => line.y1 !== 156 || line.y2 !== 156));
});

test("solo permite padres disponibles y exige un progenitor para añadir hermanos", () => {
  const empty = manualRelativeRestrictions(people, [], "first");
  assert.ok(empty.hermano);
  assert.ok(empty.hermana);
  assert.equal(empty.padre, undefined);
  const one = manualRelativeRestrictions(people, [relation("mother", "first", "madre")], "first");
  assert.ok(one.madre);
  assert.equal(one.padre, undefined);
  assert.equal(one.hermano, undefined);
  const two = manualRelativeRestrictions(people, [relation("mother", "first", "madre"), relation("father", "first", "padre")], "first");
  assert.ok(two.padre && two.madre && two.progenitor);
  const unknown = manualRelativeRestrictions(people, [relation("first", "father", "hijo")], "first");
  assert.ok(unknown.padre && unknown.madre);
  assert.equal(unknown.progenitor, undefined);
});

test("reconoce parentescos maternos con guiones bajos", () => {
  const graph = familyGraph(people, [relation("mother", "first", "madre"), relation("other", "first", "abuelo_materno")]);
  assert.deepEqual([...graph.parentsByChild.get("mother")!], ["other"]);
});

test("permite mover verticalmente un mapa que cabe en su contenedor", () => {
  assert.equal(boundVerticalTranslation(-180, 540, 455), -180);
  assert.equal(boundVerticalTranslation(120, 540, 455), 120);
  assert.equal(boundVerticalTranslation(-1000, 540, 455), -375);
  assert.equal(boundVerticalTranslation(1000, 540, 455), 460);
  assert.equal(boundVerticalTranslation(-1000, 540, 800), -320);
});

test("oculta todos los vínculos de un ciclo antiguo y conserva otras ramas", () => {
  const graph = familyGraph(people, [
    relation("father", "first", "padre"),
    relation("first", "mother", "madre"),
    relation("mother", "father", "madre"),
    relation("other", "second", "padre"),
  ]);
  assert.deepEqual(new Set(graph.inconsistentPeople), new Set(["father", "first", "mother"]));
  assert.deepEqual([...graph.parentsByChild.get("second")!], ["other"]);
  assert.equal(graph.parentsByChild.has("first"), false);
  assert.equal(graph.parentsByChild.has("mother"), false);
  assert.equal(graph.parentsByChild.has("father"), false);
  assert.ok(realMapLayout(people, graph).height < 1000);
});

test("evita representar como pareja a un antepasado y descendiente", () => {
  const graph = familyGraph(people, [relation("father", "first", "padre"), relation("father", "first", "pareja")]);
  assert.equal(graph.partners.length, 0);
  assert.deepEqual(new Set(graph.inconsistentPeople), new Set(["father", "first"]));
});

test("una cadena de hermanos no transmite los padres a la otra rama", () => {
  const links = [
    relation("father", "first", "padre"), relation("first", "second", "hermano"),
    relation("second", "other", "hermana"),
  ];
  for (const input of [links, [...links].reverse()]) {
    const graph = familyGraph(people, input);
    assert.deepEqual([...graph.parentsByChild.get("second")!], ["father"]);
    assert.equal(graph.parentsByChild.has("other"), false);
    const { positions } = realMapLayout(people, graph);
    assert.equal(positions.other.y, positions.first.y);
    assert.ok(positions.father.y < positions.other.y);
  }
});

test("separa barras solapadas aunque dos ramas necesiten el mismo espacio", () => {
  const graph = familyGraph(people, [
    relation("father", "first", "padre"), relation("father", "other", "padre"),
    relation("mother", "second", "madre"),
  ]);
  const segments = realFamilySegments(graph, {
    father: { x: 150, y: 100 }, mother: { x: 450, y: 100 },
    first: { x: 100, y: 340 }, second: { x: 300, y: 340 }, other: { x: 500, y: 340 },
  });
  const bars = segments.filter((s) => s.y1 === s.y2 && s.x2 > s.x1);
  assert.equal(bars.length, 2);
  assert.notEqual(bars[0].y1, bars[1].y1);
});

test("un parentesco compuesto no se acorta a su primera palabra", () => {
  assert.equal(familyGraph(people, [relation("other", "first", "padre de su pareja")]).parentsByChild.size, 0);
});

test("una contradicción entre dos abuelos de la misma rama no elige al primero", () => {
  const links = [
    relation("mother", "first", "madre"), relation("father", "first", "abuelo materno"),
    relation("other", "first", "abuelo materno"),
  ];
  for (const input of [links, [...links].reverse()]) {
    const graph = familyGraph(people, input);
    assert.equal(graph.parentsByChild.has("mother"), false);
    assert.ok(graph.inconsistentPeople.includes("mother"));
  }
});

test("el orden de llegada de parejas y padres no altera la colocación", () => {
  const links = [
    relation("father", "first", "padre"), relation("mother", "first", "madre"),
    relation("mother", "other", "pareja"), relation("first", "second", "hermana"),
  ];
  const layout = (persons: Person[], rs: Relationship[]) => realMapLayout(persons, familyGraph(persons, rs));
  assert.deepEqual(layout(people, links), layout([...people].reverse(), [...links].reverse()));
});

test("una línea que salta una generación rodea las fichas intermedias", () => {
  const graph = familyGraph(people, [relation("father", "first", "padre")]);
  const segments = realFamilySegments(graph, {
    father: { x: 200, y: 100 }, other: { x: 200, y: 340 }, first: { x: 420, y: 580 },
  });
  for (const { x1, x2, y1, y2 } of segments) {
    const crosses = Math.max(x1,x2) > 129 && Math.min(x1,x2) < 271 && Math.max(y1,y2) > 340 && Math.min(y1,y2) < 452;
    assert.equal(crosses, false);
  }
  assert.ok(segments.some((s) => s.x2 === 420 && s.y2 === 580));
});

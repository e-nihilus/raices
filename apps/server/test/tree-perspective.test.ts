import { test } from "node:test";
import assert from "node:assert/strict";
import { familyGraph, type Relationship } from "@raices/shared";
import { kinshipLabels } from "../../mobile/src/components/family-kinship.ts";

function tree(...links: [string, string, string][]) {
  const relations: Relationship[] = links.map(
    ([fromId, toId, type], index) => ({
      fromId,
      toId,
      type,
      id: String(index),
      claimId: String(index),
    }),
  );
  const people = [...new Set(links.flatMap(([a, b]) => [a, b]))].map((id) => ({
    id,
    name: id,
    aliases: [],
    candidateIds: [],
  }));
  const graph = familyGraph(people, relations);
  return (id: string) => kinshipLabels(id, relations, graph);
}

test("cambia la referencia sin heredar etiquetas de la perspectiva anterior", () => {
  const from = tree(
    ["padre", "yo", "padre"],
    ["abuela", "padre", "madre"],
    ["tía", "padre", "hermana"],
    ["tía", "prima", "madre"],
  );
  const initial = from("yo");
  assert.equal(initial.get("tía"), "tía");
  assert.equal(from("padre").get("tía"), "hermana");
  assert.equal(from("padre").get("yo"), "hijo/a");
  assert.equal(from("abuela").get("yo"), "nieto/a");
  assert.equal(from("tía").get("yo"), "sobrino/a");
  assert.deepEqual(from("yo"), initial);
});

test("la afinidad no salta entre familias ni implica filiación", () => {
  const from = tree(
    ["yo", "pareja", "pareja actual"],
    ["madre", "yo", "madre"],
    ["suegra", "pareja", "madre"],
    ["pareja", "hija", "madre"],
    ["otra", "suegra", "hermana"],
  );
  assert.equal(from("yo").get("suegra"), "suegra");
  assert.equal(from("pareja").get("madre"), "suegra");
  assert.equal(from("yo").has("hija"), false);
  assert.equal(from("madre").has("suegra"), false);
  assert.equal(from("yo").has("otra"), false);
  assert.equal(from("suegra").has("madre"), false);
});

test("no deduce suegros de exparejas, parejas ambiguas ni filiaciones incompatibles", () => {
  for (const from of [
    tree(["a", "b", "expareja"], ["c", "b", "madre"]),
    tree(["a", "b", "pareja"], ["a", "d", "pareja"], ["c", "b", "madre"]),
    tree(["a", "b", "pareja"], ["c", "b", "madre"], ["d", "b", "madre"]),
  ])
    assert.equal(from("a").has("c"), false);
});

test("las etiquetas siguen las filiaciones del mapa al cambiar de perspectiva", () => {
  const from = tree(
    ["daniel", "padre", "hermano"],
    ["padre", "germán", "padre"],
    ["maría", "germán", "madre"],
    ["eugenio", "germán", "hermano"],
    ["francisco", "germán", "abuelo materno"],
    ["germán", "sara", "pareja"],
    ["blanca", "sara", "hermana"],
    ["isidro", "sara", "padre"],
    ["sonsoles", "sara", "madre"],
    ["remedios", "sonsoles", "madre"],
    ["mariano", "sara", "abuelo materno"],
  );
  const daniel = from("daniel");
  assert.equal(daniel.get("germán"), "sobrino/a");
  assert.equal(daniel.get("eugenio"), "sobrino");
  const blanca = from("blanca");
  assert.equal(blanca.get("isidro"), "padre");
  assert.equal(blanca.get("sonsoles"), "madre");
  assert.equal(blanca.get("remedios"), "abuela materna");
  assert.equal(blanca.get("mariano"), "abuelo materno");
  assert.equal(blanca.has("francisco"), false);
  assert.equal(from("sara").get("francisco"), "abuelo político");
  assert.equal(from("francisco").get("eugenio"), "nieto");
});

test("no extiende filiaciones por medios hermanos ni abuelos contradictorios", () => {
  const from = tree(
    ["a", "b", "medio hermano"],
    ["madre", "b", "madre"],
    ["abuelo1", "b", "abuelo materno"],
    ["abuelo2", "b", "abuelo materno"],
    ["pareja", "b", "pareja"],
  );
  assert.equal(from("a").has("madre"), false);
  assert.equal(from("pareja").has("abuelo1"), false);
  assert.equal(from("pareja").has("abuelo2"), false);
});

test("distingue hijos compartidos de parejas y reconoce ambas direcciones de afinidad", () => {
  const from = tree(
    ["r", "s", "madre"],
    ["m", "s", "padre"],
    ["s", "a", "madre"],
    ["i", "a", "padre"],
    ["a", "g", "novia"],
    ["g", "a", "novio"],
    ["b", "a", "hermana"],
  );
  assert.equal(from("r").get("m"), "Hijos en común");
  assert.equal(from("r").get("i"), "padre de sus nietos");
  assert.equal(from("i").get("r"), "abuela de sus hijos");
  assert.equal(from("r").get("a"), "nieta");
  assert.equal(from("r").get("g"), "nieto político");
  assert.equal(from("g").get("r"), "abuela política");
  assert.equal(from("s").get("g"), "yerno");
  assert.equal(from("g").get("s"), "suegra");
  assert.equal(from("b").get("g"), "cuñado");
  assert.equal(from("g").get("b"), "cuñada");
});

test("en árboles generados, todas las perspectivas coinciden con el ancestro común", () => {
  // Independent oracle: count steps to the first common ancestor, including
  // disjoint branches and distances outside the supported vocabulary.
  const expected = new Map([
    ["0,0", "Tú"],
    ["1,0", "progenitor/a"],
    ["0,1", "hijo/a"],
    ["2,0", "abuelo/a"],
    ["0,2", "nieto/a"],
    ["3,0", "bisabuelo/a"],
    ["0,3", "bisnieto/a"],
    ["4,0", "tatarabuelo/a"],
    ["0,4", "tataranieto/a"],
    ["1,1", "hermano/a"],
    ["2,1", "tío/a"],
    ["1,2", "sobrino/a"],
    ["2,2", "primo/a"],
    ["3,1", "tío/a abuelo/a"],
    ["1,3", "sobrino/a nieto/a"],
  ]);
  let seed = 937;
  for (let sample = 0; sample < 32; sample++) {
    const paths: string[][] = [];
    const links: [string, string, string][] = [];
    for (let i = 0; i < 20; i++) {
      const id = String(i);
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const parent = i < 2 ? undefined : paths[seed % i];
      paths.push([id, ...(parent ?? [])]);
      if (parent)
        links.push(
          i % 2 ? [parent[0], id, "parent"] : [id, parent[0], "child"],
        );
    }
    const from = tree(...links);
    const reversed = tree(...links.slice().reverse());
    for (const a of paths) {
      const labels = from(a[0]);
      assert.deepEqual(labels, reversed(a[0]));
      for (const b of paths) {
        const common = a.find((id) => b.includes(id));
        const key =
          common === undefined
            ? ""
            : a.indexOf(common) + "," + b.indexOf(common);
        assert.equal(
          labels.get(b[0]),
          expected.get(key),
          `árbol ${sample}, ${a[0]} → ${b[0]} (${key})`,
        );
      }
    }
  }
});

test("no deduce el género de nombres ni de la otra persona de la pareja", () => {
  const from = tree(
    ["a", "b", "madre"],
    ["b", "Sara", "madre"],
    ["Sara", "g", "pareja"],
  );
  assert.equal(from("a").get("Sara"), "nieto/a");
  assert.equal(from("a").get("g"), "nieto/a político/a");
});

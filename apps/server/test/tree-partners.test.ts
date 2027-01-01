import { test } from "node:test";
import assert from "node:assert/strict";
import { familyGraph, type Relationship } from "@raices/shared";
import { realMapLayout } from "../../mobile/src/components/family-layout.ts";
import { kinshipLabels } from "../../mobile/src/components/family-kinship.ts";

function family(...links: [string, string, string][]) {
  const relations: Relationship[] = links.map(([fromId, toId, type], i) => ({
    fromId,
    toId,
    type,
    id: String(i),
    claimId: String(i),
  }));
  const people = [...new Set(links.flatMap(([a, b]) => [a, b]))].map((id) => ({
    id,
    name: id,
    aliases: [],
    candidateIds: [],
  }));
  const graph = familyGraph(people, relations);
  return {
    people,
    graph,
    labels: (id: string) =>
      kinshipLabels(id, relations, graph, { agata: "female", german: "male" }),
  };
}

const branch = family(
  ["agata", "daniel", "pareja"],
  ["daniel", "padre", "hermano"],
  ["carlos", "padre", "hermano"],
  ["pilar", "padre", "madre"],
  ["eugenio", "padre", "padre"],
  ["padre", "german", "padre"],
  ["german", "sara", "pareja"],
  ["blanca", "sara", "hermana"],
  ["isidro", "sara", "padre"],
  ["sonsoles", "sara", "madre"],
  ["isidro", "sonsoles", "pareja"],
  ["remedios", "sonsoles", "madre"],
  ["mariano", "sonsoles", "padre"],
);

test("al centrar las ramas, los suegros no separan a un tío de su pareja", () => {
  for (const compact of [false, true]) {
    const { positions: p } = realMapLayout(
      branch.people,
      branch.graph,
      compact,
    );
    for (const [a, b] of [
      ["agata", "daniel"],
      ["isidro", "sonsoles"],
      ["german", "sara"],
    ]) {
      assert.equal(p[a].y, p[b].y);
      const row = Object.keys(p)
        .filter((id) => p[id].y === p[a].y)
        .sort((a, b) => p[a].x - p[b].x);
      assert.equal(Math.abs(row.indexOf(a) - row.indexOf(b)), 1, row.join(" "));
    }
  }
});

test("la pareja actual de un tío y su sobrino se reconocen en ambas perspectivas", () => {
  assert.equal(branch.labels("german").get("agata"), "tía");
  assert.equal(branch.labels("agata").get("german"), "sobrino");
  assert.equal(branch.labels("daniel").get("agata"), "pareja");
  for (const type of ["tío", "sobrino"]) {
    const direct = family(
      type === "tío" ? ["daniel", "german", type] : ["german", "daniel", type],
      ["agata", "daniel", "pareja"],
    );
    assert.equal(direct.labels("german").get("agata"), "tía");
    assert.equal(direct.labels("agata").get("german"), "sobrino");
  }
});

test("no extiende tíos a exparejas ni a parejas ambiguas", () => {
  for (const { labels } of [
    family(["daniel", "german", "tío"], ["agata", "daniel", "expareja"]),
    family(
      ["padre", "german", "padre"],
      ["daniel", "padre", "hermano"],
      ["agata", "daniel", "pareja"],
      ["otra", "daniel", "pareja"],
    ),
  ]) {
    assert.equal(labels("german").has("agata"), false);
    assert.equal(labels("agata").has("german"), false);
  }
});

test("cada hijo se coloca bajo su rama aunque las otras familias cambien de tamaño", () => {
  for (const shared of [false, true]) {
    const links: [string, string, string][] = [
      ["agata", "daniel", "cónyuge"],
      ["daniel", "padre", "hermano"],
      ["carlos", "padre", "hermano"],
      ["pilar", "padre", "madre"],
      ["eugenio", "padre", "padre"],
      ["padre", "german", "padre"],
      ["madre", "german", "madre"],
      ["padre", "madre", "divorcio"],
      ["hermano", "german", "hermano"],
      ["german", "sara", "pareja"],
      ["francisco", "madre", "hermano"],
      ["abuela", "madre", "madre"],
      ["abuelo", "madre", "padre"],
      ["irene", "daniel", "hija"],
    ];
    if (shared) links.push(["irene", "agata", "hija"]);
    for (const name of ["irene", "ana", "zoe"]) {
      if (name !== "irene") links.push([name, "francisco", "hija"]);
      const { people, graph } = family(...links);
      for (const compact of [false, true]) {
        const { positions: p, width } = realMapLayout(people, graph, compact);
        const center = shared ? (p.daniel.x + p.agata.x) / 2 : p.daniel.x;
        assert.ok(Math.abs(p.irene.x - center) <= 190, JSON.stringify(p));
        assert.ok(p.irene.y > p.daniel.y);
        assert.ok(Math.abs(p.daniel.x - p.agata.x) <= 190);
        if (name !== "irene")
          assert.ok(
            Math.abs(p[name].x - p.francisco.x) <= 190,
            JSON.stringify(p),
          );
        for (const a of people) {
          assert.ok(p[a.id].x >= 71 && p[a.id].x <= width - 71);
          for (const b of people)
            if (a !== b && p[a.id].y === p[b.id].y)
              assert.ok(Math.abs(p[a.id].x - p[b.id].x) >= 150);
        }
      }
    }
  }
});

test("una hija única queda centrada bajo su familia sin cruzar la rama de los suegros", () => {
  const links: [string, string, string][] = [
    ["agata", "daniel", "cónyuge"],
    ["daniel", "padre", "hermano"],
    ["carlos", "padre", "hermano"],
    ["pilar", "padre", "madre"],
    ["eugenio", "padre", "padre"],
    ["padre", "german", "padre"],
    ["madre", "german", "madre"],
    ["padre", "madre", "divorcio"],
    ["hermano", "german", "hermano"],
    ["german", "sara", "pareja"],
    ["francisco", "madre", "hermano"],
    ["abuela", "madre", "madre"],
    ["abuelo", "madre", "padre"],
    ["blanca", "sara", "hermana"],
    ["isidro", "sara", "padre"],
    ["sonsoles", "sara", "madre"],
    ["remedios", "sonsoles", "madre"],
    ["mariano", "sonsoles", "padre"],
    ["irene", "daniel", "hija"],
    ["irene", "agata", "hija"],
  ];
  for (const compact of [false, true]) {
    const { people, graph } = family(...links);
    const { positions: p } = realMapLayout(people, graph, compact);
    const center = (p.daniel.x + p.agata.x) / 2;
    assert.equal(p.irene.x, center, JSON.stringify(p));
    const others = [
      p.blanca.x,
      p.sara.x,
      p.german.x,
      p.hermano.x,
      (p.isidro.x + p.sonsoles.x) / 2,
      (p.padre.x + p.madre.x) / 2,
    ];
    assert.ok(
      others.every((x) => x < center) || others.every((x) => x > center),
    );
  }
});

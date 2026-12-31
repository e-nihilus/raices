import test from "node:test";
import assert from "node:assert/strict";
import { familyGraph } from "@raices/shared";
import { peopleInView } from "../../mobile/src/components/tree-viewport.ts";
import { kinshipLabels } from "../../mobile/src/components/family-kinship.ts";
import {
  NODE_HEIGHT,
  NODE_WIDTH,
  realFamilySegments,
  realMapLayout,
} from "../../mobile/src/components/family-layout.ts";

const view = { x: 0, y: 0, scale: 1, width: 320, height: 480 };
const people = ["a", "b", "c"].map((id) => ({
  id,
  name: id,
  aliases: [],
  candidateIds: [],
}));
const links = ["a", "b"].map((fromId, i) => ({
  id: fromId,
  fromId,
  toId: people[i + 1].id,
  type: "progenitor",
  claimId: "",
}));

test("incluye tarjetas que rozan cada borde con el margen en píxeles de pantalla", () => {
  for (const scale of [0.25, 1, 2]) {
    const camera = { ...view, x: -100, y: 50, scale };
    const positions = {
      a: {
        x: (100 - 96) / scale - NODE_WIDTH / 2,
        y: (-50 - 96) / scale - NODE_HEIGHT,
      },
      b: {
        x: (320 + 100 + 96) / scale + NODE_WIDTH / 2,
        y: (480 - 50 + 96) / scale,
      },
    };
    assert.deepEqual(
      peopleInView(people, positions, camera),
      people.slice(0, 2),
    );
    positions.a.x--;
    positions.b.y++;
    assert.deepEqual(peopleInView(people, positions, camera), []);
  }
});

test("el plegado simulado omite la rama sin eliminar parentescos ni modificar las posiciones", () => {
  const graph = familyGraph(people, links);
  const { positions } = realMapLayout(people, graph);
  const all = { ...view, width: 2000, height: 2000 };
  const folded = { a: positions.a, b: positions.b };
  assert.deepEqual(peopleInView(people, folded, all), people.slice(0, 2));
  assert.match(kinshipLabels("a", links, graph).get("c")!, /niet/);
  assert.match(kinshipLabels("c", links, graph).get("a")!, /abuel/);
  assert.deepEqual(peopleInView(people, positions, all), people);
  assert.deepEqual(positions, realMapLayout(people, graph).positions);
});

test("las líneas pueden atravesar la vista sin ninguna tarjeta visible", () => {
  const graph = familyGraph(people, links);
  const positions = {
    a: { x: 100, y: 0 },
    b: { x: 100, y: 1200 },
    c: { x: 100, y: 1500 },
  };
  const camera = { ...view, y: -300 };
  assert.deepEqual(peopleInView(people, positions, camera), []);
  const segments = realFamilySegments(graph, positions);
  assert(segments.some((s) => s.x1 === 100 && s.y1 < 300 && s.y2 > 300));
  assert.deepEqual(
    peopleInView(people, positions, { ...view, y: -1200 }),
    people.slice(1),
  );
});

test("mil fichas conservan el orden y la intersección exacta al mover, redimensionar y acercar", () => {
  const rows = Array.from({ length: 1000 }, (_, i) => ({ id: String(i) }));
  const points = Object.fromEntries(
    rows.map(({ id }, i) => [
      id,
      { x: (i % 100) * 180, y: Math.floor(i / 100) * 200 },
    ]),
  );
  for (const scale of [0.02, 0.7, 1, 2]) {
    for (const width of [0, 320, 900]) {
      for (const x of [0, -157, -2900, -16780]) {
        const camera = { ...view, scale, width, x, y: -123 };
        const expected = rows.filter(({ id }) => {
          const p = points[id];
          const left = (p.x - NODE_WIDTH / 2) * scale + x;
          const top = p.y * scale + camera.y;
          return (
            width > 0 &&
            left <= width &&
            left + NODE_WIDTH * scale >= 0 &&
            top <= view.height &&
            top + NODE_HEIGHT * scale >= 0
          );
        });
        assert.deepEqual(peopleInView(rows, points, camera, 0), expected);
      }
    }
  }
});

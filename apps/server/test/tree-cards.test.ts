import test from "node:test";
import assert from "node:assert/strict";
import {
  cardAt,
  canDrop,
  moveCard,
  readCards,
} from "../../mobile/src/components/tree-cards.ts";
import { realFamilySegments } from "../../mobile/src/components/family-layout.ts";
import {
  treePaths,
  siblingPaths,
} from "../../mobile/src/components/tree-paths.ts";
import { treeCardsKey } from "../../mobile/src/lib/local-cleanup.ts";
import { privateKey } from "../../mobile/src/lib/vault-format.ts";

test("arrastrar respeta el zoom, el desplazamiento del mapa y sus bordes", () => {
  const positions = { a: { x: 200, y: 90 }, b: { x: 600, y: 130 } };
  const size = { width: 800, height: 550 };
  for (const scale of [0.5, 1, 1.8]) {
    const view = { x: -40, y: 18, scale };
    assert.equal(
      cardAt(positions, view, {
        x: view.x + 200 * scale,
        y: view.y + 124 * scale,
      }),
      "a",
    );
    assert.equal(
      cardAt(positions, view, {
        x: view.x + 400 * scale,
        y: view.y + 124 * scale,
      }),
      undefined,
    );
    assert.deepEqual(
      moveCard(positions.a, { x: 100 * scale, y: 80 * scale }, scale, size),
      { x: 300, y: 170 },
    );
  }
  assert.deepEqual(moveCard(positions.a, { x: -500, y: 900 }, 1, size), {
    x: 83,
    y: 408,
  });
  assert.ok(canDrop(positions, "a", { x: 210, y: 120 }));
  assert.ok(!canDrop(positions, "a", { x: 510, y: 150 }));
});

test("las posiciones se aíslan por cuenta y descartan puntos inválidos", () => {
  assert.ok(privateKey(treeCardsKey("uno")));
  assert.notEqual(treeCardsKey("uno"), treeCardsKey("dos"));
  assert.deepEqual(readCards('{"a":{"x":1,"y":2},"b":{"x":null},"c":false}'), {
    a: { x: 1, y: 2 },
  });
});

test("al mover en vertical siguen visibles pareja, descendencia y hermanos", () => {
  const graph = {
    parentsByChild: new Map([["c", new Set(["a", "b"])]]),
    partners: [["a", "b"] as [string, string]],
    siblings: [["a", "d"] as [string, string]],
    inferredSiblingParents: false,
    inconsistentPeople: [],
  };
  const positions = {
    a: { x: 100, y: 300 },
    b: { x: 460, y: 100 },
    c: { x: 600, y: 410 },
    d: { x: 100, y: 110 },
  };
  const paths = treePaths(realFamilySegments(graph, positions, new Set(["a"])));
  assert.deepEqual(paths.markers, [{ icon: "heart", x: 280, y: 256 }]);
  assert.ok(paths.couples);
  assert.match(paths.branches, /280,256 L600,466/);
  assert.ok(siblingPaths(graph, positions));
});

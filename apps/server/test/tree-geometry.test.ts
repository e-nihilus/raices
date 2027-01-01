import assert from "node:assert/strict";
import test from "node:test";
import {
  NODE_HEIGHT,
  NODE_WIDTH,
} from "../../mobile/src/components/family-layout.ts";
import {
  bounded,
  centerTree,
  fitScale,
  fitTree,
  initialTreeView,
  treeBounds,
  zoomAround,
} from "../../mobile/src/components/tree-geometry.ts";

test("el zoom conserva el punto bajo los dedos y permite volver a la posición inicial", () => {
  const view = { x: -40, y: 20, scale: 0.5 };
  const anchor = { x: 150, y: 240 };
  const zoomed = zoomAround(view, 1, anchor);
  assert.deepEqual(zoomed, { x: -230, y: -200, scale: 1 });
  assert.deepEqual(zoomAround(zoomed, view.scale, anchor), view);
});

test("el encuadre incluye las fichas completas y respeta los límites al arrastrar", () => {
  assert.deepEqual(treeBounds({ a: { x: 50, y: 110 }, b: { x: 250, y: 30 } }), {
    left: 50 - NODE_WIDTH / 2,
    right: 250 + NODE_WIDTH / 2,
    top: 30,
    bottom: 110 + NODE_HEIGHT,
  });
  const size = { width: 324, height: 624 };
  assert.equal(fitScale(size, 600, 800), 0.5);
  assert.deepEqual(bounded({ x: 1000, y: -3000, scale: 5 }, size, 600, 800), {
    x: 60,
    y: -1036,
    scale: 2,
  });
  assert.equal(bounded({ x: 1000, y: 0, scale: 0.1 }, size, 600, 800).x, 12);
  assert.equal(
    bounded({ x: 1000, y: 0, scale: 1 }, size, 600, 800, true).x,
    162,
  );
});

test("el inicio compacto, el ajuste completo y el centrado de una ficha conservan sus encuadres", () => {
  const size = { width: 320, height: 640 };
  const bounds = { left: 0, right: 800, top: 0, bottom: 400 };
  const home = { x: 150, y: 80 };
  assert.deepEqual(centerTree(size, home, 0.3), {
    scale: 1,
    x: 10,
    y: 240 - NODE_HEIGHT / 2,
  });
  assert.deepEqual(fitTree(size, bounds), { scale: 0.37, x: 12, y: 246 });
  const initial = initialTreeView(size, bounds, 0.3, true, home);
  assert.equal(initial.scale, 0.66);
  assert.equal(initial.x, 61);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  fullFrame,
  rectangle,
  rectify,
  validFrame,
  type Frame,
} from "../../mobile/src/lib/scan-geometry.ts";

const pixels = () => ({
  width: 11,
  height: 11,
  data: Uint8Array.from({ length: 11 * 11 * 4 }, (_, i) => Math.floor(i / 4)),
});
test("el encuadre completo conserva los píxeles y el recorte inverso no modifica el original", () => {
  const source = pixels();
  assert.deepEqual(rectify(source, fullFrame), pixels());
  const copy = rectify(
    source,
    rectangle({ x: 0.9, y: 0.8 }, { x: 0.2, y: 0.3 }),
  );
  assert.deepEqual([copy.width, copy.height], [8, 6]);
  assert.equal(copy.data[0], 35);
  assert.equal(copy.data.at(-1), 97);
  assert.deepEqual(source, pixels());
});
test("perspectiva proyecta las cuatro esquinas de un trapecio en orden", () => {
  const frame: Frame = [
    { x: 0.2, y: 0 },
    { x: 0.8, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const { data, width, height } = rectify(pixels(), frame);
  assert.deepEqual(
    [
      data[0],
      data[4 * (width - 1)],
      data[4 * width * (height - 1)],
      data.at(-1),
    ],
    [2, 8, 110, 120],
  );
  assert.equal(data[4 * (5 * width + 5)], 46);
});
test("rechaza esquinas cruzadas, fuera de la foto o coincidentes", () => {
  const [a, b, c, d] = fullFrame;
  assert.equal(validFrame([a, c, b, d]), false);
  assert.equal(validFrame([a, b, c, { x: -1, y: 1 }]), false);
  assert.throws(() => rectify(pixels(), [a, b, b, d]), /esquinas/);
});

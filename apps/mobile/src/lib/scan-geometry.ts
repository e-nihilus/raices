export type Point = { x: number; y: number };
export type Frame = [Point, Point, Point, Point];
export const fullFrame: Frame = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

// Points are normalized and clockwise, starting with the top left corner.
export function validFrame(frame: Frame) {
  return frame.every(({ x, y }, i) => {
    const b = frame[(i + 1) % 4],
      c = frame[(i + 2) % 4];
    return (
      x >= 0 &&
      x <= 1 &&
      y >= 0 &&
      y <= 1 &&
      (b.x - x) * (c.y - y) - (b.y - y) * (c.x - x) > 0.002
    );
  });
}

export function rectangle(a: Point, b: Point): Frame {
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y);
  const right = Math.max(a.x, b.x),
    bottom = Math.max(a.y, b.y);
  return [
    { x, y },
    { x: right, y },
    { x: right, y: bottom },
    { x, y: bottom },
  ];
}

export type Pixels = { width: number; height: number; data: Uint8Array };
export function rectify(source: Pixels, frame: Frame): Pixels {
  if (!validFrame(frame))
    throw Error("Marca las esquinas en orden, sin cruzarlas.");
  const [a, b, c, d] = frame.map(({ x, y }) => ({
    x: x * (source.width - 1),
    y: y * (source.height - 1),
  }));
  const length = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
  const width = Math.round(Math.max(length(a, b), length(d, c))) + 1;
  const height = Math.round(Math.max(length(a, d), length(b, c))) + 1;
  if (width < 2 || height < 2) throw Error("Selecciona una zona más grande.");
  // Map the rectangular result back into the source quadrilateral.
  const dx = a.x - b.x + c.x - d.x,
    dy = a.y - b.y + c.y - d.y;
  const det = (b.x - c.x) * (d.y - c.y) - (d.x - c.x) * (b.y - c.y);
  const g = (dx * (d.y - c.y) - dy * (d.x - c.x)) / det;
  const h = (dy * (b.x - c.x) - dx * (b.y - c.y)) / det;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const v = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1),
        z = 1 + g * u + h * v;
      const sx = Math.max(
        0,
        Math.min(
          source.width - 1,
          (a.x * (1 - u - v) + b.x * (1 + g) * u + d.x * (1 + h) * v) / z,
        ),
      );
      const sy = Math.max(
        0,
        Math.min(
          source.height - 1,
          (a.y * (1 - u - v) + b.y * (1 + g) * u + d.y * (1 + h) * v) / z,
        ),
      );
      const ix = Math.floor(sx),
        iy = Math.floor(sy),
        fx = sx - ix,
        fy = sy - iy;
      const top = (iy * source.width + ix) * 4,
        bottom = top + (iy + 1 < source.height ? source.width * 4 : 0);
      const next = ix + 1 < source.width ? 4 : 0;
      for (let k = 0; k < 4; k++) {
        data[(y * width + x) * 4 + k] = Math.round(
          (source.data[top + k] * (1 - fx) + source.data[top + next + k] * fx) *
            (1 - fy) +
            (source.data[bottom + k] * (1 - fx) +
              source.data[bottom + next + k] * fx) *
              fy,
        );
      }
    }
  }
  return { width, height, data };
}

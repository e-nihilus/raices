import { NODE_WIDTH, NODE_HEIGHT } from "./family-layout";
import {
  clamp,
  type Point,
  type MapView,
  type Viewport,
} from "./tree-geometry";

export type Cards = Record<string, Point>;
export function readCards(raw: string | null): Cards {
  const values = JSON.parse(raw ?? "{}");
  return Object.fromEntries(
    Object.entries(values).filter((entry): entry is [string, Point] => {
      const p = entry[1];
      return (
        !!p &&
        typeof p === "object" &&
        "x" in p &&
        "y" in p &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y)
      );
    }),
  );
}

export function cardAt(positions: Cards, view: MapView, point: Point) {
  const x = (point.x - view.x) / view.scale;
  const y = (point.y - view.y) / view.scale;
  return Object.keys(positions)
    .reverse()
    .find((id) => {
      const p = positions[id];
      return (
        Math.abs(x - p.x) <= NODE_WIDTH / 2 &&
        y >= p.y &&
        y <= p.y + NODE_HEIGHT
      );
    });
}

export function placeCard(point: Point, size: Viewport): Point {
  return {
    x: clamp(point.x, NODE_WIDTH / 2 + 12, size.width - NODE_WIDTH / 2 - 12),
    y: clamp(point.y, 30, size.height - NODE_HEIGHT - 30),
  };
}

export function moveCard(
  origin: Point,
  delta: Point,
  scale: number,
  size: Viewport,
) {
  return placeCard(
    { x: origin.x + delta.x / scale, y: origin.y + delta.y / scale },
    size,
  );
}

export function canDrop(positions: Cards, id: string, point: Point) {
  return Object.entries(positions).every(
    ([other, p]) =>
      other === id ||
      Math.abs(point.x - p.x) >= NODE_WIDTH + 4 ||
      Math.abs(point.y - p.y) >= NODE_HEIGHT + 4,
  );
}

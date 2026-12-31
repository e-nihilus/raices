import { NODE_HEIGHT, NODE_WIDTH } from "./family-layout";

type Point = { x: number; y: number };
export type TreeViewport = Point & {
  scale: number;
  width: number;
  height: number;
};

// Keep a screen-space buffer regardless of zoom. Layout x is the horizontal
// center of a card, while y is its top. Missing positions are not drawn.
export function peopleInView<T extends { id: string }>(
  people: readonly T[],
  positions: Record<string, Point>,
  { x, y, scale, width, height }: TreeViewport,
  margin = 96,
) {
  if (width <= 0 || height <= 0 || scale <= 0) return [];
  const left = (-x - margin) / scale - NODE_WIDTH / 2;
  const right = (width - x + margin) / scale + NODE_WIDTH / 2;
  const top = (-y - margin) / scale - NODE_HEIGHT;
  const bottom = (height - y + margin) / scale;
  return people.filter(({ id }) => {
    const point = positions[id];
    return (
      point &&
      point.x >= left &&
      point.x <= right &&
      point.y >= top &&
      point.y <= bottom
    );
  });
}

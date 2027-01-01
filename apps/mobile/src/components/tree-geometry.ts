import {
  NODE_HEIGHT,
  NODE_WIDTH,
  boundVerticalTranslation,
} from "./family-layout";

export const MAX_SCALE = 2;

export type Point = { x: number; y: number };
export type Viewport = { width: number; height: number };
export type MapView = { x: number; y: number; scale: number };

export function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function fitScale(size: Viewport, width: number, height: number) {
  return Math.min((size.width - 24) / width, (size.height - 24) / height);
}

export function bounded(
  view: MapView,
  size: Viewport,
  mapWidth: number,
  mapHeight: number,
  allowEdgeCenter = false,
): MapView {
  const scale = clamp(
    view.scale,
    fitScale(size, mapWidth, mapHeight),
    MAX_SCALE,
  );
  const width = mapWidth * scale;
  const height = mapHeight * scale;
  if (allowEdgeCenter)
    return {
      x: clamp(view.x, size.width / 2 - width, size.width / 2),
      y: clamp(view.y, size.height / 2 - height, size.height / 2),
      scale,
    };
  const x =
    width <= size.width
      ? (size.width - width) / 2
      : clamp(view.x, size.width - width - 60, 60);
  const y = boundVerticalTranslation(view.y, size.height, height);
  return { x, y, scale };
}

export function zoomAround(
  view: MapView,
  nextScale: number,
  anchor: Point,
): MapView {
  const ratio = nextScale / view.scale;
  return {
    scale: nextScale,
    x: anchor.x - (anchor.x - view.x) * ratio,
    y: anchor.y - (anchor.y - view.y) * ratio,
  };
}

export function treeBounds(positions: Record<string, Point>) {
  const points = Object.values(positions);
  const top = Math.min(...points.map((p) => p.y));
  const bottom = Math.max(...points.map((p) => p.y)) + NODE_HEIGHT;
  const left = Math.min(...points.map((p) => p.x)) - NODE_WIDTH / 2;
  const right = Math.max(...points.map((p) => p.x)) + NODE_WIDTH / 2;
  return { top, bottom, left, right };
}

type Bounds = ReturnType<typeof treeBounds>;

export function fitTree(size: Viewport, bounds: Bounds): MapView {
  const scale = Math.min(
    MAX_SCALE,
    fitScale(size, bounds.right - bounds.left, bounds.bottom - bounds.top),
  );
  return {
    scale,
    x: size.width / 2 - ((bounds.left + bounds.right) * scale) / 2,
    y: size.height / 2 - ((bounds.top + bounds.bottom) * scale) / 2,
  };
}

export function centerTree(size: Viewport, home: Point, fit: number): MapView {
  const scale = Math.max(fit, 1);
  return {
    scale,
    x: size.width / 2 - home.x * scale,
    y: size.height / 2 - (home.y + NODE_HEIGHT / 2) * scale,
  };
}

export function initialTreeView(
  { width, height }: Viewport,
  bounds: Bounds,
  fit: number,
  compact: boolean,
  home?: Point,
): MapView {
  const { left, right, top, bottom } = bounds;
  const across = (width - 32) / (right - left);
  const down = (height - 36) / (bottom - top);
  const scale = Math.max(
    fit,
    Math.min(
      1.12,
      Math.max(
        compact ? clamp((width - 16) / 474, 0.66, 0.8) : 0.74,
        Math.min(across, down),
      ),
    ),
  );
  const tall = scale > down;
  const targetX = scale > across && home ? home.x : (left + right) / 2;
  const targetY = tall && home ? home.y + NODE_HEIGHT / 2 : (top + bottom) / 2;
  return {
    scale,
    x: width / 2 - targetX * scale,
    y: tall
      ? clamp(
          height / 2 - targetY * scale,
          height - 18 - bottom * scale,
          18 - top * scale,
        )
      : height / 2 - targetY * scale,
  };
}

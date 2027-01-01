import { cardAt, moveCard } from "./tree-cards";
import {
  useLayoutEffect,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  PanResponder,
  Platform,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import { useDevice } from "../state/DevicePreferences";
import { NODE_HEIGHT, NODE_WIDTH } from "./family-layout";
import { centerTree, fitTree, initialTreeView } from "./tree-geometry";
import { type TreeViewport } from "./tree-viewport";

import {
  MAX_SCALE,
  bounded,
  clamp,
  fitScale,
  zoomAround,
  type MapView,
  type Point,
  type Viewport,
  type treeBounds,
} from "./tree-geometry";
function touchInfo(event: GestureResponderEvent) {
  const touches = event.nativeEvent.touches;
  if (!touches?.length) return null;
  const first = touches[0];
  const second = touches[1];
  if (!second) {
    return { count: 1, x: first.pageX, y: first.pageY, distance: 0 };
  }
  return {
    count: 2,
    x: (first.pageX + second.pageX) / 2,
    y: (first.pageY + second.pageY) / 2,
    distance: Math.hypot(
      first.pageX - second.pageX,
      first.pageY - second.pageY,
    ),
  };
}

type TouchInfo = NonNullable<ReturnType<typeof touchInfo>>;

type CameraOptions = {
  mapWidth: number;
  mapHeight: number;
  bounds: ReturnType<typeof treeBounds>;
  centerOnPerson: boolean;
  home?: Point;
  fitInitially: boolean;
  compact: boolean;
  liveIds?: Set<string>;
  positions: Record<string, Point>;
  referencePersonId?: string | null;
  onCardDrag?: (id: string, point: Point | null, done: boolean) => void;
  onOpenPerson: (id: string) => void;
};
export function useTreeGestures({
  mapWidth,
  mapHeight,
  bounds,
  centerOnPerson,
  home,
  fitInitially,
  compact,
  liveIds,
  positions,
  referencePersonId,
  onOpenPerson,
  onCardDrag,
}: CameraOptions) {
  const { reduced } = useDevice();
  const [view, setView] = useState<TreeViewport>({
    x: 0,
    y: 0,
    scale: 1,
    width: 0,
    height: 0,
  });
  const viewRef = useRef<MapView>(view);
  const sizeRef = useRef<Viewport>({ width: 1, height: 1 });
  const containerRef = useRef<View>(null);
  const initialized = useRef(false);
  const lastTouch = useRef<TouchInfo | null>(null);
  const lastMouseDelta = useRef<Point>({ x: 0, y: 0 });
  const dragging = useRef(false);

  // Keep the pointer capture stable while the preview coordinates change.
  const editor = useRef({ positions, onCardDrag });
  useLayoutEffect(() => {
    editor.current = { positions, onCardDrag };
  }, [positions, onCardDrag]);
  const card = useRef<{ id: string; origin: Point; point?: Point } | null>(
    null,
  );
  const beginCard = useCallback((point: Point) => {
    const { positions, onCardDrag } = editor.current;
    const id = onCardDrag && cardAt(positions, viewRef.current, point);
    card.current = id ? { id, origin: positions[id] } : null;
    return !!id;
  }, []);
  const dragCard = useCallback(
    (dx: number, dy: number) => {
      const item = card.current;
      if (!item) return false;
      item.point = moveCard(
        item.origin,
        { x: dx, y: dy },
        viewRef.current.scale,
        { width: mapWidth, height: mapHeight },
      );
      editor.current.onCardDrag?.(item.id, item.point, false);
      return true;
    },
    [mapWidth, mapHeight],
  );
  const endCard = useCallback((cancel = false) => {
    const item = card.current;
    card.current = null;
    if (item?.point)
      editor.current.onCardDrag?.(item.id, cancel ? null : item.point, true);
  }, []);

  const openCard = useCallback(
    (id: string) => {
      if (!dragging.current) onOpenPerson(id);
      dragging.current = false;
    },
    [onOpenPerson],
  );

  const apply = useCallback(
    (next: MapView) => {
      const value = bounded(
        next,
        sizeRef.current,
        mapWidth,
        mapHeight,
        centerOnPerson,
      );
      viewRef.current = value;
      setView({ ...value, ...sizeRef.current });
    },
    [mapWidth, mapHeight, centerOnPerson],
  );

  const fitAll = useCallback(() => {
    const size = sizeRef.current;
    apply(fitTree(size, bounds));
  }, [apply, bounds]);

  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      if (!width || !height) return;
      sizeRef.current = { width, height };
      if (!initialized.current) {
        initialized.current = true;
        const fit = fitScale(sizeRef.current, mapWidth, mapHeight);
        if (fitInitially) {
          fitAll();
          return;
        }
        apply(
          centerOnPerson && home
            ? centerTree(sizeRef.current, home, fit)
            : initialTreeView(sizeRef.current, bounds, fit, compact, home),
        );
      } else {
        apply(viewRef.current);
      }
    },
    [
      apply,
      mapWidth,
      mapHeight,
      home,
      bounds,
      compact,
      fitAll,
      centerOnPerson,
      fitInitially,
    ],
  );

  // Follow the provisional branch without resetting the camera on each audio packet.
  useEffect(() => {
    if (!liveIds) return;
    const points = [...liveIds].map((id) => positions[id]).filter(Boolean);
    if (!points.length && referencePersonId && positions[referencePersonId])
      points.push(positions[referencePersonId]);
    if (!points.length) return;
    const left = Math.min(...points.map((p) => p.x));
    const right = Math.max(...points.map((p) => p.x));
    const top = Math.min(...points.map((p) => p.y));
    const bottom = Math.max(...points.map((p) => p.y)) + NODE_HEIGHT;
    const start = Date.now();
    let frame = requestAnimationFrame(function follow() {
      if (!initialized.current || dragging.current) return;
      const { width, height } = sizeRef.current;
      const scale = Math.min(
        1,
        (width - 36) / (right - left + NODE_WIDTH),
        (height - 46) / (bottom - top),
      );
      const target = bounded(
        {
          scale,
          x: (width - (left + right) * scale) / 2,
          y: (height - (top + bottom) * scale) / 2,
        },
        sizeRef.current,
        mapWidth,
        mapHeight,
      );
      const alpha = reduced || Date.now() - start > 350 ? 1 : 0.22;
      const v = viewRef.current;
      apply({
        x: v.x + (target.x - v.x) * alpha,
        y: v.y + (target.y - v.y) * alpha,
        scale: v.scale + (target.scale - v.scale) * alpha,
      });
      if (alpha < 1) frame = requestAnimationFrame(follow);
    });
    return () => cancelAnimationFrame(frame);
  }, [
    liveIds,
    positions,
    referencePersonId,
    apply,
    mapWidth,
    mapHeight,
    reduced,
  ]);

  const zoom = useCallback(
    (factor: number, anchor?: Point) => {
      const size = sizeRef.current;
      apply(
        zoomAround(
          viewRef.current,
          clamp(
            viewRef.current.scale * factor,
            fitScale(size, mapWidth, mapHeight),
            MAX_SCALE,
          ),
          anchor || { x: size.width / 2, y: size.height / 2 },
        ),
      );
    },
    [apply, mapWidth, mapHeight],
  );

  const centerReference = () => {
    if (!home) return;
    const size = sizeRef.current;
    apply(centerTree(size, home, fitScale(size, mapWidth, mapHeight)));
  };

  const panResponder = useMemo(
    () =>
      // PanResponder registers these callbacks now; ref values are read only during gestures.
      PanResponder.create({
        onStartShouldSetPanResponder: ({ nativeEvent: e }) =>
          e.touches.length === 1 &&
          beginCard({ x: e.locationX, y: e.locationY }),
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          gesture.numberActiveTouches > 1 ||
          Math.abs(gesture.dx) + Math.abs(gesture.dy) > 5,
        onMoveShouldSetPanResponder: (_event, gesture) =>
          gesture.numberActiveTouches > 1 ||
          Math.abs(gesture.dx) + Math.abs(gesture.dy) > 5,
        onPanResponderGrant: (event) => {
          lastTouch.current = touchInfo(event);
          lastMouseDelta.current = { x: 0, y: 0 };
        },
        onPanResponderMove: (event, gesture) => {
          const current = touchInfo(event);
          if (current?.count === 2) endCard(true);
          if (dragCard(gesture.dx, gesture.dy)) return;
          const previous = lastTouch.current;
          if (current && previous && current.count === previous.count) {
            const dx = current.x - previous.x;
            const dy = current.y - previous.y;
            let next = {
              ...viewRef.current,
              x: viewRef.current.x + dx,
              y: viewRef.current.y + dy,
            };
            if (current.count === 2 && previous.distance > 0) {
              const size = sizeRef.current;
              const newScale = clamp(
                next.scale * (current.distance / previous.distance),
                fitScale(size, mapWidth, mapHeight),
                MAX_SCALE,
              );
              next = zoomAround(next, newScale, {
                x: size.width / 2,
                y: size.height / 2,
              });
            }
            apply(next);
          } else if (!current) {
            apply({
              ...viewRef.current,
              x: viewRef.current.x + gesture.dx - lastMouseDelta.current.x,
              y: viewRef.current.y + gesture.dy - lastMouseDelta.current.y,
            });
            lastMouseDelta.current = { x: gesture.dx, y: gesture.dy };
          }
          lastTouch.current = current;
        },
        onPanResponderRelease: () => {
          endCard();
          lastTouch.current = null;
        },
        onPanResponderTerminate: () => {
          endCard(true);
          lastTouch.current = null;
        },
        onPanResponderTerminationRequest: () => true,
      }),
    [apply, mapWidth, mapHeight, beginCard, dragCard, endCard],
  );

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const element = containerRef.current as unknown as HTMLElement | null;
    if (!element) return;
    element.style.touchAction = "none";
    element.style.userSelect = "none";
    const pointers = new Map<number, Point>();
    const initial = new Map<number, Point>();
    let previous: TouchInfo | null = null;
    const currentInfo = (): TouchInfo | null => {
      const points = [...pointers.values()];
      if (!points.length) return null;
      if (points.length === 1) {
        return { count: 1, x: points[0].x, y: points[0].y, distance: 0 };
      }
      return {
        count: 2,
        x: (points[0].x + points[1].x) / 2,
        y: (points[0].y + points[1].y) / 2,
        distance: Math.hypot(
          points[0].x - points[1].x,
          points[0].y - points[1].y,
        ),
      };
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (pointers.size === 0) dragging.current = false;
      const point = { x: event.clientX, y: event.clientY };
      if (!pointers.size) {
        const rect = element.getBoundingClientRect();
        if (beginCard({ x: point.x - rect.left, y: point.y - rect.top }))
          element.setPointerCapture(event.pointerId);
      } else endCard(true);
      pointers.set(event.pointerId, point);
      initial.set(event.pointerId, point);
      previous = currentInfo();
      if (pointers.size > 1) dragging.current = true;
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const current = currentInfo();
      if (!current || !previous) return;
      const start = initial.get(event.pointerId);
      if (
        !dragging.current &&
        start &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4
      ) {
        dragging.current = true;
      }
      if (!dragging.current) return;
      event.preventDefault();
      if (!element.hasPointerCapture(event.pointerId)) {
        element.setPointerCapture(event.pointerId);
      }
      if (start && dragCard(event.clientX - start.x, event.clientY - start.y)) {
        previous = current;
        return;
      }
      const size = sizeRef.current;
      let next = {
        ...viewRef.current,
        x: viewRef.current.x + current.x - previous.x,
        y: viewRef.current.y + current.y - previous.y,
      };
      if (
        current.count === 2 &&
        previous.count === 2 &&
        previous.distance > 0
      ) {
        next = zoomAround(
          next,
          clamp(
            next.scale * (current.distance / previous.distance),
            fitScale(size, mapWidth, mapHeight),
            MAX_SCALE,
          ),
          { x: size.width / 2, y: size.height / 2 },
        );
      }
      apply(next);
      previous = current;
    };
    const onPointerEnd = (event: PointerEvent) => {
      if (pointers.has(event.pointerId)) endCard(event.type !== "pointerup");
      pointers.delete(event.pointerId);
      initial.delete(event.pointerId);
      previous = currentInfo();
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (card.current) return;
      const rect = element.getBoundingClientRect();
      zoom(clamp(Math.exp(-event.deltaY * 0.0015), 0.8, 1.25), {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
    };
    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerup", onPointerEnd);
    element.addEventListener("pointercancel", onPointerEnd);
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerup", onPointerEnd);
      element.removeEventListener("pointercancel", onPointerEnd);
      element.removeEventListener("wheel", onWheel);
    };
  }, [apply, zoom, mapWidth, mapHeight, beginCard, dragCard, endCard]);

  return {
    view,
    containerRef,
    onLayout,
    panResponder,
    openCard,
    zoom,
    centerReference,
    fitAll,
  };
}

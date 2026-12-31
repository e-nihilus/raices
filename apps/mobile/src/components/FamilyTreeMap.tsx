import { peopleInView, type TreeViewport } from "./tree-viewport";
import { byId } from "../lib/library-index";
import { PerspectiveBar, TreeSearch } from "./PerspectiveBar";
import {useDevice} from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Person, Relationship } from "@raices/shared";
import { demoFamilyParents, demoFamilyPartners } from "../lib/demo";
import { familyGraph, type FamilyGraph } from "./family-graph";
import { FamilyExplorer, type ExplorerProps } from "./FamilyExplorer";
import { FamilyDetails } from "./FamilyDetails";
import { siblingPaths } from "./tree-paths";
import { CoupleIcon, MapPerson, TreeLines } from "./FamilyArt";
import { TreePaper } from "./TreePaper";
import {
  boundVerticalTranslation,
  NODE_HEIGHT,
  NODE_WIDTH,
  realMapLayout,
} from "./family-layout";
import { kinshipLabels } from "./family-kinship";
import { inferFamilySurnames } from "./family-surnames";
import { Badge, Copy, Icon, colors, styles, RecordingBar } from "./ui";

const MAP_WIDTH = 2240;
const MAP_HEIGHT = 1140;
const demoGraph: FamilyGraph = {
  parentsByChild: new Map(
    Object.entries(demoFamilyParents).map(([id, parents]) => [
      id,
      new Set(parents),
    ]),
  ),
  partners: demoFamilyPartners,
  siblings: [],
  inferredSiblingParents: false,
  inconsistentPeople: [],
};
// Only the demo fixture stores parents in father, mother order.
const demoLinks = [
  ...Object.entries(demoFamilyParents).flatMap(([toId, parents]) =>
    parents.map((fromId, index) => ({fromId, toId, type: index === 0 ? "padre" : "madre"})),
  ),
  ...demoFamilyPartners.map(([fromId, toId]) => ({fromId, toId, type: "pareja"})),
];
const MAX_SCALE = 2;

type Point = { x: number; y: number };
type Viewport = { width: number; height: number };
type MapView = { x: number; y: number; scale: number };

const demoPositions: Record<string, Point> = {
  "demo-jose": { x: 150, y: 100 },
  "demo-carmen": { x: 320, y: 100 },
  "demo-francisco": { x: 650, y: 100 },
  "demo-teresa-leon": { x: 820, y: 100 },
  "demo-pedro": { x: 1400, y: 100 },
  "demo-isabel": { x: 1570, y: 100 },
  "demo-miguel": { x: 1900, y: 100 },
  "demo-rosa": { x: 2070, y: 100 },
  "demo-rafael": { x: 380, y: 360 },
  "demo-pilar": { x: 740, y: 360 },
  "demo-luis": { x: 1510, y: 360 },
  "demo-ana": { x: 1870, y: 360 },
  "demo-antonio": { x: 220, y: 650 },
  "demo-clara": { x: 400, y: 650 },
  "demo-teresa-sanchez": { x: 590, y: 650 },
  "demo-manuel": { x: 880, y: 650 },
  "demo-maria": { x: 1060, y: 650 },
  "demo-julia": { x: 1370, y: 650 },
  "demo-pablo": { x: 1550, y: 650 },
  "demo-fernando": { x: 1810, y: 650 },
  "demo-eva": { x: 1990, y: 650 },
  "demo-sofia": { x: 210, y: 970 },
  "demo-mateo": { x: 390, y: 970 },
  "demo-elena": { x: 900, y: 970 },
  "demo-diego": { x: 1080, y: 970 },
  "demo-lucia": { x: 1260, y: 970 },
  "demo-ines": { x: 1510, y: 970 },
  "demo-daniel": { x: 1900, y: 970 },
};

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function fitScale(size: Viewport, width: number, height: number) {
  return Math.min((size.width - 24) / width, (size.height - 24) / height);
}

function bounded(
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

function zoomAround(view: MapView, nextScale: number, anchor: Point): MapView {
  const ratio = nextScale / view.scale;
  return {
    scale: nextScale,
    x: anchor.x - (anchor.x - view.x) * ratio,
    y: anchor.y - (anchor.y - view.y) * ratio,
  };
}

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

type FamilyTreeMapProps = {
  people: Person[];
  relationships?: Relationship[];
  demo?: boolean;
  focusId?: string;
  perspectiveId?: string;
  explorer?: ExplorerProps;
  referencePersonId?: string | null;
  previewIds?: Set<string>;
  liveIds?: Set<string>;
  onOpenPerson: (id: string) => void;
};

export function FamilyTreeMap(props: FamilyTreeMapProps) {
  const {palette,reduced}=useDevice();
  // Recenter both canvases without dismissing the full-screen modal.
  const canvasKey = JSON.stringify([props.focusId, props.perspectiveId, props.explorer?.focus]);
  const [fullscreen, setFullscreen] = useState(false);
  const [fade] = useState(() => new Animated.Value(0));
  const open = () => {
    fade.setValue(0);
    setFullscreen(true);
    Animated.timing(fade, {
      toValue: 1,
      duration: reduced?0:240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  };
  const close = useCallback(
    (afterClose?: () => void) => {
      Animated.timing(fade, {
        toValue: 0,
        duration: reduced?0:200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: Platform.OS !== "web",
      }).start(({ finished }) => {
        if (finished) {
          setFullscreen(false);
          afterClose?.();
        }
      });
    },
    [fade,reduced],
  );
  useEffect(() => {
    if (!fullscreen || Platform.OS !== "web") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreen, close]);
  return (
    <>
      <FamilyTreeCanvas key={canvasKey} {...props} onFullscreen={open} />
      <Modal
        visible={fullscreen}
        transparent
        animationType="none"
        onRequestClose={() => close()}
      >
        <Animated.View
          style={{ flex: 1, opacity: fade, backgroundColor: palette.bg }}
        >
          <SafeAreaView style={{ flex: 1 }}>
            <RecordingBar beforeOpen={close}/>
            <View
              style={{ flex: 1, paddingHorizontal: 16, paddingVertical: 12 }}
            >
              <FamilyTreeCanvas
                key={canvasKey}
                {...props}
                fullscreen
                onFullscreen={() => close()}
                onOpenPerson={(id) => close(() => props.onOpenPerson(id))}
              />
            </View>
          </SafeAreaView>
        </Animated.View>
      </Modal>
    </>
  );
}

function FamilyTreeCanvas({
  people,
  relationships,
  referencePersonId,
  focusId,
  perspectiveId,
  explorer,
  demo = false,
  onOpenPerson,
  previewIds,
  liveIds,
  fullscreen = false,
  onFullscreen,
}: FamilyTreeMapProps & { fullscreen?: boolean; onFullscreen: () => void }) {
  const {palette,reduced}=useDevice();
  const { preferences, data: { genderOverrides, people: visiblePeople }, index } = useLibrary();
  const peopleById = useMemo(() => people === visiblePeople ? index.people : byId(people),
    [people, visiblePeople, index]);
  const treeView = explorer && !demo ? preferences.treeView : "auto";
  const centerOnPerson = !!focusId || (treeView === "reference" && !!referencePersonId);
  const graph = useMemo(
    () => familyGraph(people, relationships || []),
    [people, relationships],
  );
  const kinship = useMemo(
    () => kinshipLabels(
      perspectiveId || referencePersonId,
      demo ? demoLinks : relationships || [],
      demo ? demoGraph : graph,
      demo ? undefined : genderOverrides,
    ),
    [perspectiveId, referencePersonId, relationships, graph, demo, genderOverrides],
  );
  const inferredNames = useMemo(
    () =>
      demo || !preferences.inferredNames
        ? new Map<string, string>()
        : inferFamilySurnames(people, relationships || []),
    [demo, people, relationships, preferences.inferredNames],
  );
  const windowSize = useWindowDimensions();
  const compact = windowSize.width < 640;
  const layout = useMemo(
    () =>
      demo
        ? { positions: demoPositions, width: MAP_WIDTH, height: MAP_HEIGHT }
        : realMapLayout(people, graph, compact),
    [demo, people, graph, compact],
  );
  const { positions, width: mapWidth, height: mapHeight } = layout;
  const siblings = useMemo(
    () => (demo ? "" : siblingPaths(graph, positions)),
    [graph, positions, demo],
  );
  const bounds = useMemo(() => {
    const points = Object.values(positions);
    const top = Math.min(...points.map((p) => p.y));
    const bottom = Math.max(...points.map((p) => p.y)) + NODE_HEIGHT;
    const left = Math.min(...points.map((p) => p.x)) - NODE_WIDTH / 2;
    const right = Math.max(...points.map((p) => p.x)) + NODE_WIDTH / 2;
    return { top, bottom, left, right };
  }, [positions]);
  const perspective = perspectiveId ? peopleById.get(perspectiveId) : undefined;
  const reference = perspectiveId || (demo ? "demo-elena" : referencePersonId);
  const center = focusId || reference;
  const home = center ? positions[center] : undefined;
  const [view, setView] = useState<TreeViewport>({
    x: 0, y: 0, scale: 1, width: 0, height: 0,
  });
  const viewRef = useRef<MapView>(view);
  // Only cull cards. Paths can cross the viewport with both endpoints outside.
  const cards = useMemo(
    () => peopleInView(people, positions, view),
    [people, positions, view],
  );
  const sizeRef = useRef<Viewport>({ width: 1, height: 1 });
  const containerRef = useRef<View>(null);
  const initialized = useRef(false);
  const lastTouch = useRef<TouchInfo | null>(null);
  const lastMouseDelta = useRef<Point>({ x: 0, y: 0 });
  const dragging = useRef(false);

  const openCard = useCallback((id: string) => {
    if (!dragging.current) onOpenPerson(id);
    dragging.current = false;
  }, [onOpenPerson]);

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
    const scale = Math.min(
      MAX_SCALE,
      fitScale(size, bounds.right - bounds.left, bounds.bottom - bounds.top),
    );
    apply({
      scale,
      x: size.width / 2 - ((bounds.left + bounds.right) * scale) / 2,
      y: size.height / 2 - ((bounds.top + bounds.bottom) * scale) / 2,
    });
  }, [apply, bounds]);

  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      if (!width || !height) return;
      sizeRef.current = { width, height };
      if (!initialized.current) {
        initialized.current = true;
        const fit = fitScale(sizeRef.current, mapWidth, mapHeight);
        if (treeView === "fit" && !focusId) {
          fitAll();
          return;
        }
        if (centerOnPerson && home) {
          const scale = Math.max(fit, 1);
          apply({
            scale,
            x: width / 2 - home.x * scale,
            y: height / 2 - (home.y + NODE_HEIGHT / 2) * scale,
          });
          return;
        }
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
        const targetY =
          tall && home ? home.y + NODE_HEIGHT / 2 : (top + bottom) / 2;
        apply({
          scale,
          x: width / 2 - targetX * scale,
          y: tall
            ? clamp(
                height / 2 - targetY * scale,
                height - 18 - bottom * scale,
                18 - top * scale,
              )
            : height / 2 - targetY * scale,
        });
      } else {
        apply(viewRef.current);
      }
    },
    [apply, mapWidth, mapHeight, home, bounds, compact, focusId, fitAll, treeView, centerOnPerson],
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
  }, [liveIds, positions, referencePersonId, apply, mapWidth, mapHeight,reduced]);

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
    const scale = Math.max(fitScale(size, mapWidth, mapHeight), 1);
    apply({
      scale,
      x: size.width / 2 - home.x * scale,
      y: size.height / 2 - (home.y + NODE_HEIGHT / 2) * scale,
    });
  };

  const panResponder = useMemo(
    () =>
      // PanResponder registers these callbacks now; ref values are read only during gestures.
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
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
          lastTouch.current = null;
        },
        onPanResponderTerminate: () => {
          lastTouch.current = null;
        },
        onPanResponderTerminationRequest: () => true,
      }),
    [apply, mapWidth, mapHeight],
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
      pointers.delete(event.pointerId);
      initial.delete(event.pointerId);
      previous = currentInfo();
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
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
  }, [apply, zoom, mapWidth, mapHeight]);

  return (
    <View style={{ gap: 10, ...(fullscreen ? { flex: 1 } : {}) }}>
      {explorer && perspective && <PerspectiveBar name={perspective.name} />}
      <View style={[styles.row, { justifyContent: "space-between",flexWrap:"wrap" }]}>
        <View style={[styles.row, { gap: 7, flexShrink: 1 }]}>
          {(liveIds || demo) && (
            <Badge warm={demo}>{liveIds ? "BORRADOR" : "EJEMPLO"}</Badge>
          )}
          {!liveIds && !demo && <Icon name="users" size={16} />}
          <Copy
            kind="small"
            accessibilityLabel={`${people.length} ${people.length === 1 ? "persona" : "personas"}`}
          >
            {people.length}{" "}
            {explorer && windowSize.width < 375
              ? ""
              : people.length === 1
                ? "persona"
                : "personas"}
          </Copy>
        </View>
        <View style={[styles.row, { gap: 5,flexWrap:"wrap" }]}>
          {explorer && (
            <TreeSearch onLocate={explorer.change} onRecenter={centerReference} />
          )}
          {explorer && !fullscreen && (
            <FamilyExplorer {...explorer} graph={graph} demo={demo} />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              fullscreen
                ? "Cerrar pantalla completa"
                : "Abrir árbol en pantalla completa"
            }
            onPress={onFullscreen}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              padding: 8,
              minHeight: 48,
              minWidth: 48,
              justifyContent: "center",
              borderRadius: 10,
              backgroundColor: palette.card,
              borderWidth: 1,
              borderColor: palette.line,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Icon name={fullscreen ? "x" : "maximize"} size={18} />
            {(!explorer || fullscreen || windowSize.width >= 460) && (
              <Copy kind="small">
                {fullscreen
                  ? "Cerrar"
                  : liveIds || windowSize.width < 430
                    ? "Ampliar"
                    : "Pantalla completa"}
              </Copy>
            )}
          </Pressable>
        </View>
      </View>
      {!explorer && !demo && graph.inconsistentPeople.length > 0 && (
        <Copy kind="small" style={{ color: colors.terra }}>
          Hay parentescos incompatibles que se han ocultado del mapa para
          revisarlos:{" "}
          {graph.inconsistentPeople
            .map(
              (id) =>
                peopleById.get(id)?.name || "Persona",
            )
            .join(", ")}
          . Sus recuerdos y citas se conservan.
        </Copy>
      )}
      {!explorer && !demo && !liveIds && !fullscreen && (
        <FamilyDetails people={people} links={relationships ?? []} />
      )}
      {!explorer && !demo && graph.inferredSiblingParents && (
        <Copy kind="small">
          Algunos padres se han deducido por relaciones de hermanos; comprueba
          que correspondan a ambos.
        </Copy>
      )}
      {!explorer && inferredNames.size > 0 && (
        <Copy kind="small">
          * Apellidos deducidos del parentesco; están por confirmar.
        </Copy>
      )}
      <View
        ref={containerRef}
        onLayout={onLayout}
        {...(Platform.OS === "web" ? {} : panResponder.panHandlers)}
        style={{
          ...(fullscreen
            ? { flex: 1 }
            : {
                height: liveIds
                  ? 330
                  : explorer
                    ? clamp(windowSize.height - (!referencePersonId && !demo ? 428 : 366) - (perspective ? 66 : 0), 320, 1040)
                    : windowSize.width < 640
                      ? clamp(windowSize.height - 422, 320, 520)
                      : clamp(windowSize.height - 388, 440, 700),
              }),
          overflow: "hidden",
          borderRadius: 18,
          borderWidth: 1,
          borderColor: palette.line,
          backgroundColor: palette.soft,
        }}
      >
        <TreePaper
          width={view.width}
          height={view.height}
          offsetX={view.x + (mapWidth * view.scale - view.width) / 2}
          offsetY={view.y + (mapHeight * view.scale - view.height) / 2}
        />
        <View
          style={{
            position: "absolute",
            left: view.x,
            top: view.y,
            width: mapWidth,
            height: mapHeight,
            transformOrigin: [0, 0, 0],
            transform: [{ scale: view.scale }],
          }}
        >
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              width: mapWidth,
              height: mapHeight,
            }}
          >
            <TreeLines
              siblings={siblings}
              graph={demo ? demoGraph : graph}
              positions={positions}
              width={mapWidth}
              height={mapHeight}
            />
          </View>
          {cards.map((person) => {
            const point = positions[person.id];
            return (
              <MapPerson
                key={person.id}
                person={person}
                reference={person.id === reference}
                located={person.id === explorer?.focus}
                proposed={previewIds?.has(person.id)}
                linked={liveIds?.has(person.id)}
                point={point}
                inferredName={inferredNames.get(person.id)}
                subtitle={
                  person.id === reference
                    ? perspectiveId ? "Perspectiva" : "Tú"
                    : demo && !perspectiveId
                      ? person.aliases[0]?.replace(" de Elena", "")
                      : demo || preferences.kinshipLabels ? kinship.get(person.id) : undefined
                }
                onPress={openCard}
              />
            );
          })}
        </View>
      </View>
      <View
        style={[
          styles.row,
          { justifyContent: "space-between", flexWrap: "wrap", gap: 6 },
        ]}
      >
        <View
          style={[
            styles.row,
            {
              gap: 0,
              backgroundColor: palette.card,
              borderWidth: 1,
              borderColor: palette.control,
              borderRadius: 18,
            },
          ]}
        >
          <MapControl
            label="Alejar"
            icon="minus"
            onPress={() => zoom(1 / 1.4)}
          />
          <Copy
            kind="small"
            style={{
              minWidth: 46,
              textAlign: "center",
              fontFamily: "JakartaSemi",
              color: colors.primary,
            }}
          >
            {view.scale < 0.01 ? "<1" : Math.round(view.scale * 100)}%
          </Copy>
          <MapControl label="Acercar" icon="plus" onPress={() => zoom(1.4)} />
        </View>
        <View style={[styles.row, { gap: 5,flexWrap:"wrap" }]}>
          {home && (
            <MapControl
              label={
                focusId
                  ? "Volver al centro elegido"
                  : demo
                    ? "Centrar en Elena"
                    : "Centrar en mi ficha"
              }
              icon="crosshair"
              onPress={centerReference}
            />
          )}
          <MapControl
            label="Ver todo el árbol"
            icon="maximize-2"
            onPress={fitAll}
          />
        </View>
      </View>
      {!liveIds && (
        <View
          style={[
            styles.row,
            { justifyContent: "center", flexWrap: "wrap", gap: 18 },
          ]}
        >
          <View style={[styles.row, { gap: 6 }]}>
            <Icon name="git-branch" color="#527661" size={15} />
            <Copy kind="small">Descendencia</Copy>
          </View>
          <View style={[styles.row, { gap: 6 }]}>
            <CoupleIcon icon="heart" size={20} />
            <Copy kind="small">Pareja</Copy>
          </View>
          {!!graph.marriages?.size && (
            <View style={[styles.row, { gap: 6 }]}>
              <CoupleIcon icon="rings" size={20} />
              <Copy kind="small">Matrimonio</Copy>
            </View>
          )}
          {!!graph.formerPartners?.length && (
            <View style={[styles.row, { gap: 6 }]}>
              <CoupleIcon icon="broken" size={20} />
              <Copy kind="small">Expareja</Copy>
            </View>
          )}
          {!!siblings && (
            <Copy kind="small" style={{ color: "#76678e" }}>
              ┄ Hermanos
            </Copy>
          )}
        </View>
      )}
    </View>
  );
}

function MapControl({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: "plus" | "minus" | "maximize-2" | "crosshair";
  onPress: () => void;
}) {
  const {palette}=useDevice();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 16,
        backgroundColor: palette.card,
        borderWidth: icon === "plus" || icon === "minus" ? 0 : 1,
        borderColor: palette.control,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Icon name={icon} size={19} />
    </Pressable>
  );
}

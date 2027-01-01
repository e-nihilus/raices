import { canDrop, placeCard } from "./tree-cards";
import type { TreeCards } from "./useTreeCards";
import { useMemo, useState } from "react";
import { Platform, Pressable, View, useWindowDimensions } from "react-native";
import { demoFamilyParents, demoFamilyPartners } from "../lib/demo";
import { familyRoute } from "../lib/family-route";
import { byId } from "../lib/library-index";
import {
  initialFilter,
  projectGraph,
  treeScopes,
  visibleFamily,
  type TreeFilter,
} from "../lib/tree-views";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";
import { familyGraph, type FamilyGraph } from "./family-graph";
import { kinshipLabels } from "./family-kinship";
import { NODE_HEIGHT, realMapLayout } from "./family-layout";
import { inferFamilySurnames } from "./family-surnames";
import { CoupleIcon, MapPerson, TreeLines } from "./FamilyArt";
import { FamilyDetails } from "./FamilyDetails";
import { FamilyExplorer } from "./FamilyExplorer";
import { PerspectiveBar, TreeSearch } from "./PerspectiveBar";
import { siblingPaths } from "./tree-paths";
import { peopleInView } from "./tree-viewport";
import { TreePaper } from "./TreePaper";
import { Badge, Button, Copy, Icon, colors, styles } from "./ui";

import type { FamilyTreeMapProps } from "./FamilyTreeMap";
import { clamp, treeBounds, type Point } from "./tree-geometry";
import { useTreeGestures } from "./useTreeGestures";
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
    parents.map((fromId, index) => ({
      fromId,
      toId,
      type: index === 0 ? "padre" : "madre",
    })),
  ),
  ...demoFamilyPartners.map(([fromId, toId]) => ({
    fromId,
    toId,
    type: "pareja",
  })),
];
const demoRelationships = demoLinks.map((link, i) => ({
  ...link,
  id: String(i),
  claimId: "",
}));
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

export function FamilyTreeCanvas({
  manual,
  people: allPeople,
  value,
  show,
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
}: FamilyTreeMapProps & {
  manual: TreeCards;
  value: TreeFilter | string;
  show: (next: TreeFilter | string) => void;
  fullscreen?: boolean;
  onFullscreen: () => void;
}) {
  const { palette } = useDevice();
  const {
    preferences,
    data: { genderOverrides, people: visiblePeople },
    index,
  } = useLibrary();
  const peopleById = useMemo(
    () => (allPeople === visiblePeople ? index.people : byId(allPeople)),
    [allPeople, visiblePeople, index],
  );
  const exploring = !!explorer;
  const treeView = explorer && !demo ? preferences.treeView : "auto";
  const centerOnPerson =
    !!focusId || (treeView === "reference" && !!referencePersonId);
  const fullGraph = useMemo(
    () =>
      demo
        ? demoGraph
        : exploring
          ? index.familyGraph
          : familyGraph(allPeople, relationships || []),
    [allPeople, relationships, demo, exploring, index],
  );
  const data = explorer?.data;
  const routeData = useMemo(
    () => (demo && data ? { ...data, relationships: demoRelationships } : data),
    [demo, data],
  );
  const start = explorer?.start ?? "";
  const filter = typeof value === "string" ? initialFilter : value;
  const route = useMemo(
    () =>
      typeof value === "string" && routeData
        ? familyRoute(routeData, start, value, demo ? undefined : index)
        : [],
    [value, routeData, start, demo, index],
  );
  const filtered =
    filter.scope !== "all" || !!filter.generations || !!filter.folded.length;
  const ids = useMemo(
    () =>
      route.length
        ? new Set([start, ...route.map((step) => step.to)])
        : filtered
          ? visibleFamily(allPeople, fullGraph, start, filter).visible
          : undefined,
    [filtered, filter, allPeople, fullGraph, start, route],
  );
  const people = useMemo(
    () => (ids ? allPeople.filter((p) => ids.has(p.id)) : allPeople),
    [allPeople, ids],
  );
  const graph = useMemo(
    () => (ids ? projectGraph(fullGraph, ids) : fullGraph),
    [fullGraph, ids],
  );
  const kinship = useMemo(
    () =>
      exploring && !demo && !perspectiveId
        ? index.kinship
        : kinshipLabels(
            perspectiveId || referencePersonId,
            demo ? demoLinks : relationships || [],
            fullGraph,
            demo ? undefined : genderOverrides,
          ),
    [
      perspectiveId,
      referencePersonId,
      relationships,
      fullGraph,
      demo,
      genderOverrides,
      exploring,
      index,
    ],
  );
  const inferredNames = useMemo(
    () =>
      demo || !preferences.inferredNames
        ? new Map<string, string>()
        : inferFamilySurnames(allPeople, relationships || []),
    [demo, allPeople, relationships, preferences.inferredNames],
  );
  const windowSize = useWindowDimensions();
  const compact = windowSize.width < 640;
  const layout = useMemo(
    () =>
      route.length
        ? {
            positions: Object.fromEntries(
              [start, ...route.map((step) => step.to)].map((id, i) => [
                id,
                { x: 180, y: 50 + i * 204 },
              ]),
            ),
            width: 360,
            height: 216 + 204 * route.length,
          }
        : demo && !ids
          ? { positions: demoPositions, width: MAP_WIDTH, height: MAP_HEIGHT }
          : realMapLayout(people, graph, compact),
    [demo, ids, people, graph, compact, route, start],
  );
  const { width: mapWidth, height: mapHeight } = layout;
  const editable = exploring && !ids && !liveIds && !previewIds;
  const saved = editable ? manual.cards : undefined;
  const editing = !!saved && manual.editing;
  const [preview, setPreview] = useState<{ id: string; point: Point }>();
  const [blocked, setBlocked] = useState(false);
  const fixed = useMemo(() => {
    if (!saved) return layout.positions;
    const result = { ...layout.positions };
    for (const [id, point] of Object.entries(saved)) {
      if (result[id]) result[id] = placeCard(point, layout);
    }
    return result;
  }, [layout, saved]);
  const positions = useMemo(
    () =>
      editing && preview ? { ...fixed, [preview.id]: preview.point } : fixed,
    [editing, preview, fixed],
  );
  const moved = useMemo(
    () =>
      new Set([...Object.keys(saved ?? {}), ...(preview ? [preview.id] : [])]),
    [saved, preview],
  );
  function drag(id: string, point: Point | null, done: boolean) {
    if (!done && point) {
      setPreview({ id, point });
      setBlocked(false);
      return;
    }
    setPreview(undefined);
    if (!point || !saved) return;
    if (!canDrop(fixed, id, point)) {
      setBlocked(true);
      return;
    }
    manual.save({ ...saved, [id]: point });
  }
  const siblings = useMemo(
    () => (route.length ? "" : siblingPaths(graph, positions)),
    [graph, positions, route],
  );

  const bounds = useMemo(() => treeBounds(positions), [positions]);
  const perspective = perspectiveId ? peopleById.get(perspectiveId) : undefined;
  const showPerspective = !!explorer && !!(perspective || explorer.focus);
  const reference = perspectiveId || (demo ? "demo-elena" : referencePersonId);
  const center = ids ? start : focusId || reference;
  const home = center ? positions[center] : undefined;

  const {
    view,
    containerRef,
    onLayout,
    panResponder,
    openCard,
    zoom,
    centerReference,
    fitAll,
  } = useTreeGestures({
    mapWidth,
    mapHeight,
    onCardDrag: editing ? drag : undefined,
    bounds,
    centerOnPerson,
    home,
    fitInitially: !!route.length || (treeView === "fit" && !focusId),
    compact,
    liveIds,
    positions,
    referencePersonId,
    onOpenPerson,
  });
  // Only cull cards. Paths can cross the viewport with both endpoints outside.
  const cards = useMemo(
    () => peopleInView(people, positions, view),
    [people, positions, view],
  );
  return (
    <View style={{ gap: 10, ...(fullscreen ? { flex: 1 } : {}) }}>
      {explorer && (filtered || typeof value === "string") && (
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          <Copy
            kind="small"
            accessibilityLiveRegion="polite"
            style={{ flexGrow: 1, flexBasis: 140 }}
          >
            {typeof value === "string"
              ? route.length
                ? "Recorrido · " +
                  index.personName(start) +
                  " → " +
                  index.personName(value)
                : "Recorrido no disponible"
              : [
                  treeScopes[filter.scope] + " · " + index.personName(start),
                  filter.generations && filter.generations + " gen.",
                  filter.folded.length &&
                    "Ramas plegadas · " + filter.folded.length,
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </Copy>
          <Button
            secondary
            label="Restablecer vista"
            icon="rotate-ccw"
            style={{ minHeight: 44, paddingVertical: 6, paddingHorizontal: 10 }}
            onPress={() => show(initialFilter)}
          />
        </View>
      )}
      {showPerspective && (
        <PerspectiveBar
          name={perspective && index.personName(perspective.id)}
        />
      )}
      <View
        style={[
          styles.row,
          { justifyContent: "space-between", flexWrap: "wrap" },
        ]}
      >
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
            {explorer && windowSize.width < 500
              ? ""
              : people.length === 1
                ? "persona"
                : "personas"}
          </Copy>
        </View>
        <View
          style={[styles.row, { gap: 5, flexWrap: "wrap", maxWidth: "100%" }]}
        >
          {editing && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Terminar de mover fichas"
              onPress={() => {
                setPreview(undefined);
                setBlocked(false);
                manual.setEditing(false);
              }}
              style={{
                ...styles.row,
                minHeight: 48,
                paddingHorizontal: 10,
                borderWidth: 1,
                borderRadius: 12,
                borderColor: palette.control,
                backgroundColor: palette.mint,
              }}
            >
              <Icon name="check" size={18} />
              <Copy kind="small">Listo</Copy>
            </Pressable>
          )}
          {explorer && !editing && (
            <TreeSearch
              onOpenPerson={onOpenPerson}
              onLocate={explorer.change}
              onRecenter={centerReference}
            />
          )}
          {explorer && !editing && (
            <FamilyExplorer
              {...explorer}
              data={routeData!}
              graph={fullGraph}
              filter={filter}
              onMoveCards={
                saved
                  ? () => {
                      setBlocked(false);
                      manual.setEditing(true);
                    }
                  : undefined
              }
              show={show}
              demo={demo}
            />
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
            {(!explorer || windowSize.width >= 640) && (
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
      {editable && !!manual.error && <Copy kind="small">{manual.error}</Copy>}
      {editing && (
        <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
          <Copy
            kind="small"
            accessibilityLiveRegion="polite"
            style={{ flexGrow: 1, flexBasis: 110 }}
          >
            {blocked ? "Espacio ocupado." : "Arrastra una ficha."}
          </Copy>
          <MapControl
            disabled={!manual.undo}
            label="Deshacer movimiento"
            icon="corner-up-left"
            onPress={() => {
              setBlocked(false);
              manual.undo?.();
            }}
          />
          <Button
            disabled={!Object.keys(saved).length}
            secondary
            label="Automático"
            icon="rotate-ccw"
            style={{
              minHeight: 44,
              paddingVertical: 6,
              paddingHorizontal: 10,
            }}
            onPress={() => {
              setBlocked(false);
              manual.save({});
            }}
          />
        </View>
      )}
      {!explorer && !demo && graph.inconsistentPeople.length > 0 && (
        <Copy kind="small" style={{ color: colors.warning }}>
          Hay parentescos incompatibles que se han ocultado del mapa para
          revisarlos:{" "}
          {graph.inconsistentPeople
            .map((id) => peopleById.get(id)?.name || "Persona")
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
                    ? clamp(
                        windowSize.height -
                          (!referencePersonId && !demo ? 428 : 366) -
                          (showPerspective ? 66 : 0) -
                          (ids ? 62 : 0),
                        320,
                        1040,
                      )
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
          pointerEvents={editing ? "none" : "auto"}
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
            {route.length ? (
              route.map((step) => (
                <View
                  key={step.to}
                  style={{
                    position: "absolute",
                    top: positions[step.from].y + NODE_HEIGHT,
                    left: 10,
                    width: 340,
                    height: 204 - NODE_HEIGHT,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <View
                    style={{
                      width: 2,
                      flex: 1,
                      backgroundColor: palette.primary,
                    }}
                  />
                  <Copy kind="small">{step.kind}</Copy>
                  <View
                    style={{
                      width: 2,
                      flex: 1,
                      backgroundColor: palette.primary,
                    }}
                  />
                </View>
              ))
            ) : (
              <TreeLines
                moved={moved}
                siblings={siblings}
                graph={graph}
                positions={positions}
                width={mapWidth}
                height={mapHeight}
              />
            )}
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
                    ? perspectiveId
                      ? "Desde aquí"
                      : "Tú"
                    : demo && !perspectiveId
                      ? person.aliases[0]?.replace(" de Elena", "")
                      : demo || preferences.kinshipLabels
                        ? kinship.get(person.id)
                        : undefined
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
        <View style={[styles.row, { gap: 5, flexWrap: "wrap" }]}>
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
            label={ids ? "Ajustar vista" : "Ver todo el árbol"}
            icon="maximize-2"
            onPress={fitAll}
          />
        </View>
      </View>
      {!liveIds && !route.length && (
        <View
          style={[
            styles.row,
            { justifyContent: "center", flexWrap: "wrap", gap: 18 },
          ]}
        >
          <View style={[styles.row, { gap: 6 }]}>
            <Icon name="git-branch" color={palette.primary} size={15} />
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
            <Copy kind="small" style={{ color: palette.conflict }}>
              ┄ Hermanos
            </Copy>
          )}
        </View>
      )}
    </View>
  );
}

function MapControl({
  disabled = false,
  label,
  icon,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  icon: "corner-up-left" | "plus" | "minus" | "maximize-2" | "crosshair";
  onPress: () => void;
}) {
  const { palette } = useDevice();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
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
        opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      <Icon name={icon} size={19} />
    </Pressable>
  );
}

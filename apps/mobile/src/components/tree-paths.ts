import { NODE_HEIGHT, realFamilySegments } from "./family-layout";
type Segment = ReturnType<typeof realFamilySegments>[number];
type Point = { x: number; y: number };
const key = ({ x, y }: Point) => x.toFixed(3) + ":" + y.toFixed(3);

// Keep the obstacle-free routes of the layout. Round only genuine elbows,
// leaving forks and crossings in their original positions.
export function treePaths(segments: Segment[]) {
  const markers = segments.flatMap((s) =>
    s.marker
      ? [
          {
            icon: s.marker,
            x: (s.x1 + s.x2) / 2,
            y: (s.y1 + s.y2) / 2,
          },
        ]
      : [],
  );
  const former = segments
    .filter((s) => s.former)
    .map((s) => "M" + s.x1 + "," + s.y1 + " L" + s.x2 + "," + s.y2)
    .join(" ");
  segments = segments.filter((s) => !s.former);
  const branches: string[] = [],
    couples: string[] = [],
    joints: Point[] = [];
  const ends = new Map<
    string,
    { center: Point; arms: { point: Point; other: Point; partner: boolean }[] }
  >();
  const lines = segments
    .filter((s) => s.x1 !== s.x2 || s.y1 !== s.y2)
    .map((s) => {
      const a = { x: s.x1, y: s.y1 },
        b = { x: s.x2, y: s.y2 };
      for (const [point, other] of [
        [a, b],
        [b, a],
      ]) {
        const id = key(point);
        const joint = ends.get(id) ?? { center: { ...point }, arms: [] };
        joint.arms.push({ point, other, partner: !!s.partner });
        ends.set(id, joint);
      }
      return { a, b, partner: s.partner };
    });
  const horizontal = new Map<number, Segment[]>();
  for (const s of segments)
    if (s.y1 === s.y2) {
      const row = horizontal.get(s.y1) || [];
      row.push(s);
      horizontal.set(s.y1, row);
    }
  for (const { center, arms } of ends.values()) {
    const { x, y } = center;
    const fork = horizontal
      .get(y)
      ?.some((s) => x > Math.min(s.x1, s.x2) && x < Math.max(s.x1, s.x2));
    if (fork || arms.length > 2) {
      if (!markers.some((p) => key(p) === key(center))) joints.push(center);
      continue;
    }
    if (arms.length !== 2) continue;
    const [a, b] = arms;
    if (
      a.partner !== b.partner ||
      a.other.x === b.other.x ||
      a.other.y === b.other.y
    )
      continue;
    const r = Math.min(
      19,
      ...arms.map(({ other }) => Math.hypot(other.x - x, other.y - y) / 2),
    );
    for (const { point, other } of arms) {
      point.x += Math.sign(other.x - x) * r;
      point.y += Math.sign(other.y - y) * r;
    }
    (a.partner ? couples : branches).push(
      `M${a.point.x},${a.point.y} Q${x},${y} ${b.point.x},${b.point.y}`,
    );
  }
  for (const { a, b, partner } of lines)
    (partner ? couples : branches).push(`M${a.x},${a.y} L${b.x},${b.y}`);
  return {
    former,
    branches: branches.join(" "),
    couples: couples.join(" "),
    markers,
    joints,
  };
}

// Explicit siblings without a shared parent in the graph need their own mark.
// Keep their line above the row instead of inventing a parent node.
export function siblingPaths(
  graph: import("./family-graph").FamilyGraph,
  positions: Record<string, Point>,
) {
  const lines: string[] = [];
  for (const [a, b] of graph.siblings) {
    const first = positions[a],
      second = positions[b];
    if (!first || !second) continue;
    if (
      [...(graph.parentsByChild.get(a) || [])].some((parent) =>
        graph.parentsByChild.get(b)?.has(parent),
      )
    )
      continue;
    if (first.y !== second.y) {
      lines.push(
        `M${first.x} ${first.y + NODE_HEIGHT / 2} L${second.x} ${second.y + NODE_HEIGHT / 2}`,
      );
      continue;
    }
    const left = Math.min(first.x, second.x),
      right = Math.max(first.x, second.x),
      y = first.y;
    lines.push(
      `M${left} ${y}v-12 q0 -12 12 -12 H${right - 12} q12 0 12 12 v12`,
    );
  }
  return lines.join(" ");
}

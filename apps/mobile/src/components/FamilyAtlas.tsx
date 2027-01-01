import { memo } from "react";
import { View } from "react-native";
import Svg, { Circle, Path, Rect, Text as Label } from "react-native-svg";
import outlines from "../../assets/atlas/outlines.json";
import { type City } from "../lib/family-map";

export const FamilyAtlas = memo(function FamilyAtlas({
  points,
  routes,
  focus,
  onSelect,
}: {
  points: City[];
  routes: [City, City][];
  focus?: City;
  onSelect: (city: City) => void;
}) {
  const targets = focus ? [focus] : points;
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const p of targets) {
    left = Math.min(p.x, left);
    right = Math.max(p.x, right);
    top = Math.min(p.y, top);
    bottom = Math.max(p.y, bottom);
  }
  const w = targets.length
    ? Math.max(focus ? 300 : 1400, (right - left) * 1.25, (bottom - top) * 2)
    : 36000;
  const h = w * 0.65;
  const x = targets.length ? (left + right - w) / 2 : -18000;
  const y = targets.length ? (top + bottom - h) / 2 : -h / 2;
  const scale = w / 320;
  const visible = (c: City) =>
    c.x >= x && c.y >= y && c.x <= x + w && c.y <= y + h;
  const paths = (outlines as [number, number, number, number, string][])
    .filter(([a, b, c, d]) => a <= x + w && b <= y + h && c >= x && d >= y)
    .map((r) => r[4])
    .join("");
  const used = new Set<City>();
  return (
    <View
      style={{
        aspectRatio: 320 / 208,
        width: "100%",
        overflow: "hidden",
        borderRadius: 18,
      }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Svg width="100%" height="100%" viewBox={x + " " + y + " " + w + " " + h}>
        <Rect x={x} y={y} width={w} height={h} fill="#d9eae8" />
        <Path
          d={paths}
          fill="#faf6e9"
          stroke="#a9b8a7"
          strokeWidth={scale}
          strokeLinejoin="round"
        />
        {routes.map(([a, b], i) => (
          <Path
            key={i}
            d={"M" + a.x + " " + a.y + "L" + b.x + " " + b.y}
            stroke="#994421"
            strokeWidth={scale * 2}
            strokeDasharray={[4 * scale, 3 * scale]}
          />
        ))}
        {points.map((c, i) => {
          if (!visible(c) || (focus && focus !== c)) return null;
          const label = String(i + 1);
          const r = scale * (label.length > 2 ? 15 : 11);
          const overlap = [...used].some(
            (p) => Math.hypot(p.x - c.x, p.y - c.y) < 2 * r,
          );
          if (!overlap) used.add(c);
          return (
            <Circle
              key={c.id}
              onPress={() => onSelect(c)}
              cx={c.x}
              cy={c.y}
              r={overlap ? 3 * scale : r}
              fill={overlap ? "#994421" : "#155a49"}
              stroke="white"
              strokeWidth={scale * 1.6}
            />
          );
        })}
        {points.map((c, i) =>
          used.has(c) ? (
            <Label
              key={c.id}
              x={c.x}
              y={c.y + scale * 4}
              fill="white"
              fontWeight="bold"
              fontSize={scale * 12}
              textAnchor="middle"
              onPress={() => onSelect(c)}
            >
              {String(i + 1)}
            </Label>
          ) : null,
        )}
        {used.size <= 5 &&
          [...used].map((c) => {
            const name = c.label.split(" · ")[0];
            const alignRight = c.x > x + w / 2;
            const dx = alignRight ? -17 : 17;
            return (
              <Label
                key={"name" + c.id}
                x={c.x + scale * dx}
                y={c.y + scale * 4}
                fontWeight="bold"
                fontSize={scale * 13}
                fill="#143d37"
                textAnchor={alignRight ? "end" : "start"}
                onPress={() => onSelect(c)}
              >
                {name.length > 17 ? name.slice(0, 16) + "…" : name}
              </Label>
            );
          })}
      </Svg>
    </View>
  );
});

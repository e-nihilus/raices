import { memo, useId } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Defs, G, Path, Pattern, Rect } from "react-native-svg";
import type { Person } from "@raices/shared";
import { Copy, colors } from "./ui";
import { NODE_WIDTH, NODE_HEIGHT, realFamilySegments } from "./family-layout";
import { treePaths } from "./tree-paths";
import type { FamilyGraph } from "./family-graph";

type Point = { x: number; y: number };
const branch = "#688b78",
  rose = "#ba6754";
type CoupleIconName = "heart" | "rings" | "broken";
function CoupleSymbol({ icon }: { icon: CoupleIconName }) {
  if (icon === "rings")
    return (
      <G>
        <Circle r={12} fill="#fffae9" stroke="#d4ae57" strokeWidth={1.4} />
        {[-3.7, 3.7].map((x) => (
          <G key={x}>
            <Circle
              cx={x}
              r={5.3}
              fill="none"
              stroke="#92590e"
              strokeWidth={2.8}
            />
            <Circle
              cx={x}
              r={5.3}
              fill="none"
              stroke="#f3bf38"
              strokeWidth={1.5}
            />
            <Path
              d={`M${x - 4} -3.4 q1.5 -1.9 4 -1.9`}
              fill="none"
              stroke="#fff1a1"
              strokeWidth={1.1}
            />
          </G>
        ))}
        <Path
          d="M1.3 1.8 Q0.5 4 -2 5"
          stroke="#92590e"
          strokeWidth={2.8}
          fill="none"
        />
        <Path
          d="M1.3 1.8 Q0.5 4 -2 5"
          stroke="#f3bf38"
          strokeWidth={1.5}
          fill="none"
        />
      </G>
    );
  return (
    <G>
      <Circle r={12} fill="#fff5ed" stroke="#dc9d86" strokeWidth={1.4} />
      <Path
        fill={icon === "broken" ? "#a74640" : rose}
        d={
          icon === "broken"
            ? "M-1 -5 C-5 -9 -12 -3 -6 2 L-2 6 L-0.6 1.4 L-3.5 -0.5 Z M1.5 -5 C6 -9 12 -3 6 2 L0 7 L2.1 0.6 L-0.6 -1 Z"
            : "M0 6.4 C-2 4.6 -7 1.5 -7 -2.2 C-7 -6.4 -2.3 -7.5 0 -4.1 C2.3 -7.5 7 -6.4 7 -2.2 C7 1.5 2 4.6 0 6.4Z"
        }
      />
    </G>
  );
}
export function CoupleIcon({
  icon,
  size = 28,
}: {
  icon: CoupleIconName;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="-13 -13 26 26">
      <CoupleSymbol icon={icon} />
    </Svg>
  );
}
export const TreePaper = memo(function TreePaper() {
  const id = "dots" + useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <View pointerEvents="none" style={{ position: "absolute", inset: 0 }}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id={id} patternUnits="userSpaceOnUse" width={24} height={24}>
            <Circle cx={12} cy={12} r={1} fill="#dbe4d9" />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
});

export const TreeLines = memo(function TreeLines({
  graph,
  positions,
  width,
  height,
  siblings,
}: {
  siblings: string;
  graph: FamilyGraph;
  positions: Record<string, Point>;
  width: number;
  height: number;
}) {
  const { branches, former, couples, markers, joints } = treePaths(
    realFamilySegments(graph, positions),
  );
  return (
    <Svg width={width} height={height}>
      {!!siblings && (
        <Path
          d={siblings}
          fill="none"
          stroke="#76678e"
          strokeWidth={2.6}
          strokeDasharray="6 6"
          strokeLinecap="round"
        />
      )}
      {!!branches && (
        <Path
          d={branches}
          stroke={branch}
          fill="none"
          strokeLinecap="round"
          strokeWidth={2.8}
        />
      )}
      {!!former && (
        <Path
          d={former}
          stroke="#975837"
          strokeDasharray="8 5"
          strokeWidth={2.8}
          fill="none"
        />
      )}
      {!!couples && (
        <Path
          d={couples}
          stroke={rose}
          fill="none"
          strokeLinecap="round"
          strokeWidth={2.8}
        />
      )}
      {joints.map((p, i) => (
        <Circle
          key={"j" + i}
          cx={p.x}
          cy={p.y}
          r={4.6}
          fill={branch}
          stroke="#f6f7ef"
          strokeWidth={1.5}
        />
      ))}
      {markers.map((p, i) => (
        <G key={"h" + i} x={p.x} y={p.y}>
          <CoupleSymbol icon={p.icon} />
        </G>
      ))}
    </Svg>
  );
});

const tints = [
  ["#dfecdf", "#315943"],
  ["#f8e2d3", "#85472e"],
  ["#e2e8f4", "#405579"],
  ["#f7edcb", "#755525"],
  ["#eee3ef", "#754c70"],
];
function monogram(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toLocaleUpperCase(
    "es",
  );
}
function Sprigs({ ink }: { ink: string }) {
  return (
    <Svg
      width={94}
      height={44}
      viewBox="0 0 94 44"
      style={{ position: "absolute" }}
    >
      {[false, true].map((flip) => (
        <G
          key={String(flip)}
          transform={flip ? "translate(94 0) scale(-1 1)" : undefined}
          fill={ink}
          opacity={0.75}
        >
          <Path
            d="M24 39 Q10 31 11 15"
            stroke={ink}
            strokeWidth={1.3}
            fill="none"
          />
          <Path d="M11 20 Q5 14 12 7 Q15 14 11 20 M14 29 Q4 27 3 19 Q11 20 14 29 M16 32 Q13 23 20 19 Q21 26 16 32 M22 38 Q12 39 8 33 Q16 31 22 38" />
        </G>
      ))}
    </Svg>
  );
}

export function MapPerson({
  person,
  point,
  reference,
  subtitle,
  inferredName,
  proposed,
  linked,
  onPress,
}: {
  person: Person;
  point: Point;
  reference: boolean;
  subtitle?: string;
  inferredName?: string;
  proposed?: boolean;
  linked?: boolean;
  onPress: () => void;
}) {
  const dark = reference && !proposed && !linked;
  const [tint, ink] =
    tints[
      Array.from(person.name).reduce(
        (sum, c) => (sum * 33 + c.charCodeAt(0)) >>> 0,
        0,
      ) % tints.length
    ];
  const name = inferredName || person.name;
  const role = reference ? "Tú" : subtitle;
  const border = proposed
    ? "#338458"
    : linked
      ? "#648bbc"
      : dark
        ? "#204939"
        : "#cddbcf";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        "Ver ficha de " + name,
        role,
        inferredName && "Apellidos deducidos por confirmar",
        proposed && "Ficha nueva",
      ]
        .filter(Boolean)
        .join(", ")}
      onPress={onPress}
      style={({ pressed }) => ({
        position: "absolute",
        left: point.x - NODE_WIDTH / 2,
        top: point.y,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        alignItems: "center",
        justifyContent: "center",
        gap: 3,
        borderRadius: 21,
        borderWidth: proposed || linked ? 2 : 1.2,
        borderColor: border,
        backgroundColor: proposed
          ? "#d4f1dc"
          : linked
            ? "#e0edff"
            : dark
              ? "#285442"
              : "#fffefa",
        boxShadow: "0 3px 7px rgba(34,67,48,0.09)",
        opacity: pressed ? 0.78 : 1,
      })}
    >
      <View
        style={{
          width: 94,
          height: 44,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Sprigs ink={dark ? "#f6dda2" : proposed || linked ? border : ink} />
        <View
          style={{
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: dark ? "#f6e5bb" : tint,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Copy
            kind="heading"
            fixed maxFontSizeMultiplier={1.15}
            style={{
              color: dark ? colors.primary : ink,
              fontSize: 21,
              lineHeight: 25,
              paddingTop: 4,
            }}
          >
            {monogram(person.name)}
          </Copy>
        </View>
      </View>
      <Copy
        kind="label"
        numberOfLines={2}
        fixed maxFontSizeMultiplier={1.15}
        style={{
          fontSize: 14,
          lineHeight: 17,
          textAlign: "center",
          width: 130,
          color: dark ? "#fffefa" : "#203a30",
        }}
      >
        {inferredName ? "* " : ""}
        {name}
      </Copy>
      {!!role && (
        <Copy
          numberOfLines={1}
          fixed maxFontSizeMultiplier={1.15}
          style={{
            fontFamily: "JakartaSemi",
            fontSize: 11.5,
            lineHeight: 16,
            textAlign: "center",
            width: 130,
            color: dark ? "#f8dfa7" : "#536c60",
          }}
        >
          {role}
        </Copy>
      )}
    </Pressable>
  );
}

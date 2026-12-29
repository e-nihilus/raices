import { memo, useId } from "react";
import { View } from "react-native";
import Svg, {
  Circle,
  Defs,
  G,
  Path,
  Pattern,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { useDevice } from "../state/DevicePreferences";

// A small repeating tile keeps the number of paths independent of screen size.
const fibers = Array.from({ length: 180 }, (_, i) => {
  const x = (i * 43.27) % 96;
  const y = (i * i * 7.13) % 96;
  return `M${x.toFixed(1)} ${y.toFixed(1)}l${(Math.cos(i) * 2.4).toFixed(1)} ${Math.sin(i * 3.7).toFixed(1)}`;
}).join("");

const Paper = memo(function Paper() {
  const { dark, palette } = useDevice();
  const id = "paper" + useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <Svg width="100%" height="100%">
      <Defs>
        <RadialGradient id={id} cx="50%" cy="48%" rx="68%" ry="74%">
          <Stop offset="0%" stopColor={dark ? palette.soft : "#fffdf4"} />
          <Stop offset="58%" stopColor={dark ? "#1c342c" : "#f8f6e8"} />
          <Stop offset="100%" stopColor={dark ? "#10271f" : "#dce8d7"} />
        </RadialGradient>
        <Pattern
          id={id + "grain"}
          patternUnits="userSpaceOnUse"
          width={96}
          height={96}
        >
          <Path
            d={fibers}
            stroke={dark ? "#fff6cf" : "#94733e"}
            strokeOpacity={0.09}
            strokeWidth={0.6}
            strokeLinecap="round"
          />
          {Array.from({ length: 16 }, (_, i) => (
            <Circle
              key={i}
              cx={12 + (i % 4) * 24}
              cy={12 + Math.floor(i / 4) * 24}
              r={0.9}
              fill={palette.primary}
              fillOpacity={0.085}
            />
          ))}
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
      <Rect width="100%" height="100%" fill={`url(#${id}grain)`} />
    </Svg>
  );
});

// Position, angle and size along the two stems, starting at the corner.
const leaves = [
  [24, 32, -19, 1],
  [41, 46, 60, 1.1],
  [61, 60, -39, 1.2],
  [81, 69, 48, 1],
  [100, 75, -45, 1.05],
  [126, 80, 31, 0.94],
  [143, 82, -34, 0.86],
  [156, 82, -5, 0.92],
  [28, 62, 115, 1],
  [35, 83, 37, 1],
  [39, 105, 121, 0.93],
  [39, 124, 48, 0.92],
  [35, 145, 95, 0.8],
];

const Sprig = memo(function Sprig({
  size,
  ink,
}: {
  size: number;
  ink: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 220 220">
      <G fill={ink}>
        <Path d="M0 0 Q54 86 165 82 Q54 91 0 7Z M9 15 Q55 87 32 157 Q49 87 5 15Z" />
        {leaves.map(([x, y, angle, scale], i) => (
          <G
            key={i}
            transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}
          >
            <Path d="M0 0 C15 -5 19 -17 55 -9 Q25 -10 0 0Z" />
            <Path fillOpacity={0.67} d="M0 1 Q26 -8 55 -9 C36 -4 28 11 0 1Z" />
          </G>
        ))}
        <Circle cx={107} cy={87} r={5} />
        <Circle cx={116} cy={93} r={3.5} />
        <Circle cx={29} cy={94} r={4} />
      </G>
    </Svg>
  );
});

type PaperProps = {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
};

export function TreePaper({ width, height, offsetX, offsetY }: PaperProps) {
  const { dark, prefs, reduced } = useDevice();
  if (prefs.contrast) return null;
  const size = Math.min(290, width * 0.36, height * 0.54);
  const drift = (offset: number) =>
    reduced ? 0 : size * 0.05 * Math.tanh(offset / 260);
  return (
    <View pointerEvents="none" style={{ position: "absolute", inset: 0 }}>
      <Paper />
      {[-1, 1].flatMap((x) =>
        [-1, 1].map((y) => (
          <View
            key={`${x},${y}`}
            style={{
              position: "absolute",
              ...(x === 1 ? { left: -size * 0.1 } : { right: -size * 0.1 }),
              ...(y === 1 ? { top: -size * 0.1 } : { bottom: -size * 0.1 }),
              opacity: x === y ? 0.08 : 0.055,
              transform: [
                { translateX: drift(offsetX) },
                { translateY: drift(offsetY) },
                { scaleX: x },
                { scaleY: y },
              ],
            }}
          >
            <Sprig size={size} ink={dark ? "#e1edba" : "#28583c"} />
          </View>
        )),
      )}
    </View>
  );
}

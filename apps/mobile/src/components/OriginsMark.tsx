import Svg, { G, Path } from "react-native-svg";

const branch = "M37 33C20 34 12 24 12 10C29 10 38 18 37 33ZM26 46C13 50 4 44 2 32C15 29 24 35 26 46ZM3 58C17 58 29 64 33 78Q11 82 3 58Z";

export function OriginsMark({ color }: { color: string }) {
  return (
    <Svg width={36} height={36} viewBox="0 0 100 100" aria-hidden>
      <G fill={color}>
        <Path d="M50 0C37 11 38 24 50 31C62 24 63 11 50 0ZM43 43a7 7 0 1 0 14 0a7 7 0 1 0 -14 0ZM16 52Q38 51 50 65Q62 51 84 52C51 63 45 84 77 89Q50 102 23 89C55 84 49 63 16 52Z" />
        <Path d={branch} />
        <Path transform="translate(100 0) scale(-1 1)" d={branch} />
      </G>
    </Svg>
  );
}

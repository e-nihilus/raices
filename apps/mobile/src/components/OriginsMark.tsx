import Svg, { G, Path } from "react-native-svg";
export function OriginsMark({ color }: { color: string }) {
  return (
    <Svg width={36} height={36} viewBox="0 0 48 48" aria-hidden>
      <G fill={color}>
        <Path d="M24 18Q14 10 24 1Q34 10 24 18ZM23 24Q22 21 17 18Q22 19 24 21Q26 19 31 18Q26 21 25 24L26 30Q30 26 37 26Q25 30 26 36Q27 40 36 43Q29 43 24 40Q19 43 12 43Q21 40 22 36Q23 30 11 26Q18 26 22 30Z" />
        {[false, true].map((f) => (
          <G
            key={String(f)}
            transform={f ? "translate(48) scale(-1 1)" : undefined}
          >
            <Path d="M17 17Q6 17 6 7Q16 6 17 17ZM16 23Q5 27 1 17Q11 14 16 23ZM16 31Q10 40 3 33Q7 26 16 31Z" />
          </G>
        ))}
      </G>
    </Svg>
  );
}

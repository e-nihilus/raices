export const light = {
  bg: "#F8F8F3",
  card: "#FFFFFF",
  ink: "#1A3029",
  muted: "#50635C",
  primary: "#155C48",
  accent: "#155C48",
  pressed: "#104838",
  mint: "#E5F0E9",
  soft: "#F0F4EF",
  line: "#DCE5DF",
  control: "#74867D",
  onAccent: "#FFFFFF",
  dangerFill: "#A32933",
  dangerPressed: "#7D1E27",
  dangerSurface: "#FCEAEC",
  info: "#28547E",
  infoSurface: "#E5EFFB",
  conflictSurface: "#F4E9F5",
  warm: "#F9EDDF",
  recording: "#B62836",
  error: "#A82B31",
  warning: "#86451F",
  pending: "#375678",
  conflict: "#743975",
  success: "#146141",
  danger: "#A32933",
};
export const night: typeof light = {
  bg: "#101914",
  card: "#1C2922",
  ink: "#F4F8F2",
  muted: "#C0CEC5",
  primary: "#ABE3BF",
  accent: "#30654D",
  pressed: "#214C39",
  mint: "#304E3E",
  soft: "#273C32",
  line: "#41574A",
  control: "#8DA69A",
  onAccent: "#FFFFFF",
  dangerFill: "#A32933",
  dangerPressed: "#7D1E27",
  dangerSurface: "#48262D",
  info: "#B7DAFF",
  infoSurface: "#20374D",
  conflictSurface: "#412D44",
  warm: "#413429",
  recording: "#FFA4AE",
  error: "#FFA5A5",
  warning: "#FFC996",
  pending: "#AFD3FF",
  conflict: "#F5BAF6",
  success: "#9BEAB5",
  danger: "#FFABAD",
};
export type Palette = typeof light;
export type Tone =
  | "recording"
  | "error"
  | "success"
  | "pending"
  | "conflict"
  | "warning"
  | "info"
  | "danger";

const strongLight: Palette = {
  ...light,
  ink: "#000000",
  muted: "#15231A",
  line: "#34483C",
  control: "#34483C",
  primary: "#103423",
  accent: "#103423",
  pressed: "#082518",
  warning: "#662B0C",
  success: "#0D452B",
  error: "#781621",
  danger: "#711521",
  recording: "#7F1724",
  dangerFill: "#711521",
  dangerPressed: "#521019",
  pending: "#203C5D",
  info: "#14385C",
  conflict: "#552356",
};
const strongNight: Palette = {
  ...night,
  ink: "#FFFFFF",
  muted: "#FAFFFA",
  line: "#B8CDBF",
  control: "#B8CDBF",
  primary: "#CCFFDC",
  accent: "#18412D",
  pressed: "#103423",
  warning: "#FFE3BD",
  success: "#CCFFDC",
  error: "#FFDBDB",
  danger: "#FFDBDB",
  recording: "#FFDBDB",
  dangerFill: "#711521",
  dangerPressed: "#521019",
  pending: "#DAEBFF",
  info: "#DAEBFF",
  conflict: "#FFE2FF",
};
export function paletteFor(dark: boolean, contrast: boolean): Palette {
  return dark
    ? contrast
      ? strongNight
      : night
    : contrast
      ? strongLight
      : light;
}

const surfaceByTone = {
  recording: "dangerSurface",
  error: "dangerSurface",
  danger: "dangerSurface",
  warning: "warm",
  success: "mint",
  pending: "infoSurface",
  info: "infoSurface",
  conflict: "conflictSurface",
} as const;
export function toneColors(palette: Palette, tone: Tone) {
  return {
    color: palette[tone],
    backgroundColor: palette[surfaceByTone[tone]],
  };
}

export function selectionColors(palette: Palette, selected: boolean) {
  return selected
    ? { backgroundColor: palette.primary, color: palette.card }
    : { backgroundColor: palette.soft, color: palette.primary };
}

export function textFamily(family: string | undefined, simple: boolean) {
  if (!simple) return family;
  return family === "JakartaSemi" || family?.startsWith("Newsreader")
    ? "JakartaSemi"
    : "Jakarta";
}

export const colors = light;
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  section: 24,
  wide: 32,
  hero: 40,
  target: 48,
};
export const radius = { control: 14, card: 18, sheet: 24 };

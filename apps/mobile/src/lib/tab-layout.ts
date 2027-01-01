export const tabs = [
  { name: "index", title: "Grabar", icon: "mic" },
  { name: "memories", title: "Recuerdos", icon: "book-open" },
  { name: "family", title: "Familia", icon: "users" },
  { name: "archive", title: "Archivo IA", icon: "search" },
] as const;

export function tabLayout(
  width: number,
  height: number,
  scale: number,
  fontScale: number,
  insets: { left: number; right: number; bottom: number },
) {
  const edge = Math.max(insets.left, insets.right);
  const slot = (width - 2 * edge) / tabs.length;
  const bottom = Math.max(insets.bottom, 8);
  const requested = (width < 375 ? 11.5 : 12.5) * scale;
  // «Recuerdos» measures 5.24 em in Jakarta SemiBold. Leave room for rounding.
  const labelEm = 5.35;
  const horizontal =
    (width >= 768 || width > height) &&
    slot >= 48 + requested * fontScale * labelEm;
  const available = Math.max(1, slot - (horizontal ? 48 : 4));
  const fontSize = Math.min(requested, available / (labelEm * fontScale));
  const lineHeight = Math.min(17 * scale, fontSize * 1.6);
  return {
    bottom,
    edge,
    horizontal,
    fontSize,
    lineHeight,
    labelWidth: horizontal ? undefined : available,
    height: bottom + 44 + Math.max(18, Math.ceil(lineHeight * fontScale)),
  };
}

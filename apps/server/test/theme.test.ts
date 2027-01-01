import test from "node:test";
import assert from "node:assert/strict";
import {
  paletteFor,
  selectionColors,
  textFamily,
  toneColors,
} from "../../mobile/src/components/theme.ts";

function luminance(hex: string) {
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)!
    .map((channel) => {
      const v = parseInt(channel, 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
for (const dark of [false, true])
  for (const contrast of [false, true]) {
    const palette = paletteFor(dark, contrast);
    test(`contraste de texto, estados y selección · ${dark ? "oscuro" : "claro"} · ${contrast ? "alto" : "normal"}`, () => {
      const failures: string[] = [];
      const check = (ink: string, bg: string, min = contrast ? 7 : 4.5) => {
        const a = luminance(ink),
          b = luminance(bg);
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < min)
          failures.push(ink + " sobre " + bg + " da " + ratio.toFixed(2));
      };
      for (const bg of [
        palette.card,
        palette.bg,
        palette.mint,
        palette.soft,
        palette.warm,
        palette.dangerSurface,
        palette.infoSurface,
        palette.conflictSurface,
      ]) {
        for (const ink of [palette.ink, palette.muted, palette.primary])
          check(ink, bg);
      }
      for (const tone of [
        "error",
        "danger",
        "info",
        "pending",
        "conflict",
        "recording",
        "success",
        "warning",
      ] as const) {
        const { color, backgroundColor } = toneColors(palette, tone);
        for (const bg of [
          backgroundColor,
          palette.card,
          palette.bg,
          palette.soft,
          palette.mint,
        ])
          check(color, bg);
      }
      for (const selected of [true, false]) {
        const { color, backgroundColor } = selectionColors(palette, selected);
        check(color, backgroundColor);
      }
      for (const bg of [
        palette.dangerFill,
        palette.dangerPressed,
        palette.accent,
        palette.pressed,
      ])
        check(palette.onAccent, bg);
      check(palette.control, palette.card, 3);
      assert.deepEqual(failures, []);
    });
  }
test("la letra sencilla respeta el peso de los títulos y sustituye las cursivas y las fuentes personalizadas", () => {
  for (const name of ["Newsreader", "NewsreaderItalic", "JakartaSemi"]) {
    assert.equal(textFamily(name, true), "JakartaSemi");
    assert.equal(textFamily(name, false), name);
  }
  for (const name of ["Jakarta", "Georgia", undefined])
    assert.equal(textFamily(name, true), "Jakarta");
});

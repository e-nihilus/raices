import test from "node:test";
import assert from "node:assert/strict";
import { tabLayout, tabs } from "../../mobile/src/lib/tab-layout.ts";

const edges = { left: 0, right: 0, bottom: 0 };
test("la barra vuelve a su altura sin conservar máximos anteriores", () => {
  assert.deepEqual(
    tabs.map((tab) => tab.name),
    ["index", "memories", "family", "archive"],
  );
  for (const [width, height] of [
    [320, 640],
    [768, 1024],
  ]) {
    assert.deepEqual(
      [1, 1.15, 1.3, 1.15, 1].map(
        (scale) => tabLayout(width, height, scale, 1, edges).height,
      ),
      [70, 72, 75, 72, 70],
    );
  }
});
test("el ancho de cada pestaña descuenta el área segura y la escala del sistema", () => {
  const insets = { left: 44, right: 12, bottom: 34 };
  for (const fontScale of [1, 1.2, 1.6, 2, 3]) {
    for (const [width, height] of [
      [320, 640],
      [375, 812],
      [640, 320],
      [768, 1024],
      [1024, 768],
    ]) {
      const safe = width > height ? insets : edges;
      const layout = tabLayout(width, height, 1.3, fontScale, safe);
      const slot = (width - 2 * Math.max(safe.left, safe.right)) / 4;
      assert.ok(
        layout.fontSize * fontScale * 5.24 + (layout.horizontal ? 48 : 4) <=
          slot,
      );
      assert.ok(
        layout.lineHeight * fontScale + 44 + layout.bottom <= layout.height,
      );
      assert.equal(layout.bottom, safe === edges ? 8 : 34);
    }
  }
});
test("en horizontal el icono solo se sitúa al lado cuando hay espacio", () => {
  assert.equal(tabLayout(768, 1024, 1.3, 1, edges).horizontal, true);
  assert.equal(tabLayout(768, 1024, 1.3, 2, edges).horizontal, false);
  assert.equal(tabLayout(400, 350, 1.3, 1, edges).horizontal, false);
  assert.equal(tabLayout(390, 844, 1.3, 1, edges).fontSize, 16.25);
});

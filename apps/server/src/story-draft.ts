import type { Paragraph } from "@raices/shared";
import { fingerprint } from "./evidence.ts";

type Correction = { id: string; anchor: string; text: string };
type Draft = { selected: string[]; corrections: Correction[] };

// Older drafts stored only an array of selected claim IDs.
export function storyDraft(raw: string | undefined, paragraphs: Paragraph[]) {
  const saved = raw ? JSON.parse(raw) : paragraphs.map((p) => p.id);
  const draft: Draft = Array.isArray(saved)
    ? { selected: saved, corrections: [] }
    : saved;
  const byId = new Map(paragraphs.map((p) => [p.id, p]));
  const anchors = new Map<string, Paragraph[]>();
  const anchor = (p: Paragraph) =>
    fingerprint([p.segment ? "audio" : "document", p.source, p.text]);
  for (const p of paragraphs) {
    const key = anchor(p);
    const group = anchors.get(key) ?? [];
    group.push(p);
    anchors.set(key, group);
  }
  // Reprocessing can replace claim IDs. Only carry an edit across a unique,
  // identical quotation in the same source. Never expose a withdrawn source.
  const selected = new Set(draft.selected);
  for (const edit of draft.corrections) {
    const exact = byId.get(edit.id);
    const matches = anchors.get(edit.anchor);
    const p =
      exact && anchor(exact) === edit.anchor
        ? exact
        : matches?.length === 1
          ? matches[0]
          : undefined;
    if (!p || p.correction) continue;
    if (selected.delete(edit.id)) selected.add(p.id);
    edit.id = p.id;
    p.correction = edit.text;
  }
  return {
    selected: [...selected],
    change(id: string, text: string) {
      const p = byId.get(id);
      if (!p) return false;
      const key = anchor(p);
      draft.corrections = draft.corrections.filter(
        (e) => e.id !== id || e.anchor !== key,
      );
      if (text) draft.corrections.push({ id, anchor: key, text });
      p.correction = text || undefined;
      return true;
    },
    serialize(ids: string[]) {
      return JSON.stringify(
        draft.corrections.length
          ? { selected: ids, corrections: draft.corrections }
          : ids,
      );
    },
  };
}

import {
  noteCountLimit,
  noteTextLimit,
  type RecordingNote,
} from "@raices/shared";

type Pad = { notes: RecordingNote[]; draft?: RecordingNote };

// Owned by the recording session. Typing only updates the editor, and the
// recorder can snapshot the latest draft even when stopped from the mini bar.
export function createRecordingNotes() {
  let pad: Pad = { notes: [] };
  const listeners = new Set<() => void>();
  function update(next: Pad) {
    pad = next;
    for (const notify of listeners) notify();
  }
  function collect() {
    const text = pad.draft?.text.trim();
    return text && pad.draft
      ? [...pad.notes, { at: pad.draft.at, text }]
      : pad.notes;
  }
  return {
    snapshot: () => pad,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    edit(text: string, at: number) {
      if (pad.notes.length >= noteCountLimit || !Number.isFinite(at) || at < 0)
        return;
      update({
        notes: pad.notes,
        draft: text
          ? {
              at: pad.draft?.at ?? at,
              text: text.slice(0, noteTextLimit),
            }
          : undefined,
      });
    },
    add() {
      update({ notes: collect() });
    },
    remove(note: RecordingNote) {
      update({ ...pad, notes: pad.notes.filter((item) => item !== note) });
    },
    forSave() {
      const notes = collect();
      return notes.length ? notes : undefined;
    },
    reset() {
      update({ notes: [] });
    },
  };
}

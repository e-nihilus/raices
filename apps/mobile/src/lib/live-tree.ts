import {
  checkVoiceBatch,
  voiceChange,
  previewLinks,
  coupleType,
  relationshipIdentityKey,
  type Person,
  type Relationship,
  type VoiceDraft,
  type VoiceBatch,
} from "@raices/shared";

// Build a fresh, disposable projection. A later correction can remove any earlier suggestion.
export function liveProjection(
  people: Person[],
  relations: Relationship[],
  draft: VoiceDraft | null,
) {
  const nodes = new Map(
    draft?.people.map((p, i) => [
      p.key,
      { ...p, id: p.existingId || "new-" + i },
    ]),
  );
  let edges = [...relations];
  const all = [...people],
    added = new Set<string>(),
    touched = new Set<string>();
  let pending = 0;
  let remaining = [...(draft?.links || [])];
  // Process outward from the existing tree even when grandchildren were mentioned first.
  while (remaining.length) {
    const next: typeof remaining = [];
    for (const link of remaining) {
      const from = nodes.get(link.from),
        to = nodes.get(link.to);
      if (!from || !to) {
        pending++;
        continue;
      }
      const relation = voiceChange(edges, {
        fromId: from.id,
        toId: to.id,
        type: link.type,
      });
      if (
        relation.previousType
          ? coupleType(relation.previousType) === coupleType(relation.type)
          : edges.some(
              (r) =>
                relationshipIdentityKey(r) ===
                relationshipIdentityKey(relation),
            )
      )
        continue;
      const fresh = [from, to].filter((n) => !n.existingId && !added.has(n.id));
      if (fresh.length === 2) {
        next.push(link);
        continue;
      }
      const batch: VoiceBatch = {
        id: "preview",
        people: fresh.map((n) => ({
          id: n.id,
          name: n.name,
          allowDuplicate: false,
        })),
        links: [relation],
      };
      if (checkVoiceBatch(all, edges, batch)) {
        next.push(link);
        continue;
      }
      for (const n of fresh) {
        all.push({ id: n.id, name: n.name, aliases: [], candidateIds: [] });
        added.add(n.id);
      }
      touched.add(from.id);
      touched.add(to.id);
      edges = previewLinks(edges, [relation]);
    }
    if (next.length === remaining.length) {
      pending += next.length;
      break;
    }
    remaining = next;
  }
  return { people: all, relationships: edges, added, touched, pending };
}

// Coalesce speech while a request is running. Only the newest queued snapshot runs next.
export function liveUpdates<T>(
  fetchDraft: (text: string) => Promise<T>,
  render: (draft: T) => void,
  failed: () => void,
  delay = 4000,
) {
  let queued = "",
    previous = "",
    running = false,
    stopped = false,
    nextAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function pump() {
    if (stopped || running || !queued || timer) return;
    const wait = nextAt - Date.now();
    if (wait > 0) {
      timer = setTimeout(() => {
        timer = undefined;
        void pump();
      }, wait);
      return;
    }
    running = true;
    const text = queued;
    previous = text;
    queued = "";
    nextAt = Date.now() + delay;
    try {
      const result = await fetchDraft(text);
      if (!stopped) render(result);
    } catch {
      if (!stopped) {
        previous = "";
        failed();
      }
    } finally {
      running = false;
      void pump();
    }
  }
  return {
    update(text: string) {
      if (stopped) return;
      queued = text === previous ? "" : text;
      void pump();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

export type Passage = { text: string; start: number; end: number };

// One instance per recording. Neither the audio queue nor the text is persisted.
export class SessionTranscript {
  private controller = new AbortController();
  private entries: Passage[] = [];
  private jobs = new Set<Promise<void>>();
  incomplete = false;

  append(at: number, transcribe: (signal: AbortSignal) => Promise<Passage[]>) {
    const { signal } = this.controller;
    if (signal.aborted) return;
    if (this.jobs.size >= 3) {
      this.incomplete = true;
      return;
    }
    const job = transcribe(signal)
      .then((parts) => {
        if (signal.aborted) return;
        for (const { text, start, end } of parts) {
          if (
            !text.trim() ||
            !Number.isFinite(start) ||
            !Number.isFinite(end) ||
            start < 0 ||
            end < start
          ) {
            this.incomplete = true;
            continue;
          }
          this.entries.push({
            text: text.trim(),
            start: at + start,
            end: at + end,
          });
        }
      })
      .catch(() => {
        this.incomplete = true;
      })
      .finally(() => this.jobs.delete(job));
    this.jobs.add(job);
    return job;
  }

  async read() {
    await Promise.all(this.jobs);
    return this.entries.slice().sort((a, b) => a.start - b.start);
  }

  clear() {
    this.controller.abort();
    this.entries = [];
    this.jobs.clear();
  }
}

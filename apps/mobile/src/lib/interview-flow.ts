export type VoiceWindow = {
  last: number;
  active: number;
  heard: boolean;
  quietSince: number | null;
};
export const initialWindow = (): VoiceWindow => ({
  last: 0,
  active: 0,
  heard: false,
  quietSince: null,
});
// Only count elapsed recorder time. A suspended app must not turn a gap in
// level measurements into evidence of silence.
export function voiceWindow(
  prev: VoiceWindow,
  ms: number,
  db: number | undefined,
  pauseMs: number,
) {
  const elapsed = ms - prev.last;
  const reliable = elapsed >= 0 && elapsed <= 1000 && Number.isFinite(db);
  const active = reliable && ms >= 650 && db! > -44 ? prev.active + elapsed : 0;
  const heard = prev.heard || active >= 500;
  const quietSince =
    reliable && heard && db! < -49 ? (prev.quietSince ?? ms) : null;
  const next = { last: ms, active, heard, quietSince };
  return {
    next,
    advance: quietSince !== null && ms - quietSince >= pauseMs,
    remaining:
      quietSince === null
        ? null
        : Math.ceil((pauseMs - ms + quietSince) / 1000),
  };
}
export function interruption(
  previous: number,
  ms: number,
  db: number,
  echoCancellation: boolean,
) {
  if (!echoCancellation || ms < 850 || db < -31) return 0;
  return previous + 1;
}

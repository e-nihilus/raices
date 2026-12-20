// On native, interrupt explicitly to avoid changing the playback audio session.
export function monitorInterruption(
  _interrupt: () => void,
  _unavailable: () => void,
) {
  return () => {};
}

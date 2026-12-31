type Sample = {
  durationMillis: number;
  isRecording: boolean;
  metering?: number;
  inputRevision?: number;
};

// One clock per recorder. React consumers select the smallest snapshot they
// need, so metering changes only refresh the waveform.
export function createRecordingClock() {
  let current: Sample = { durationMillis: 0, isRecording: false };
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    sample: () => current,
    seconds: () => Math.floor(current.durationMillis / 1000),
    running: () => current.isRecording,
    publish({ durationMillis, isRecording, metering, inputRevision }: Sample) {
      if (
        durationMillis === current.durationMillis &&
        isRecording === current.isRecording &&
        inputRevision === current.inputRevision &&
        metering === current.metering
      )
        return;
      current = { durationMillis, isRecording, metering, inputRevision };
      for (const notify of listeners) notify();
    },
  };
}

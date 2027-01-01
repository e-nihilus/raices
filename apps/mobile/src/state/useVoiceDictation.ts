import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { request } from "../lib/api";
import { removeAudio } from "../lib/audio-files";
import { useLibrary } from "./LibraryProvider";

import { type VoiceRun } from "../lib/voice-request";

async function discardAudio(uri: string) {
  if (Platform.OS === "web") URL.revokeObjectURL(uri);
  else await removeAudio(uri).catch(() => {});
}

export function useVoiceDictation(
  run: VoiceRun,
  updateInput: React.Dispatch<React.SetStateAction<string>>,
  player: ReturnType<typeof useAudioPlayer>,
) {
  const lib = useLibrary();
  const [recording, setRecording] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 500);
  const active = useRef(false);
  const pending = useRef<string | null>(null);
  const [retry, setRetry] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (pending.current) void discardAudio(pending.current);
      if (active.current) {
        void recorder
          .stop()
          .then(() => {
            if (recorder.uri) return discardAudio(recorder.uri);
          })
          .catch(() => {});
        void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      }
    };
  }, [recorder]);
  const start = () =>
    run("Preparando micrófono…", async () => {
      player.pause();
      if (lib.recording)
        throw new Error("Termina antes la grabación en curso.");
      if (!(await AudioModule.requestRecordingPermissionsAsync()).granted)
        throw new Error("Permite el acceso al micrófono para dictar.");
      if (!mounted.current) return;
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      try {
        await recorder.prepareToRecordAsync();
        if (!mounted.current) {
          await setAudioModeAsync({ allowsRecording: false });
          return;
        }
        recorder.record();
        active.current = true;
        setRecording(true);
      } catch (e) {
        await setAudioModeAsync({ allowsRecording: false });
        throw e;
      }
    });
  const transcribePending = async () => {
    const uri = pending.current;
    if (!uri) return;
    try {
      const body = new FormData();
      if (Platform.OS === "web")
        body.append("audio", await (await fetch(uri)).blob(), "arbol.webm");
      else
        body.append("audio", {
          uri,
          name: "arbol.m4a",
          type: "audio/mp4",
        } as unknown as Blob);
      const result = await request<{ text: string }>("/review/transcribe", {
        method: "POST",
        body,
      });
      updateInput((previous) =>
        [previous, result.text].filter(Boolean).join(" "),
      );
    } catch (error) {
      setRetry(true);
      throw error;
    }
    pending.current = null;
    setRetry(false);
    await discardAudio(uri);
  };
  const stop = (discard: boolean) =>
    run(discard ? "Cancelando…" : "Transcribiendo…", async () => {
      try {
        await recorder.stop();
      } finally {
        active.current = false;
        setRecording(false);
        await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      }
      const uri = recorder.uri;
      if (!uri) throw new Error("No se encontró el audio.");
      if (discard || !mounted.current) return discardAudio(uri);
      pending.current = uri;
      await transcribePending();
    });

  function discardPending() {
    if (pending.current) void discardAudio(pending.current);
    pending.current = null;
    setRetry(false);
  }
  return {
    recording,
    state,
    retry,
    start,
    stop,
    discardPending,
    retryTranscription: () => run("Transcribiendo…", transcribePending),
  };
}

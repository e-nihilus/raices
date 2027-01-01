import type { InterviewPlan } from "../lib/interview-plan";
import { useState, useRef, useEffect } from "react";
import { Platform } from "react-native";
import type { Conversation, Library } from "@raices/shared";
import { apiUrl, request } from "../lib/api";
import { releaseAudio, removeAudio } from "../lib/audio-files";
import type { LibraryStore } from "../lib/library-store";
import { createRecordingNotes } from "../lib/recording-notes";
import { useRecordingQuality } from "./useRecordingQuality";
import { createRecordingClock } from "../lib/recording-clock";
import {
  recordingPilot,
  updateMarks,
  type Mark,
  type MarkAction,
} from "../lib/recording-actions";
import { useListenVoice } from "./useListenVoice";
import { useAudioSave } from "./useAudioSave";
import { finalizeRecorder } from "../lib/audio-finalization";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import * as DocumentPicker from "expo-document-picker";
import { router, type Href } from "expo-router";

type Options = {
  store: LibraryStore;
  data: Library;
  user: string | null;
  demo: boolean;
  loaded: boolean;
  autoSend: boolean;
  setDemo: (demo: boolean) => void;
  setError: (message: string) => void;
  run: (work: () => Promise<void>) => Promise<void>;
  send: (item: Conversation, automatic?: boolean) => Promise<void>;
};
export function useLibraryRecording({
  store,
  data,
  user,
  demo,
  loaded,
  autoSend,
  setDemo,
  setError,
  run,
  send,
}: Options) {
  const { scope, commit, loadedIdentity } = store;
  const [busy, setBusy] = useState(false),
    [recording, setRecording] = useState(false),
    [bookmarks, setBookmarks] = useState<number[]>([]);
  const [recordingNotes] = useState(createRecordingNotes);
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const actionLock = useRef(false);
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    numberOfChannels: 1,
    bitRate: 64000,
    sampleRate: 32000,
    directory: "document",
    isMeteringEnabled: true,
  });
  const [clock] = useState(createRecordingClock);
  const recordingSubject = useRef<string | undefined>(undefined);
  const audioSave = useAudioSave({
    owner: user ?? "local",
    scope,
    commit,
    warn: setError,
    saved: (item, allowSend) => {
      recordingNotes.reset();
      setDemo(false);
      setParticipantIds([]);
      if (
        allowSend &&
        apiUrl &&
        user &&
        loadedIdentity.current === user &&
        autoSend
      )
        void run(() => send(item, true));
    },
    discarded: () => {
      resetMarks();
      setParticipantIds([]);
      recordingSubject.current = undefined;
      router.replace("/");
    },
  });
  const save = (
    source: string | (() => Promise<string>),
    duration: number,
    mimeType: string,
    options: {
      interview?: boolean;
      plan?: InterviewPlan;
      participants?: string[];
      assistantRanges?: Conversation["assistantRanges"];
      subject?: string;
      defer?: boolean;
    } = {},
  ) =>
    audioSave.begin(
      source,
      {
        title: options.interview
          ? "Una entrevista familiar"
          : "Una conversación familiar",
        duration,
        status: "local",
        summary: "",
        error: null,
        mimeType,
        segments: [],
        claims: [],
        events: [],
        recordingNotes: options.interview
          ? undefined
          : recordingNotes.forSave(),
        bookmarks: options.interview
          ? []
          : marks.current.map((mark) => mark.at),
        assistantRanges: options.assistantRanges,
        participantIds: options.participants ?? participantIds,
      },
      options.subject,
      options.defer,
      options.plan,
    );
  const pilot = recordingPilot(
    process.env.EXPO_PUBLIC_LISTEN_PILOT,
    Platform.OS,
    demo ? null : user,
    __DEV__,
  );
  const marks = useRef<Mark[]>([]);
  const [markMessage, setMarkMessage] = useState("");
  function resetMarks() {
    recordingNotes.reset();
    marks.current = [];
    setBookmarks([]);
    setMarkMessage("");
  }
  function bookmark(action: MarkAction | "remove", at: number, byVoice = true) {
    const result = updateMarks(marks.current, action, at, byVoice);
    marks.current = result.marks;
    setBookmarks(result.marks.map((mark) => mark.at));
    setMarkMessage(result.message);
    return result.message;
  }
  const discardTake = async (uri?: string | null) => {
    try {
      if (uri) {
        if (Platform.OS === "web") releaseAudio(uri);
        else await removeAudio(uri);
      }
    } finally {
      resetMarks();
      recordingSubject.current = undefined;
      setParticipantIds([]);
      setRecording(false);
      router.replace("/");
    }
  };
  const voice = useListenVoice(
    data,
    user,
    async (clip) => {
      setRecording(false);
      await save(clip.uri, clip.seconds, clip.mime, {
        assistantRanges: clip.ranges,
      });
    },
    setError,
    () => {
      resetMarks();
      setParticipantIds([]);
      setRecording(false);
    },
    bookmark,
  );
  const recordingClock = voice.active ? voice.clock : clock;
  const recordingQuality = useRecordingQuality(
    recording,
    recordingClock,
    recorder,
    voice.active,
  );
  useEffect(() => {
    if (!recording || voice.active) return;
    const timer = setInterval(() => clock.publish(recorder.getStatus()), 250);
    return () => clearInterval(timer);
  }, [clock, recorder, recording, voice.active]);
  const start = async (
    mode: "listen" | "interview" = "listen",
    {
      handsFree = false,
      subject,
      session = false,
      separate = false,
    }: {
      handsFree?: boolean;
      subject?: string;
      session?: boolean;
      separate?: boolean;
    } = {},
  ) => {
    if (audioSave.showPending() || actionLock.current) return;
    if (mode === "interview") {
      if (recording) throw new Error("Termina primero la grabación en curso");
      const health = await request<{
        interviewConfigured: boolean;
        liveInterviewConfigured?: boolean;
      }>("/health");
      if (!health.liveInterviewConfigured && !health.interviewConfigured)
        throw new Error(
          "Configura OpenAI y ElevenLabs en el servidor para usar la entrevista",
        );
      // Expo refreshes generated route types when the development server starts.
      if (separate) setParticipantIds([]);
      router.push("/interview" as Href);
      return;
    }
    if (recording) {
      router.push({ pathname: "/recording", params: { mode } });
      return;
    }
    if (actionLock.current || !loaded) return;
    actionLock.current = true;
    setBusy(true);
    try {
      handsFree = handsFree && pilot.wake;
      // The web bridge obtains permission when it opens its single microphone.
      const bridgeRequestsPermission =
        handsFree && user && !demo && Platform.OS === "web";
      if (
        !bridgeRequestsPermission &&
        !(await AudioModule.requestRecordingPermissionsAsync()).granted
      )
        throw new Error(
          "Activa el permiso del micrófono en los ajustes del dispositivo",
        );
      if (handsFree && user && !demo) {
        resetMarks();
        setRecording(true);
        voice.start(session);
        router.push({ pathname: "/recording", params: { mode } });
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        allowsBackgroundRecording: Platform.OS !== "web",
        interruptionMode: "doNotMix",
      });
      resetMarks();
      await recorder.prepareToRecordAsync();
      recordingSubject.current = subject;
      if (subject || separate || demo) setParticipantIds([]);
      recorder.record();
      clock.publish(recorder.getStatus());
      setRecording(true);
      router.push({ pathname: "/recording", params: { mode } });
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  };
  const stopRecording = async (discard: boolean) => {
    if (!recording) return;
    if (voice.active) {
      if (discard)
        return voice.discard((uri) => void run(() => discardTake(uri)));
      return voice.finish();
    }
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    try {
      const duration = recorder.getStatus().durationMillis / 1000;
      const finalize = finalizeRecorder(
        recorder,
        () => setRecording(false),
        setError,
      );
      if (discard) {
        const uri = await finalize(true);
        await discardTake(uri);
        return;
      }
      await save(
        finalize,
        duration,
        Platform.OS === "web" ? "audio/webm" : "audio/mp4",
        { subject: recordingSubject.current },
      );
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  };
  const importAudio = async (subject?: string) => {
    if (recording)
      throw new Error("Termina la grabación antes de importar audio.");
    if (actionLock.current || audioSave.showPending()) return;
    actionLock.current = true;
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: "audio/*",
        copyToCacheDirectory: true,
      });
      if (picked.canceled) return;
      const file = picked.assets[0];
      if ((file.size || 0) > 100 * 1024 * 1024)
        throw new Error("El archivo debe ocupar menos de 100 MB");
      if (!recording) resetMarks();
      await save(file.uri, 0, file.mimeType || "audio/mp4", {
        subject,
        participants: subject || demo ? [] : participantIds,
      });
    } finally {
      actionLock.current = false;
    }
  };

  return {
    participantIds,
    setParticipantIds,
    busy,
    recording,
    recordingClock,
    recordingQuality,
    recordingNotes,
    voice,
    bookmarks,
    audioSave,
    saveLiveInterview: (
      uri: string,
      duration: number,
      mime: string,
      participants: string[],
      defer = false,
      plan?: InterviewPlan,
    ) =>
      save(uri, duration, mime, {
        interview: true,
        participants,
        defer,
        plan: plan?.items.length ? plan : undefined,
      }),
    start,
    finish: () => stopRecording(false),
    discardRecording: () => stopRecording(true),
    importAudio,
    pause: voice.active ? voice.pause : () => recorder.pause(),
    resume: voice.active ? voice.resume : () => recorder.record(),
    pilot,
    markMessage,
    removeBookmark: (at: number) => {
      if (recording && !actionLock.current) bookmark("remove", at, false);
    },
  };
}

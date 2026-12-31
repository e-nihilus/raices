import { createRecordingNotes } from "../lib/recording-notes";
import { useRecordingQuality } from "./useRecordingQuality";
import { createRecordingClock } from "../lib/recording-clock";
import { createLibraryReader } from "../lib/library-index";
import { applySync, markChanged, offlineRequest, retiredCopies, type CachedLibrary } from "../lib/library-sync";
import { checkProcessing, hasActiveJobs } from "../lib/processing-status";
import {verifyAudio} from "../lib/verify-audio";
import { draftKey } from "../lib/local-cleanup";
import { readTake } from "../lib/audio-recovery";
import { cleanup, watchDeletion } from "../lib/cleanup-device";
import {recordingPilot, updateMarks, type Mark, type MarkAction} from "../lib/recording-actions";
import {useListenVoice} from "./useListenVoice";
import { usePreferences } from "./usePreferences";
import { preferencesSchema } from "@raices/shared";
import { syncMessage } from "../lib/sync-error";
import { syncConfirmedSave, type ConfirmedSave } from "../lib/confirmed-save";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { migratePrivate, readPrivate } from "../lib/private-store";
import { AppState, Platform } from "react-native";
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
import { coupleKey, coupleType, type CoupleType, type Relationship, type Conversation, type Library, type SyncReply } from "@raices/shared";
import {
  ApiError,
  apiUrl,
  type Account,
  request,
  uploadConversation,
} from "../lib/api";
import {backup,releasable,storageReport} from "../lib/backup";
import { releaseAudio, removeAudio, shareJson, audioSize } from "../lib/audio-files";
import { demoLibrary } from "../lib/demo";
const empty: Library = { conversations: [], people: [], documents: [] };
function useLibraryState(account: Account|null, initialError:string) {
  const [data, setData] = useState<Library>(empty),
    [loaded, setLoaded] = useState(false),
    [demo, setDemo] = useState(
      process.env.EXPO_PUBLIC_DEMO_MODE === "true" ||
        !process.env.EXPO_PUBLIC_API_URL,
    ),
    [syncState, setSyncState] = useState<"pending" | "ready" | "failed">("pending"),
    [lastSync,setLastSync]=useState<string>(),
    [syncError, setSyncError] = useState(""),
    [error, setError] = useState(initialError),
    [busy, setBusy] = useState(false),
    [uploadingIds, setUploadingIds] = useState<ReadonlySet<string>>(() => new Set()),
    [recording, setRecording] = useState(false),
    [bookmarks, setBookmarks] = useState<number[]>([]),
    [user, setUser] = useState<string | null>(null),
    username = account?.username ?? null,
    [aiConfigured, setAiConfigured] = useState<boolean>();
  const [recordingNotes] = useState(createRecordingNotes);
  const [participantIds,setParticipantIds]=useState<string[]>([]);
  const current = useRef(data);
  const [indexesFor] = useState(createLibraryReader);
  const cacheKey = useRef("raices-library-local-v1");
  const accountPreferences = usePreferences(user);
  const uploading = useRef(new Set<string>());
  const actionLock = useRef(false);
  const scope = useRef(0);
  const refreshSequence = useRef(0);
  const commitQueue = useRef(Promise.resolve());
  const loadedIdentity = useRef<string | null | undefined>(undefined);
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    numberOfChannels: 1,
    bitRate: 64000,
    sampleRate: 32000,
    directory: "document",
    isMeteringEnabled: true,
  });
  const [clock] = useState(createRecordingClock);
  const commit = useCallback(
    async (next: Library | ((previous: Library) => Library)) => {
      const key = cacheKey.current;
      const owner = loadedIdentity.current;
      const generation = scope.current;
      const task = commitQueue.current.then(async () => {
        if (generation !== scope.current) return;
        const value = typeof next === "function" ? next(current.current) : next;
        if (value === current.current) return;
        await cleanup.write(owner ?? "local", key, JSON.stringify(value));
        if (generation !== scope.current) return;
        current.current = value;
        setData(value);
      });
      commitQueue.current = task.catch(() => {});
      await task;
    },
    [],
  );
  const run = useCallback(async (work: () => Promise<void>) => {
    setError("");
    try {
      await work();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo completar la acción",
      );
    }
  }, []);
  const refreshLibrary = useCallback(async (afterSave = false) => {
    if (!apiUrl) return;
    const generation = scope.current;
    const sequence = ++refreshSequence.current;
    const owner = loadedIdentity.current;
    const stale = () => generation !== scope.current || sequence !== refreshSequence.current;
    let phase = "request";
    try {
      await commitQueue.current;
      if (stale()) return;
      let reply: SyncReply;
      try {
        reply = await request<SyncReply>("/library/sync", {
          method: "POST",
          body: JSON.stringify(offlineRequest(current.current)),
        });
      } catch (error) {
        if (stale()) return;
        // A server deployed before incremental sync still serves GET /library.
        if (!(error instanceof ApiError) || ![404, 405].includes(error.status)) throw error;
        reply = {type: "full", revision: "", data: await request<Library>("/library")};
      }
      if (stale()) return;
      const syncedAt = new Date().toISOString();
      let retired: string[] = [];
      await commit(previous => {
        if (stale()) return previous;
        phase = "invalid";
        const value = applySync(previous, reply, syncedAt, indexesFor(owner ?? null, previous));
        phase = "storage";
        if (value !== previous) retired = retiredCopies(previous, value);
        return value;
      });
      // Only after the new index is durable. retire also checks drafts, pending
      // takes and other accounts for references to the same physical file.
      if (owner) for (const uri of retired) await cleanup.retire(owner, uri);
      if (stale()) return;
      setLastSync(syncedAt);
      setSyncState("ready");
      setSyncError("");
      return current.current;
    } catch (cause) {
      if (stale()) return;
      const message = cause instanceof ApiError
        ? syncMessage(cause.status, cause.code)
        : syncMessage(undefined, phase !== "request" ? phase :
            cause instanceof SyntaxError ? "invalid" : cause instanceof Error ? cause.name : undefined);
      setSyncState("failed");
      if (!afterSave) setSyncError(message + (current.current.people.length || current.current.conversations.length || current.current.documents?.length
        ? " Se muestra la última copia guardada." : ""));
      throw new Error(message);
    }
  }, [commit, indexesFor]);
  const refresh = useCallback(async () => {
    await refreshLibrary();
  }, [refreshLibrary]);
  const refreshAfterSave = useCallback(
    (save: ConfirmedSave) => syncConfirmedSave(save, () => refreshLibrary(true)),
    [refreshLibrary],
  );
  const [loadError,setLoadError]=useState(false);
  const [attempt,retryLoad]=useState(0);
  useEffect(() => {
    if (!loaded || !apiUrl || !user) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.resolve().then(() => {
      if (!signal.aborted && loadedIdentity.current === user)
        return refresh();
    }).catch(() => {}); // refresh reports failures and preserves the local copy.
    void fetch(`${apiUrl}/health`, { signal })
      .then((r) => r.json())
      .then((r) => { if (!signal.aborted) setAiConfigured(r.aiConfigured); })
      .catch(() => {});
    return () => controller.abort();
  }, [loaded, user, refresh]);
  const activeJobs = useMemo(() => hasActiveJobs(data), [data]);
  useEffect(() => {
    if (!activeJobs || !loaded || !apiUrl || !user) return;
    let running = false;
    let failedAt: number | undefined;
    const controller = new AbortController();
    const poll = async () => {
      if (running || loadedIdentity.current !== user) return;
      running = true;
      const snapshot = current.current;
      const sequence = refreshSequence.current;
      const stale = () =>
        controller.signal.aborted || loadedIdentity.current !== user ||
        sequence !== refreshSequence.current || snapshot !== current.current;
      try {
        const result = await checkProcessing(snapshot, batch =>
          request("/library/status", {
            method: "POST", body: JSON.stringify(batch), signal: controller.signal,
          }, 10000), stale);
        if (stale()) return;
        if (result === "refresh") {
          await refresh();
          return;
        }
        if (failedAt === sequence) {
          failedAt = undefined;
          setSyncState("ready");
          setSyncError("");
        }
        if (result === "unchanged") return;
        // Transient stages are visible immediately, but never rewrite the vault.
        // Serialize them with local saves and drop any superseded snapshot.
        const task = commitQueue.current.then(() => {
          if (stale()) return;
          const audio = result.conversations.filter((c,i) => c !== snapshot.conversations[i]);
          const docs = (result.documents ?? []).filter((d,i) => d !== snapshot.documents?.[i]);
          const next = markChanged(markChanged(result, audio.map(c=>c.id)), docs.map(d=>d.id), "documents");
          current.current = next;
          setData(next);
        });
        commitQueue.current = task.catch(() => {});
        await task;
      } catch (error) {
        if (stale()) return;
        if (error instanceof ApiError && [404, 405].includes(error.status)) {
          // Compatibility with servers deployed before the status endpoint.
          await refresh().catch(() => {});
          return;
        }
        failedAt = sequence;
        setSyncState("failed");
        setSyncError(error instanceof ApiError
          ? syncMessage(error.status, error.code)
          : syncMessage(undefined, error instanceof Error ? error.name : undefined));
      } finally {
        running = false;
      }
    };
    const timer = setInterval(() => void poll(), 5000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [activeJobs, loaded, user, refresh]);
  // A revoked device may have an idle, cached tree with no sync jobs.
  useEffect(() => {
    if (!loaded || !apiUrl || !user || recording) return;
    let pending = false;
    const validate = async () => {
      if (pending) return;
      pending = true;
      try {
        await request("/auth/me", {}, 10000);
      } catch {
        // Only a definitive 401 clears the session. Offline work stays local.
      } finally {
        pending = false;
      }
    };
    const foreground = AppState.addEventListener("change", (state) => {
      if (state === "active") void validate();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void validate();
    }, 60000);
    return () => {
      foreground.remove();
      clearInterval(timer);
    };
  }, [loaded, user, recording]);
  const send = useCallback(
    async (c: Conversation, automatic = false) => {
      if (uploading.current.has(c.id)) return;
      uploading.current.add(c.id);
      setUploadingIds(new Set(uploading.current));
      const generation = scope.current;
      try {
        // Confirm the current account setting before transmitting any audio.
        if (automatic) {
          const prefs = preferencesSchema.parse(await request("/preferences", {}, 8000));
          if (generation !== scope.current || prefs.aiConsent !== "v1" || !prefs.autoSend) return;
        }
        // Include participant edits queued just before the upload lock.
        await commitQueue.current;
        if (generation !== scope.current) return;
        const pending = indexesFor(loadedIdentity.current ?? null, current.current).conversations.get(c.id);
        if (pending?.status !== "local") return;
        const result = await uploadConversation(pending);
        if (generation !== scope.current) return;
        const latest = indexesFor(loadedIdentity.current ?? null, current.current).conversations.get(c.id);
        if (latest && latest.title !== c.title)
          await request(`/conversations/${c.id}`, {
            method: "PATCH",
            body: JSON.stringify({ title: latest.title }),
          });
        if (generation !== scope.current) return;
        // A snapshot taken before the upload may omit the newly queued recording.
        ++refreshSequence.current;
        await commit((previous) => ({
          ...markChanged(previous, [c.id]),
          conversations: previous.conversations.map((x) =>
            x.id === c.id ? { ...x, status: result.status, error: null } : x,
          ),
        }));
        await refresh();
      } finally {
        uploading.current.delete(c.id);
        setUploadingIds(new Set(uploading.current));
      }
    },
    [commit, refresh, indexesFor],
  );
  const recordingSubject=useRef<string|undefined>(undefined);
  const audioSave = useAudioSave({
    owner: user ?? "local", scope, commit, warn: setError,
    saved: (item, allowSend) => {
      recordingNotes.reset();
      setDemo(false);
      setParticipantIds([]);
      if (allowSend && apiUrl && user && loadedIdentity.current === user && accountPreferences.preferences.autoSend)
        void run(() => send(item, true));
    },
    discarded: () => {
      resetMarks();
      setParticipantIds([]);
      recordingSubject.current = undefined;
      router.replace("/");
    },
  });
  const {restore}=audioSave;
  useEffect(() => {
    const identity = account?.id ?? null;
    const owner=identity ?? "local";
    const key = `raices-library-${owner}-v1`;
    const generation = ++scope.current;
    loadedIdentity.current = identity;
    async function load() {
      // The signed-out shell must not migrate or decrypt a local library.
      let saved=null;
      let pending;
      let draft=false;
      if (identity || !apiUrl) {
        await migratePrivate(owner,verifyAudio);
        saved=await readPrivate(key);
        pending=await readTake(owner);
        if(identity)draft=!!(await readPrivate(draftKey(owner)));
      }
      if (generation !== scope.current) return;
      setParticipantIds([]);
      cacheKey.current = key;
      current.current = saved ? JSON.parse(saved) : empty;
      if (pending) restore(pending, current.current);
      if (draft) setError("Hay una entrevista pendiente en esta cuenta. Abre Entrevistar y elige «Recuperar entrevista por turnos».");
      setLastSync((current.current as CachedLibrary).syncedAt);
      setData(current.current);
      if (identity) setDemo(false);
      setLoaded(true);
      setUser(identity);
      if (identity) void watchDeletion(identity).catch(() => {});
    }
    void load().catch(() => {
      if(generation===scope.current)setLoadError(true);
    });
    return () => { scope.current=generation+1; loadedIdentity.current=undefined; };
  }, [account,attempt,restore]);
  const save = (
    source: string | (() => Promise<string>),
    duration: number,
    mimeType: string,
    options: {
      interview?: boolean;
      participants?: string[];
      assistantRanges?: Conversation["assistantRanges"];
      subject?: string;
      defer?: boolean;
    } = {},
  ) => audioSave.begin(source, {
    title: options.interview ? "Una entrevista familiar" : "Una conversación familiar",
    duration, status: "local", summary: "", error: null, mimeType,
    segments: [], claims: [], events: [],
    recordingNotes: options.interview ? undefined : recordingNotes.forSave(),
    bookmarks: options.interview ? [] : marks.current.map(mark => mark.at),
    assistantRanges: options.assistantRanges, participantIds: options.participants ?? participantIds,
  }, options.subject, options.defer);
  const pilot = recordingPilot(process.env.EXPO_PUBLIC_LISTEN_PILOT, Platform.OS, demo ? null : user, __DEV__);
  const marks = useRef<Mark[]>([]);
  const [markMessage,setMarkMessage] = useState("");
  function resetMarks() {
    recordingNotes.reset();
    marks.current = [];
    setBookmarks([]);
    setMarkMessage("");
  }
  function bookmark(action: MarkAction | "remove", at: number, byVoice = true) {
    const result = updateMarks(marks.current, action, at, byVoice);
    marks.current = result.marks;
    setBookmarks(result.marks.map(mark => mark.at));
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
  const voice=useListenVoice(data,user,async clip=>{
    setRecording(false);
    await save(clip.uri, clip.seconds, clip.mime, { assistantRanges: clip.ranges });
  },setError,()=>{resetMarks();setParticipantIds([]);setRecording(false);},bookmark);
  const recordingClock = voice.active ? voice.clock : clock;
  const recordingQuality = useRecordingQuality(recording, recordingClock, recorder, voice.active);
  useEffect(() => {
    if (!recording || voice.active) return;
    const timer = setInterval(() => clock.publish(recorder.getStatus()), 250);
    return () => clearInterval(timer);
  }, [clock, recorder, recording, voice.active]);
  const start = async (mode: "listen" | "interview" = "listen", {handsFree=false,subject,session=false, separate=false}:{handsFree?:boolean;subject?:string;session?:boolean;separate?:boolean}={}) => {
    if (audioSave.showPending() || actionLock.current) return;
    if (mode === "interview") {
      if (recording) throw new Error("Termina primero la grabación en curso");
      const health = await request<{ interviewConfigured: boolean; liveInterviewConfigured?: boolean }>("/health");
      if (!health.liveInterviewConfigured && !health.interviewConfigured) throw new Error("Configura OpenAI y ElevenLabs en el servidor para usar la entrevista");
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
      const bridgeRequestsPermission = handsFree && user && !demo && Platform.OS==="web";
      if (!bridgeRequestsPermission && !(await AudioModule.requestRecordingPermissionsAsync()).granted)
        throw new Error(
          "Activa el permiso del micrófono en los ajustes del dispositivo",
        );
      if(handsFree&&user&&!demo){
        resetMarks();
        setRecording(true);
        voice.start(session);
        router.push({pathname:"/recording",params:{mode}});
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
      recordingSubject.current=subject;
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
      if (discard) return voice.discard((uri) => void run(() => discardTake(uri)));
      return voice.finish();
    }
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    try {
      const duration = recorder.getStatus().durationMillis / 1000;
      const finalize = finalizeRecorder(recorder, () => setRecording(false), setError);
      if (discard) {
        const uri = await finalize(true);
        await discardTake(uri);
        return;
      }
      await save(
        finalize, duration, Platform.OS === "web" ? "audio/webm" : "audio/mp4",
        { subject: recordingSubject.current },
      );
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  };
  const importAudio = async (subject?:string) => {
    if (recording) throw new Error("Termina la grabación antes de importar audio.");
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
      await save(file.uri, 0, file.mimeType || "audio/mp4", { subject, participants: subject || demo ? [] : participantIds });
    } finally {
      actionLock.current = false;
    }
  };
  const changeParticipant = async (id: string, personId: string, selected: boolean) => {
    if (uploading.current.has(id)) throw Error("Espera a que termine la subida.");
    const generation = scope.current;
    const c = indexesFor(loadedIdentity.current ?? null, current.current).conversations.get(id);
    if (!c || c.demo) throw Error("Recuerdo no disponible.");
    if (c.status !== "local") {
      await request(`/conversations/${id}/review`, {
        method: "PUT",
        body: JSON.stringify({ kind: "participant", personId, selected }),
      });
      if (generation === scope.current) await refresh();
      return;
    }
    await commit(previous => {
      const index = indexesFor(loadedIdentity.current ?? null, previous);
      const item = index.conversations.get(id);
      if (item?.status !== "local" || (selected && !index.people.has(personId)))
        throw Error("El recuerdo o los participantes han cambiado. Revisa la selección.");
      const ids = new Set(item.participantIds);
      if (selected) ids.add(personId);
      else ids.delete(personId);
      if (ids.size > 200) throw Error("Puedes elegir hasta 200 participantes.");
      return {
        ...previous,
        conversations: previous.conversations.map(row =>
          row.id === id ? { ...row, participantIds: [...ids] } : row),
      };
    });
  };
  const rename = async (id: string, title: string) => {
    const c = indexesFor(loadedIdentity.current ?? null, current.current).conversations.get(id);
    if (!c) return;
    const generation = scope.current;
    const name = title.trim();
    if (!name) return;
    if (c.status !== "local")
      await request(`/conversations/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ title: name }),
      });
    if (generation !== scope.current) return;
    if (c.status !== "local") ++refreshSequence.current;
    await commit((previous) => ({
      ...(c.status === "local" ? previous : markChanged(previous, [id])),
      conversations: previous.conversations.map((c) =>
        c.id === id ? { ...c, title: name } : c,
      ),
    }));
  };
  const remove = async (id: string) => {
    if (uploading.current.has(id))
      throw new Error(
        "Espera a que termine la subida antes de eliminar el recuerdo",
      );
    const c = indexesFor(loadedIdentity.current ?? null, current.current).conversations.get(id);
    if (!c) return;
    const generation = scope.current;
    const owner = loadedIdentity.current;
    if (c.status !== "local")
      await request(`/conversations/${id}`, { method: "DELETE" });
    if (generation !== scope.current) return;
    if (c.status !== "local") ++refreshSequence.current;
    await commit((previous) => ({
      ...(c.status === "local" ? previous : markChanged(previous, [id])),
      conversations: previous.conversations.filter((c) => c.id !== id),
    }));
    if (c.audioUri) await cleanup.retire(owner ?? "local", c.audioUri);
  };
  const cleanCopies=async(ids:string[])=>{
    if(!user||demo||!apiUrl||uploading.current.size||recording)throw Error("Espera a que termine la grabación o la subida.")
    const generation=scope.current
    const chosen=new Set(ids)
    const sizes=new Map<string,number>()
    for(const c of current.current.conversations){
      if(chosen.has(c.id)&&c.audioUri&&c.status==="ready"){
        const bytes=await audioSize(c.audioUri)
        if(bytes)sizes.set(c.id,bytes)
      }
    }
    const report=await storageReport()
    if(generation!==scope.current)return 0
    const candidates=releasable(current.current,report,sizes)
    let count=0
    for(const c of candidates){
      if(generation!==scope.current)break
      if(uploading.current.has(c.id)||!c.audioUri)continue
      await removeAudio(c.audioUri)
      if(generation!==scope.current)break
      await commit(prev=>({...prev,conversations:prev.conversations.map(x=>x.id===c.id&&x.audioUri===c.audioUri?{...x,audioUri:undefined}:x)}))
      count++
    }
    return count
  }
  const exportComplete=async(progress:(value:string)=>void,cancelled:()=>boolean,password?:string)=>{
    const generation=scope.current
    if(demo||recording||uploading.current.size)throw Error("Termina la grabación o la subida antes de exportar.")
    await backup(current.current,progress,()=>{
      if(cancelled())throw Error("Copia cancelada.");
      if(generation!==scope.current)throw Error("La sesión ha cambiado. Vuelve a exportar.")
    }, password)
  }
  const exportData = async () => {
    const generation = scope.current;
    if (!apiUrl && !demo) {
      await shareJson(JSON.stringify({ ...current.current, conversations:current.current.conversations.map(({audioUri,...record})=>record), exportedAt: new Date().toISOString() }, null, 2));
      return;
    }
    const remote = demo ? { ...demoLibrary, exportedAt: new Date().toISOString() }
      : await request<Library & {exportedAt:string}>("/export");
    if (generation !== scope.current) return;
    // Keep unsent recordings in the personal export, without restoring cached server data.
    const pending = current.current.conversations.filter(c=>c.status==="local");
    const known = !demo && pending.length ? (await storageReport()).files : [];
    if(generation!==scope.current)return;
    const knownAudio = new Set(known.filter(f=>f.kind==="audio").map(f=>f.id));
    const local = demo ? [] : pending.filter(c=>!knownAudio.has(c.id)).map(({audioUri,...record})=>record);
    await shareJson(JSON.stringify({...remote,conversations:[...remote.conversations,...local]},null,2));
  };
  const retry = async (c: Conversation) => {
    if (c.status === "local") {
      if (!user || loadedIdentity.current !== user)
        throw Error("La sesión ha cambiado. Revisa las grabaciones pendientes.");
      const latest = indexesFor(loadedIdentity.current ?? null, current.current).conversations.get(c.id);
      if (latest?.status !== "local" || uploading.current.has(c.id))
        throw Error("La lista ha cambiado. Revisa las grabaciones pendientes.");
      await send(latest);
    } else {
      await request(`/conversations/${c.id}/retry`, { method: "POST" });
      await refresh();
    }
  };
  const merge = async (id: string, targetId: string) => {
    await request(`/people/${id}/merge`, {
      method: "POST",
      body: JSON.stringify({ targetId }),
    });
    await refresh();
  };
  const saveCouple = async (fromId: string, toId: string, type: CoupleType) => {
    const generation = scope.current;
    const { relationship } = await request<{ relationship?: Relationship }>(
      "/family/relationships/status",
      { method: "PUT", body: JSON.stringify({ fromId, toId, type }) },
    );
    if (generation !== scope.current) return;
    // Older servers only acknowledge the write. Never invent a local relationship ID.
    if (!relationship) return refresh();
    ++refreshSequence.current;
    const pair = coupleKey(fromId, toId);
    try {
      await commit(previous => {
        const links = previous.relationships ?? [];
        const replaced = links.filter(r => coupleType(r.type) && coupleKey(r.fromId, r.toId) === pair);
        return {
          ...markChanged(previous, [...replaced, relationship].map(r => r.id), "relationships"),
          relationships: [...links.filter(r => !replaced.includes(r)), relationship],
        };
      });
    } catch {
      if (generation !== scope.current) return;
      setSyncState("failed");
      setSyncError("Relación guardada en el servidor. No se pudo actualizar la copia local. Reintenta la sincronización en Familia.");
      return;
    }
    // Refresh derived data without keeping the editor locked.
    if (generation === scope.current) void refresh().catch(() => {});
  };
  const distinct = async (id: string) => {
    await request(`/people/${id}/distinct`, { method: "POST" });
    await refresh();
  };
  return {
    ...accountPreferences,
    data: demo ? demoLibrary : data,
    index: indexesFor(user, demo ? demoLibrary : data),
    actualData: data,
    loadError, retryLoad:()=>{setLoadError(false);retryLoad(n=>n+1)},
    participantIds,setParticipantIds,
    demo,
    setDemo,
    loaded,
    error,
    setError,
    syncState, syncError, setSyncError,lastSync,cleanCopies,exportComplete,
    busy,
    networkBusy: uploadingIds.size > 0,
    uploadingIds,
    recording,
    recordingClock,
    recordingQuality,
    recordingNotes,
    voice,
    user,
    username,
    aiConfigured,
    bookmarks,
    run,
    refresh,
    refreshAfterSave,
    audioSave,
    saveLiveInterview: (uri: string, duration: number, mime: string, participants: string[], defer = false) =>
      save(uri, duration, mime, { interview: true, participants, defer }),
    saveCouple,
    start,
    finish: () => stopRecording(false),
    discardRecording: () => stopRecording(true),
    importAudio,
    changeParticipant,
    rename,
    remove,
    exportData,
    retry,
    merge,
    distinct,
    pause: voice.active?voice.pause:() => recorder.pause(),
    resume: voice.active?voice.resume:() => recorder.record(),
    pilot,
    markMessage,
    removeBookmark: (at: number) => {
      if (recording && !actionLock.current) bookmark("remove", at, false);
    },
  };
}
type Context = ReturnType<typeof useLibraryState>;
const LibraryContext = createContext<Context | null>(null);
export function LibraryProvider({account,initialError,children}:{account:Account|null;initialError:string;children:React.ReactNode}){
  const value = useLibraryState(account,initialError);
  return (
    <LibraryContext.Provider value={value}>{value.voice.bridge}{children}</LibraryContext.Provider>
  );
}
export function useLibrary() {
  const value = useContext(LibraryContext);
  if (!value) throw new Error("Biblioteca no disponible");
  return value;
}

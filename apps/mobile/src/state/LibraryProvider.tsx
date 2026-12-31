import { cleanup, watchDeletion } from "../lib/cleanup-device";
import {recordingPilot, updateMarks, type Mark, type MarkAction} from "../lib/recording-actions";
import {useListenVoice} from "./useListenVoice";
import { usePreferences } from "./usePreferences";
import { preferencesSchema } from "@raices/shared";
import { syncMessage } from "../lib/sync-error";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { migratePrivate, readPrivate } from "../lib/private-store";
import { AppState, Platform } from "react-native";
import { randomUUID } from "expo-crypto";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import * as DocumentPicker from "expo-document-picker";
import { router, type Href } from "expo-router";
import { coupleKey, coupleType, type CoupleType, type Relationship, type Conversation, type Library } from "@raices/shared";
import {
  ApiError,
  apiUrl,
  type Account,
  request,
  uploadConversation,
} from "../lib/api";
import {backup,releasable,storageReport} from "../lib/backup";
import { persistAudio, releaseAudio, removeAudio, shareJson, audioSize } from "../lib/audio-files";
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
    [networkBusy, setNetworkBusy] = useState(false),
    [recording, setRecording] = useState(false),
    [bookmarks, setBookmarks] = useState<number[]>([]),
    [user, setUser] = useState<string | null>(null),
    username = account?.username ?? null,
    [aiConfigured, setAiConfigured] = useState(false);
  const [participantIds,setParticipantIds]=useState<string[]>([]);
  const current = useRef(data);
  const cacheKey = useRef("raices-library-local-v1");
  const accountPreferences = usePreferences(user);
  const uploading = useRef(new Set<string>());
  const actionLock = useRef(false);
  const scope = useRef(0);
  const refreshSequence = useRef(0);
  const latestResponse = useRef(0);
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
  const recorderState = useAudioRecorderState(recorder, 250);
  const commit = useCallback(
    async (next: Library | ((previous: Library) => Library)) => {
      const key = cacheKey.current;
      const owner = loadedIdentity.current;
      const generation = scope.current;
      const task = commitQueue.current.then(async () => {
        if (generation !== scope.current) return;
        const value = typeof next === "function" ? next(current.current) : next;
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
  const refresh = useCallback(async () => {
    if (!apiUrl) return;
    const generation = scope.current;
    const sequence = ++refreshSequence.current;
    const stale = () => generation !== scope.current || sequence < latestResponse.current;
    let phase = "request";
    try {
      const remote = await request<Library>("/library");
      if (stale()) return;
      phase = "invalid";
      if (!Array.isArray(remote?.conversations) || !Array.isArray(remote.people) || !Array.isArray(remote.documents))
        throw new Error();
      latestResponse.current = sequence;
      phase = "storage";
      const syncedAt=new Date().toISOString();
      for (const c of remote.conversations) {
        if (c.audioAvailable !== false) continue;
        const uri = current.current.conversations.find(x=>x.id===c.id)?.audioUri;
        if (uri) await removeAudio(uri);
        if (stale()) return;
      }
      const ids = new Set(remote.conversations.map((c) => c.id));
      await commit((previous) => ({
        ...remote,
        syncedAt,
        conversations: [
          ...remote.conversations.map((c) => ({
            ...c,
            audioUri: c.audioAvailable===false ? undefined : previous.conversations.find((x) => x.id === c.id)?.audioUri,
          })),
          ...previous.conversations.filter(
            (c) => c.status === "local" && !ids.has(c.id),
          ),
        ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      }));
      if (stale()) return;
      setLastSync(syncedAt);
      setSyncState("ready");
      setSyncError("");
    } catch (cause) {
      if (stale()) return;
      const message = cause instanceof ApiError
        ? syncMessage(cause.status, cause.code)
        : syncMessage(undefined, phase !== "request" ? phase :
            cause instanceof SyntaxError ? "invalid" : cause instanceof Error ? cause.name : undefined);
      setSyncState("failed");
      setSyncError(message + (current.current.people.length || current.current.conversations.length || current.current.documents?.length
        ? " Se muestra la última copia guardada." : ""));
      throw new Error(message);
    }
  }, [commit]);
  const [loadError,setLoadError]=useState(false);
  const [attempt,retryLoad]=useState(0);
  useEffect(() => {
    const identity = account?.id ?? null;
    const owner=identity ?? "local";
    const key = `raices-library-${owner}-v1`;
    const generation = ++scope.current;
    loadedIdentity.current = identity;
    async function load() {
      // The signed-out shell must not migrate or decrypt a local library.
      let saved=null;
      if (identity || !apiUrl) {
        await migratePrivate(owner);
        saved=await readPrivate(key);
      }
      if (generation !== scope.current) return;
      cacheKey.current = key;
      current.current = saved ? JSON.parse(saved) : empty;
      setLastSync((current.current as Library & {syncedAt?:string}).syncedAt);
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
  }, [account,attempt]);
  useEffect(() => {
    if (!loaded || !apiUrl || !user) return;
    let polling = false;
    const poll = async () => {
      if (polling) return;
      polling = true;
      try {
        await refresh();
      } catch {
        // refresh already reports the failure and keeps the previous copy.
      } finally {
        polling = false;
      }
    };
    void poll();
    void fetch(`${apiUrl}/health`)
      .then((r) => r.json())
      .then((r) => setAiConfigured(r.aiConfigured))
      .catch(() => {});
    const timer = setInterval(() => {
      if (
        current.current.documents?.some((d) =>
          ["queued", "reading", "extracting"].includes(d.status),
        ) ||
        current.current.conversations.some((c) =>
          ["queued", "transcribing", "extracting"].includes(c.status),
        )
      )
        void poll();
    }, 5000);
    return () => {
      clearInterval(timer);
    };
  }, [loaded, user, refresh]);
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
      setNetworkBusy(true);
      const generation = scope.current;
      try {
        // Confirm the current account setting before transmitting any audio.
        if (automatic) {
          const prefs = preferencesSchema.parse(await request("/preferences", {}, 8000));
          if (generation !== scope.current || prefs.aiConsent !== "v1" || !prefs.autoSend) return;
        }
        const result = await uploadConversation(c);
        if (generation !== scope.current) return;
        const latest = current.current.conversations.find((x) => x.id === c.id);
        if (latest && latest.title !== c.title)
          await request(`/conversations/${c.id}`, {
            method: "PATCH",
            body: JSON.stringify({ title: latest.title }),
          });
        if (generation !== scope.current) return;
        // A snapshot taken before the upload may omit the newly queued recording.
        latestResponse.current = ++refreshSequence.current;
        await commit((previous) => ({
          ...previous,
          conversations: previous.conversations.map((x) =>
            x.id === c.id ? { ...x, status: result.status, error: null } : x,
          ),
        }));
        await refresh();
      } finally {
        uploading.current.delete(c.id);
        setNetworkBusy(uploading.current.size > 0);
      }
    },
    [commit, refresh],
  );
  const recordingSubject=useRef<string|undefined>(undefined);
  const save = async (
    uri: string,
    duration: number,
    mimeType: string,
    marks = bookmarks,
    title = "Una conversación familiar",
    assistantRanges?:Conversation["assistantRanges"],
    subject?:string,
  ) => {
    const id = randomUUID();
    const generation = scope.current;
    const staged=Platform.OS!=="web" && /\/(?:Audio|ExpoAudio)\/recording-[a-f0-9-]+\.m4a$/i.test(uri);
    const original: Conversation = {
      id,
      title,
      createdAt: new Date().toISOString(),
      duration,
      status: "local",
      summary: "",
      error: null,
      audioUri:uri,
      mimeType,
      segments: [],
      claims: [],
      events: [],
      bookmarks: marks,
      assistantRanges,
      participantIds,
    };
    // A long encryption pass can be interrupted. Index the recorder's only
    // persistent original first so the next unlock can resume its migration.
    if(staged)await commit(previous=>({...previous,conversations:[original,...previous.conversations]}));
    if(generation!==scope.current)return;
    const audioUri = await persistAudio(uri, id, mimeType, user ?? "local");
    if(generation!==scope.current)return;
    const c={...original,audioUri};
    await commit(previous=>({...previous,conversations:staged
      ? previous.conversations.map(item=>item.id===id?{...item,audioUri}:item)
      : [c,...previous.conversations]}));
    if(generation!==scope.current||!current.current.conversations.some(item=>item.id===id&&item.audioUri===audioUri))return;
    setDemo(false);
    setParticipantIds([]);
    if (Platform.OS !== "web" && uri !== audioUri)
      await removeAudio(uri).catch(() => {});
    router.replace({ pathname: "/saved", params: { id,subject } });
    if (apiUrl && user && loadedIdentity.current === user && accountPreferences.preferences.autoSend)
      void run(() => send(c, true));
  };
  const pilot = recordingPilot(process.env.EXPO_PUBLIC_LISTEN_PILOT, Platform.OS, demo ? null : user, __DEV__);
  const marks = useRef<Mark[]>([]);
  const [markMessage,setMarkMessage] = useState("");
  function resetMarks() {
    marks.current = [];
    setBookmarks([]);
    setMarkMessage("");
  }
  function bookmark(action: MarkAction, at: number, byVoice = true) {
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
    await save(clip.uri,clip.seconds,clip.mime,marks.current.map(mark => mark.at),"Una conversación familiar",clip.ranges);
    setRecording(false);
  },setError,()=>setRecording(false),bookmark);
  const start = async (mode: "listen" | "interview" = "listen", {handsFree=false,subject,session=false}:{handsFree?:boolean;subject?:string;session?:boolean}={}) => {
    if (mode === "interview") {
      if (recording) throw new Error("Termina primero la grabación en curso");
      const health = await request<{ interviewConfigured: boolean; liveInterviewConfigured?: boolean }>("/health");
      if (!health.liveInterviewConfigured && !health.interviewConfigured) throw new Error("Configura OpenAI y ElevenLabs en el servidor para usar la entrevista");
      // Expo refreshes generated route types when the development server starts.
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
      recorder.record();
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
      const duration = recorderState.durationMillis / 1000;
      await recorder.stop();
      setRecording(false);
      try {
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });
      } finally {
        if (discard) await discardTake(recorder.uri);
      }
      if (discard) return;
      if (!recorder.uri) throw new Error("No se encuentra el audio grabado");
      await save(
        recorder.uri,
        duration,
        Platform.OS === "web" ? "audio/webm" : "audio/mp4",undefined,undefined,undefined,recordingSubject.current,
      );
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  };
  const importAudio = async (subject?:string) => {
    if (recording) throw new Error("Termina la grabación antes de importar audio.");
    const picked = await DocumentPicker.getDocumentAsync({
      type: "audio/*",
      copyToCacheDirectory: true,
    });
    if (picked.canceled) return;
    const file = picked.assets[0];
    if ((file.size || 0) > 100 * 1024 * 1024)
      throw new Error("El archivo debe ocupar menos de 100 MB");
    if (!recording) resetMarks();
    await save(file.uri, 0, file.mimeType || "audio/mp4", [],undefined,undefined,subject);
  };
  const rename = async (id: string, title: string) => {
    const c = current.current.conversations.find((c) => c.id === id);
    if (!c) return;
    const name = title.trim();
    if (!name) return;
    if (c.status !== "local")
      await request(`/conversations/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ title: name }),
      });
    await commit((previous) => ({
      ...previous,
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
    const c = current.current.conversations.find((c) => c.id === id);
    if (!c) return;
    if (c.status !== "local")
      await request(`/conversations/${id}`, { method: "DELETE" });
    if (c.audioUri) await removeAudio(c.audioUri);
    await commit((previous) => ({
      ...previous,
      conversations: previous.conversations.filter((c) => c.id !== id),
    }));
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
    const local = demo ? [] : pending.filter(c=>!known.some(f=>f.kind==="audio"&&f.id===c.id)).map(({audioUri,...record})=>record);
    await shareJson(JSON.stringify({...remote,conversations:[...remote.conversations,...local]},null,2));
  };
  const retry = async (c: Conversation) => {
    if (c.status === "local") await send(c);
    else {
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
    latestResponse.current = ++refreshSequence.current;
    const pair = coupleKey(fromId, toId);
    try {
      await commit((previous) => ({
        ...previous,
        relationships: [
          ...(previous.relationships ?? []).filter(
            (r) => !coupleType(r.type) || coupleKey(r.fromId, r.toId) !== pair,
          ),
          relationship,
        ],
      }));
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
    networkBusy,
    recording,
    recorderState:voice.active?voice.status:recorderState,
    voice,
    user,
    username,
    aiConfigured,
    bookmarks,
    run,
    refresh,
    saveLiveInterview: (uri: string, duration: number, mime: string) => save(uri, duration, mime, [], "Una entrevista familiar"),
    saveCouple,
    start,
    finish: () => stopRecording(false),
    discardRecording: () => stopRecording(true),
    importAudio,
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
    undoBookmark: () => bookmark("undo", (voice.active?voice.status:recorderState).durationMillis / 1000, false),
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

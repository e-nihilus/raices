import {
  localCleanup,
  takePrefix,
} from "../../apps/mobile/src/lib/local-cleanup";
// One isolated page per case. The native filesystem is a model. See vault.test.ts
// for block writes and reopening the actual encrypted store.
import * as webAudio from "../../apps/mobile/src/lib/audio-files.web";
const [os, flow, fault] = location.search.slice(1).split("/");
export const Paths = { availableDiskSpace: 1024 ** 3 };
export const Platform = { OS: os },
  web = os === "web";
export const randomUUID = () => crypto.randomUUID();
// Two seconds of silent PCM with a valid WAV header for Chromium playback.
function sample() {
  const bytes = new Uint8Array(32044);
  const view = new DataView(bytes.buffer);
  const text = (at, value) => bytes.set(new TextEncoder().encode(value), at);
  text(0, "RIFF");
  text(8, "WAVEfmt ");
  text(36, "data");
  for (const [offset, n] of [
    [4, 32036],
    [16, 16],
    [24, 8000],
    [28, 16000],
    [40, 32000],
  ])
    view.setUint32(offset, n, true);
  for (const [offset, n] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    view.setUint16(offset, n, true);
  return new Blob([bytes], { type: "audio/wav" });
}
let original = web
  ? URL.createObjectURL(sample())
  : flow === "record" || flow === "turns"
    ? "file:///Documents/ExpoAudio/recording-" + randomUUID() + ".m4a"
    : "file:///Cache/" + randomUUID() + ".m4a";
const files = new Set([original, ...JSON.parse(localStorage.files || "[]")]);
const flush = () => {
  localStorage.files = JSON.stringify([...files]);
};
export const useDeviceLocked = () => false;
export const createAudioPlayer = () => ({
  currentTime: 0,
  duration: 2,
  play() {
    this.currentTime = 0.1;
  },
  pause() {},
  remove() {},
});
export const recoverySource = web
  ? webAudio.recoverySource
  : (uri) => (uri.startsWith("file:") ? uri : "");
export const audioSize = web
  ? webAudio.audioSize
  : async (ref) => (files.has(ref) ? 32044 : null);
export const log = (window.log = {
  flow,
  original,
  copies: [],
  hits: [],
  refs: [],
  removed: false,
  uploads: [],
  deleted: [],
  ids: [],
  stops: 0,
  writes: 0,
  picks: 0,
});
const failure =
  fault === "discard" ? "index" : fault === "direct" ? "persist" : fault;
function fail(point) {
  const continuous =
    flow === "turns" && ["index", "all-writes"].includes(point);
  const limit = point === "navigation" || fault === "discard" ? 1 : 2;
  if (failure !== point || (!continuous && log.hits.length >= limit))
    return false;
  log.hits.push(point);
  return true;
}
function check(point) {
  if (fail(point)) throw Error(point);
}
window.useWebM = async () => {
  const context = new AudioContext();
  await context.resume();
  const stream = context.createMediaStreamDestination();
  const silence = context.createConstantSource();
  silence.offset.value = 0;
  silence.connect(stream);
  silence.start();
  const capture = new MediaRecorder(stream.stream, { mimeType: "audio/webm" });
  const data = new Promise((resolve) => {
    capture.ondataavailable = (event) => resolve(event.data);
  });
  capture.start();
  await new Promise((resolve) => setTimeout(resolve, 2000));
  capture.stop();
  URL.revokeObjectURL(original);
  original = URL.createObjectURL(await data);
  await context.close();
};
export const recorder = {
  getStatus: () => ({ durationMillis: 2000, isRecording: true }),
  getCurrentInput: async () => ({ uid: "Default" }),
  prepareToRecordAsync: async () => {},
  record() {},
  async stop() {
    log.stops++;
    check("stop");
  },
  get uri() {
    return fail("uri") ? null : original;
  },
};
export const useAudioRecorder = () => recorder,
  useAudioRecorderState = () => ({ durationMillis: 2000 });
export const RecordingPresets = { HIGH_QUALITY: {} },
  AudioModule = {
    requestRecordingPermissionsAsync: async () => ({ granted: true }),
  };
export async function setAudioModeAsync(mode) {
  if (!mode.allowsRecording) check("mode");
}
const player = {
  replace() {},
  play() {},
  pause() {},
  addListener: () => ({ remove() {} }),
};
export const useAudioPlayer = () => player;
export const getDocumentAsync = async () => ({
  pick: log.picks++,
  assets: [{ uri: original, name: "test.m4a", mimeType: "audio/mp4" }],
});
export function VoiceBridge({ onEvent }) {
  window.voiceEvent = onEvent;
  return null;
}
export function end() {
  return window.voiceEvent({ type: "end", seconds: 2, uri: recorder.uri });
}
export const AppState = { addEventListener: player.addListener },
  BackHandler = AppState;
export const router = {
  push(route) {
    if (route === "/interview") window.openInterview();
  },
  replace(target) {
    if (target === "/") return;
    check("navigation");
    log.saved = true;
  },
};
const store = {
  getItem: async (key) => localStorage.getItem(key),
  removeItem: async (key) => localStorage.removeItem(key),
  setItem: async (key, value) => localStorage.setItem(key, value),
  getAllKeys: async () => Object.keys(localStorage),
};
export const cleanup = localCleanup(
  store,
  removeAudio,
  async () => {},
  async (owner, key, value) => {
    if (key.startsWith(takePrefix)) {
      if (!JSON.parse(value).planned) check("stage");
      flush();
      return store.setItem(key, value);
    }
    check("all-writes");
    const data = JSON.parse(value);
    if (
      fault === "cut" &&
      data.clips?.length &&
      !data.pendingClip &&
      log.copies.length
    ) {
      log.cut = true;
      return new Promise(() => {});
    }
    if (data.conversations?.length) log.ids.push(data.conversations[0].id);
    const refs =
      data.clips?.map((c) => c.uri) ??
      data.conversations.map((c) => c.audioUri);
    if (!web && refs.includes(original) && !log.copies.length) check("stage");
    else check("index");
    log.item = data.conversations?.[0];
    log.writes++;
    localStorage.setItem("index", JSON.stringify(refs));
    log.refs = refs;
    await store.setItem(key, value);
  },
);
if (web && failure === "persist") {
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args) {
    const req = put.apply(this, args);
    if (this.name === "audio" && fail("persist")) this.transaction.abort();
    return req;
  };
}
export async function persistAudio(uri, id, mime, owner, plan) {
  log.ids.push(id);
  if (fail("read")) {
    if (web) URL.revokeObjectURL(uri);
    else files.delete(uri);
  }
  let ref;
  if (web) ref = await webAudio.persistAudio(uri, id, mime, owner, plan);
  else {
    if (!files.has(uri)) {
      log.missing = true;
      throw Error("missing");
    }
    ref = "origins-v1:" + owner + ":" + id + ":32044:m4a";
    await plan?.(ref);
    check("persist");
    files.add(ref);
    flush();
  }
  log.copies.push(ref);
  return ref;
}
export async function removeAudio(uri) {
  if (web) await webAudio.removeAudio(uri);
  log.deleted.push(uri);
  files.delete(uri);
  flush();
  if (uri === original) log.removed = true;
}
export const resolveAudio = web
    ? webAudio.resolveAudio
    : async (uri) => {
        if (!files.has(uri)) throw Error("missing");
        return uri;
      },
  releaseAudio = web ? webAudio.releaseAudio : () => {};
export const apiUrl = "",
  requireAccount = () => {},
  monitorInterruption = () => () => {};
export async function request(path, options) {
  if (path === "/health") return { interviewConfigured: true };
  if (path === "/interview/finish") {
    log.upload = true;
    log.uploads.push([
      options.body.get("id"),
      options.body.getAll("audio").length,
    ]);
    throw Error("offline");
  }
  return { question: "Test", speechUrl: "/test" };
}
export const usePreferences = () => ({
  preferences: { autoSend: false, silenceSeconds: 4 },
});
export const migratePrivate = async () => {},
  readPrivate = store.getItem,
  watchDeletion = async () => {};
export default { getItem: readPrivate };
export const Screen = ({ children }) => <div>{children}</div>,
  Modal = Screen,
  ScrollView = Screen,
  Badge = Screen,
  Card = Screen,
  Copy = Screen;
export const Button = ({ disabled, onPress, label }) => (
  <button disabled={disabled} onClick={onPress}>
    {label}
  </button>
);
export const colors = {},
  SavedUpdate = () => null,
  backup = () => {},
  releasable = () => {},
  storageReport = () => {},
  shareJson = () => {},
  demoLibrary = {},
  uploadConversation = () => {};
export class ApiError extends Error {}

export const retireOriginal = web ? webAudio.retireOriginal : removeAudio;

import {apiUrl,revocations,scheduleRevocation} from "./revocations";
import {requiresAiConsent,writeMarks} from "@raices/shared";
import { sessionStorage } from "./session-storage";
import { Platform } from "react-native";
import type { Conversation } from "@raices/shared";
import type { DocumentPickerAsset } from "expo-document-picker";
import { readChunks,downloadLegacy,resolveAudio,releaseAudio } from "./audio-files";
export {apiUrl};
export type Account = { id: string; username: string };
export let restoredSession = false;
const sessionKey = "raices-account-session-v1";
let activeSession: { user: Account; token: string } | null = null;
const authListeners = new Set<(user: Account | null) => void>();
function publishAuth() {
  for (const listener of authListeners) listener(activeSession?.user || null);
}
export function onAuthChange(listener: (user: Account | null) => void) {
  authListeners.add(listener);
  // Another tab can end or replace the session stored in this origin.
  // Drop the previous account in memory without touching the new token.
  const changed = (event: StorageEvent) => {
    if (!activeSession || (event.key !== sessionKey && event.key !== null)) return;
    if (event.storageArea !== window.localStorage) return;
    const saved = window.localStorage.getItem(sessionKey);
    try {
      if (saved && JSON.parse(saved)?.token === activeSession.token) return;
    } catch {
      // An unreadable credential cannot keep a previous session open.
    }
    activeSession = null;
    publishAuth();
  };
  const web = Platform.OS === "web" && typeof window !== "undefined";
  if (web) window.addEventListener("storage", changed);
  return () => {
    authListeners.delete(listener);
    if (web) window.removeEventListener("storage", changed);
  };
}
export async function restoreAuth() {
  if (!apiUrl) return null;
  const saved = await sessionStorage.getItem(sessionKey);
  if (!saved) return null;
  const session = JSON.parse(saved) as { user: Account; token: string };
  try {
    const response = await fetch(`${apiUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${session.token}` },
    });
    if (response.status === 401) {
      if (Platform.OS === "web" && (await sessionStorage.getItem(sessionKey)) !== saved) return null;
      await sessionStorage.removeItem(sessionKey);
      return null;
    }
    if (!response.ok) throw new Error("No se pudo comprobar la sesión");
    const user = (await response.json()).user;
    if (Platform.OS === "web" && (await sessionStorage.getItem(sessionKey)) !== saved) return null;
    restoredSession = true;
    activeSession = {
      user,
      token: session.token,
    };
    publishAuth();
    return activeSession.user;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "No se pudo comprobar la sesión"
    )
      throw error;
    throw new Error("No se pudo conectar para comprobar la sesión");
  }
}
async function authRequest<T>(path: string, body: object): Promise<T> {
  if (!apiUrl) throw new Error("Configura la dirección del servidor");
  const response = await fetch(`${apiUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error || "No se pudo acceder a la cuenta");
  return result as T;
}
async function acceptSession(result: { user: Account; token: string }) {
  await sessionStorage.setItem(sessionKey, JSON.stringify(result));
  restoredSession=false;
  activeSession = result;
  publishAuth();
}
export function sendEmail(email:string,purpose:"register"|"recover"){
 return authRequest("/auth/email",{email,purpose});
}
export async function recover(email:string,code:string,newPassword:string){
 await authRequest("/auth/recover",{email,code,newPassword});
}
export async function register(email: string, password: string,code:string) {
 await acceptSession(await authRequest("/auth/register", { email,password,code }));
}
export async function googleLogin(input:{code:string;verifier:string}){
 await acceptSession(await authRequest("/auth/google",input));
}
export async function login(username: string, password: string) {
  await acceptSession(await authRequest("/auth/login", { username, password }));
}
// Called during cold-start recovery, before restoring any saved session.
export async function forgetDeletedSession(user: string) {
  const saved = await sessionStorage.getItem(sessionKey);
  if (saved && JSON.parse(saved).user?.id === user)
    await sessionStorage.removeItem(sessionKey);
}
export async function endLocalSession() {
  const previous = activeSession;
  activeSession = null;
  try {
    // Another tab may already have signed in with a different token.
    const saved = await sessionStorage.getItem(sessionKey);
    if (saved && JSON.parse(saved).token === previous?.token)
      await sessionStorage.removeItem(sessionKey);
  } finally { publishAuth(); }
}
export async function logout() {
  const token = activeSession?.token;
  let queued=false;
  try {
    if(token){await scheduleRevocation(token); queued=true}
  } catch {
    // A failed local digest cannot be retried without retaining the bearer.
    revocations.failed();
  } finally {
    if(activeSession?.token===token)await endLocalSession();
    if(queued)void revocations.flush();
  }
}
export async function usernameAvailable(username: string) {
  if (!apiUrl) throw new Error("Configura la dirección del servidor");
  const response = await fetch(
    `${apiUrl}/auth/username-available?username=${encodeURIComponent(username)}`,
  );
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error || "No se pudo comprobar el nombre");
  return Boolean(result.available);
}
async function token() {
  if (activeSession) return activeSession.token;
  return "";
}
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}
let promptForAi: ((user: string) => void) | undefined;
export function onConsentRequired(open: (user: string) => void) {
  promptForAi = open;
  return () => { if (promptForAi === open) promptForAi = undefined; };
}
export async function request<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 120_000,
): Promise<T> {
  if (!apiUrl)
    throw new Error("Configura la dirección del backend para conectar la IA");
  const headers = new Headers(init.headers);
  const sentToken=await token();
  if (requiresAiConsent(init.method ?? "GET", path)) {
    const prefs = await request<{aiConsent?:string}>("/preferences", {}, 8000);
    if (!sentToken || sentToken !== activeSession?.token) throw Error("La sesión ha cambiado.");
    if (prefs.aiConsent !== "v1") {
      promptForAi?.(activeSession.user.id);
      throw new ApiError("No se ha enviado el contenido. Puedes autorizar la IA en Privacidad y permisos.",403,"AI_CONSENT");
    }
  }
  headers.set("Authorization", `Bearer ${sentToken}`);
  if (init.body && !(init.body instanceof FormData))
    headers.set("Content-Type", "application/json");
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (init.signal?.aborted) abort();
  init.signal?.addEventListener("abort", abort);
  const timer = setTimeout(abort, timeoutMs);
  try {
    const response = await fetch(`${apiUrl}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      if(response.status===401 && sentToken && sentToken===activeSession?.token){
        await endLocalSession();
      }
      let message = "No se pudo conectar con el servidor";
      let code: string | undefined;
      try {
        const body = await response.json();
        message = body.error || message;
        code = body.code;
        if(code==="AI_QUOTA" && Number.isFinite(Date.parse(body.retryAt)))
          message="Límite de IA alcanzado. Vuelve a intentarlo a partir de "+new Date(body.retryAt).toLocaleString()+".";
      } catch {}
      throw new ApiError(message, response.status, code);
    }
    return (await response.json()) as T;
  } finally {
    init.signal?.removeEventListener("abort", abort);
    clearTimeout(timer);
  }
}
export function requireAccount(user:string){
  if(activeSession?.user.id!==user) throw Error("La sesión ha cambiado. Vuelve a abrir la entrevista.");
}
export async function uploadConversation(c: Conversation) {
  if (!c.audioUri) throw new Error("No se encuentra el audio original");
  const owner=activeSession;
  const uri = await resolveAudio(c.audioUri);
  const data = new FormData();
  data.append("id", c.id);
  data.append("title", c.title);
  data.append("createdAt", c.createdAt);
  data.append("duration", String(c.duration));
  data.append("bookmarks", writeMarks(c));
  if(c.participantIds?.length)data.append("participantIds",JSON.stringify(c.participantIds));
  try {
    if (Platform.OS === "web")
      data.append(
        "audio",
        await (await fetch(uri)).blob(),
        `audio.${c.mimeType?.includes("webm") ? "webm" : "m4a"}`,
      );
    else
      data.append("audio", {
        uri,
        name: c.mimeType?.includes("webm") ? "audio.webm" : "audio.m4a",
        type: c.mimeType || "audio/mp4",
      } as unknown as Blob);
    if(owner!==activeSession) throw Error("La sesión ha cambiado. Vuelve a enviar la grabación.");
    return await request<{ id: string; status: Conversation["status"] }>(
      "/conversations",
      { method: "POST", body: data },
    );
  } finally {
    releaseAudio(uri);
  }
}
export async function audioUrl(c: Pick<Conversation, "id" | "audioUri" | "demo">,position?:number) {
  if (!position && c.audioUri) return resolveAudio(c.audioUri);
  if (c.demo)
    throw new Error("Este recuerdo de ejemplo no contiene un audio real");
  const { url } = await request<{ url: string }>(
    `/conversations/${c.id}/audio-url${position?"?position="+position:""}`,
  );
  return url.startsWith("/") ? `${apiUrl}${url}` : url;
}
export async function uploadDocument(
  asset: DocumentPickerAsset,
  title: string,
  kind: string, author="",perspective="",preventDuplicate=true,
) {
  const data = new FormData();
  data.append("preventDuplicate",String(preventDuplicate));data.append("author",author);data.append("perspective",perspective);
  data.append("title", title);
  data.append("kind", kind);
  if (Platform.OS === "web") {
    if (!asset.file)
      throw new Error("No se puede leer el archivo seleccionado");
    data.append("file", asset.file, asset.name);
  } else
    data.append("file", {
      uri: asset.uri,
      name: asset.name,
      type: asset.mimeType || "application/octet-stream",
    } as unknown as Blob);
  return request<{ id: string; status: string }>("/documents", {
    method: "POST",
    body: data,
  });
}
export async function documentUrl(id: string) {
  const { url } = await request<{ url: string }>(`/documents/${id}/file-url`);
  return url.startsWith("/") ? `${apiUrl}${url}` : url;
}

export async function exportLegacy(person:string,manager:string,revision:number){
 await downloadLegacy(apiUrl+"/legacy/"+person+"/"+manager+"/"+revision+"/archive","Bearer "+await token());
}

export async function readExportFile(path:string,write:(bytes:Uint8Array)=>void){
 if(!activeSession||!path.startsWith("/export/file/"))throw Error("No se pudo verificar la sesión de exportación.")
 await readChunks(apiUrl+path,write,{Authorization:"Bearer "+activeSession.token})
}

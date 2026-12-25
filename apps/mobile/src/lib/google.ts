import { useEffect, useState } from "react";
import * as Crypto from "expo-crypto";
import * as Browser from "expo-web-browser";
import { Platform } from "react-native";
import { apiUrl } from "./api";

// OAuth providers can sever window.opener. Return only the short-lived
// authorization code over a same-origin channel bound to this attempt.
export function completeGoogleRedirect() {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.hash.slice(1));
  const state = params.get("state");
  if (!state || !/^web-[a-f0-9-]{36}$/.test(state) || !params.has("code"))
    return;
  const channel = new BroadcastChannel(state);
  channel.postMessage(window.location.href);
  channel.close();
  window.history.replaceState(null, "", window.location.pathname);
  window.close();
}

function webAuthorization(url: string, state: string, signal: AbortSignal) {
  return new Promise<string | null>((resolve, reject) => {
    if (signal.aborted) return resolve(null);
    const channel = new BroadcastChannel(state);
    const popup = window.open(url, "_blank", "popup,width=500,height=680");
    if (!popup) {
      channel.close();
      reject(
        Error("Permite las ventanas emergentes para continuar con Google."),
      );
      return;
    }
    const finish = (value: string | null) => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      popup.close();
      channel.close();
      resolve(value);
    };
    const cancel = () => finish(null);
    signal.addEventListener("abort", cancel);
    const timeout = setTimeout(cancel, 180000);
    channel.onmessage = (event) => {
      if (typeof event.data === "string") finish(event.data);
    };
  });
}

async function authorizeGoogle(signal: AbortSignal) {
  const web = Platform.OS === "web";
  const state = (web ? "web-" : "native-") + Crypto.randomUUID();
  const verifier = Crypto.randomUUID() + Crypto.randomUUID();
  const challenge = (
    await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      verifier,
      { encoding: Crypto.CryptoEncoding.BASE64 },
    )
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const url =
    apiUrl + "/auth/google/start?state=" + state + "&challenge=" + challenge;
  let redirect: string | null;
  if (web) redirect = await webAuthorization(url, state, signal);
  else {
    const result = await Browser.openAuthSessionAsync(url, "raices://oauth");
    redirect = result.type === "success" ? result.url : null;
  }
  if (!redirect || signal.aborted) return null;
  const params = new URLSearchParams(redirect.split("#")[1] || "");
  const code = params.get("code");
  if (!code || params.get("state") !== state)
    throw Error("No se completó el acceso con Google.");
  return { code, verifier };
}

export function useGoogle() {
  const [pending, setPending] = useState<AbortController | null>(null);
  useEffect(() => () => pending?.abort(), [pending]);
  async function authorize() {
    const controller = new AbortController();
    setPending(controller);
    try {
      return await authorizeGoogle(controller.signal);
    } finally {
      setPending(null);
    }
  }
  return {
    authorizeGoogle: authorize,
    cancelGoogle:
      pending && Platform.OS === "web" ? () => pending.abort() : null,
  };
}

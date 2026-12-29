import { eraseVault, removePrivate, writePrivate } from "./private-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { apiUrl, forgetDeletedSession, request } from "./api";
import { removeManagedAudio, cleanExports } from "./audio-files";
import { localCleanup, watchPrefix } from "./local-cleanup";

export const cleanup = localCleanup(
  {
    getItem: AsyncStorage.getItem,
    setItem: AsyncStorage.setItem,
    getAllKeys: AsyncStorage.getAllKeys,
    removeItem: removePrivate,
  },
  async (uri) => {
    if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
    else await removeManagedAudio(uri);
  },
  async (user) => {
    await eraseVault(user);
    await forgetDeletedSession(user);
    if (Platform.OS !== "web")
      await SecureStore.deleteItemAsync("origins.lock." + user);
  },
  writePrivate,
);

export async function watchDeletion(user: string) {
  if (!__DEV__ && !apiUrl.startsWith("https://"))
    throw Error("La eliminación de cuenta requiere una conexión segura.");
  const key = watchPrefix + user;
  if (await AsyncStorage.getItem(key)) return;
  const result = await request<{ user: string; receipt: string }>(
    "/security/deletion-receipt",
    { method: "POST" },
  );
  if (result.user !== user || !result.receipt)
    throw Error("No se pudo preparar la eliminación.");
  await cleanup.write(user, key, result.receipt);
}

let recovery: Promise<boolean> | undefined;
export function recoverDevice() {
  return (recovery ??= (async () => {
    let cacheOK = true;
    try {
      cleanExports();
    } catch {
      cacheOK = false;
    }
    const recovered = await cleanup.recover(async (receipt) => {
      if (!apiUrl || (!__DEV__ && !apiUrl.startsWith("https://"))) return false;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const response = await fetch(apiUrl + "/auth/deletion-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ receipt }),
          signal: controller.signal,
        });
        return response.ok && (await response.json()).deleted === true;
      } catch {
        return false;
      } finally {
        clearTimeout(timer);
      }
    });
    return recovered && cacheOK;
  })());
}

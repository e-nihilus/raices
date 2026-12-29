import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import {
  CryptoDigestAlgorithm,
  digestStringAsync,
  randomUUID,
} from "expo-crypto";
import { Platform } from "react-native";
import { revocationQueue } from "./revocation-queue";
import { apiEndpoint } from "./api-endpoint";

export const apiUrl = apiEndpoint(
  process.env.EXPO_PUBLIC_API_URL,
  __DEV__,
  Platform.OS === "web",
);
const prefix = "origins.revoke.v1.";
const web = Platform.OS === "web";
export const revocations = revocationQueue(
  {
    async keys() {
      return (await AsyncStorage.getAllKeys()).filter((key) =>
        key.startsWith(prefix),
      );
    },
    async save(id, value) {
      if (web) return AsyncStorage.setItem(id, value);
      await SecureStore.setItemAsync(id, value, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
      await AsyncStorage.setItem(id, "pending");
    },
    read: (id) =>
      web ? AsyncStorage.getItem(id) : SecureStore.getItemAsync(id),
    async remove(id) {
      await AsyncStorage.removeItem(id);
      if (!web) await SecureStore.deleteItemAsync(id);
    },
  },
  async (value) => {
    const { proof, origin } = JSON.parse(value);
    if (!apiUrl || origin !== apiUrl) return false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(apiUrl + "/auth/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proof }),
        signal: controller.signal,
      });
      return response.ok && (await response.json()).ok === true;
    } finally {
      clearTimeout(timer);
    }
  },
);
export async function scheduleRevocation(token: string) {
  const proof = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    "origins-logout-v1:" + token,
  );
  await revocations.enqueue(
    prefix + randomUUID(),
    JSON.stringify({ origin: apiUrl, proof }),
  );
}

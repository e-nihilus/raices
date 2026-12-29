import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import {
  AESEncryptionKey,
  AESKeySize,
  AESSealedData,
  aesDecryptAsync,
  aesEncryptAsync,
  randomUUID,
} from "expo-crypto";
import * as FileSystem from "expo-file-system";
import { createVault } from "./vault";

export const {
  protectAudio,
  readAudio,
  protectedSize,
  deleteProtected,
  readPrivate,
  writePrivate,
  removePrivate,
  eraseVault,
  migratePrivate,
} = createVault<AESEncryptionKey, FileSystem.Directory>(
  AsyncStorage,
  SecureStore,
  {
    randomUUID,
    generate: () => AESEncryptionKey.generate(AESKeySize.AES256),
    encode: (key) => key.encoded("base64"),
    decode: (value) => AESEncryptionKey.import(value, "base64"),
    async seal(key, data, additionalData) {
      return (await aesEncryptAsync(data, key, { additionalData })).combined();
    },
    decrypt: (key, bytes, additionalData) =>
      aesDecryptAsync(AESSealedData.fromCombined(bytes), key, {
        additionalData,
        output: "bytes",
      }),
  },
  FileSystem,
);

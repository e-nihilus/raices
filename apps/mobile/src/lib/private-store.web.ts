import AsyncStorage from "@react-native-async-storage/async-storage";
export const readPrivate = (key: string) => AsyncStorage.getItem(key);
export const removePrivate = (key: string) => AsyncStorage.removeItem(key);
export const writePrivate = (_user: string, key: string, value: string) =>
  AsyncStorage.setItem(key, value);
export async function migratePrivate(_user: string) {}
export async function eraseVault(_user: string) {}

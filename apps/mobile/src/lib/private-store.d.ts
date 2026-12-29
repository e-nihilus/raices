export function readPrivate(key: string): Promise<string | null>;
export function removePrivate(key: string): Promise<void>;
export function writePrivate(
  user: string,
  key: string,
  value: string,
): Promise<void>;
export function migratePrivate(user: string): Promise<void>;
export function eraseVault(user: string): Promise<void>;

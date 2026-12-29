import type { ReactNode } from "react";
export function DeviceLock({
  children,
}: {
  user: string | null;
  children: ReactNode;
}) {
  return <>{children}</>;
}
export function BiometricSetting() {
  return null;
}
export async function clearLock(_user: string) {}

export function useDeviceLocked(){return false;}

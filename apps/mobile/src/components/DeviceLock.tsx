import { useDevice } from "../state/DevicePreferences";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState, Modal, Switch, View } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as LocalAuth from "expo-local-authentication";
import { logout, restoredSession } from "../lib/api";
import { Button, Card, Copy, styles } from "./ui";

const key = (user: string) => "origins.lock." + user;
export const clearLock = (user: string) =>
  SecureStore.deleteItemAsync(key(user));
const Context = createContext<{
  locked: boolean;
  enabled: boolean;
  busy: boolean;
  toggle: () => void;
  error: string;
  available: boolean;
} | null>(null);
export function DeviceLock({
  children,
  user,
}: {
  children: ReactNode;
  user: string | null;
}) {
  const { palette } = useDevice();
  const [enabled, setEnabled] = useState(false),
    [available, setAvailable] = useState(false);
  const [ready, setReady] = useState(false),
    [locked, setLocked] = useState(false),
    [opened, setOpened] = useState(false);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const prompting = useRef(false);
  useEffect(() => {
    let active = true;
    if (!user) return;
    void Promise.all([
      LocalAuth.hasHardwareAsync(),
      LocalAuth.isEnrolledAsync(),
    ])
      .then(([hw, enrolled]) => {
        if (active) setAvailable(hw && enrolled);
      })
      .catch(() => {});
    void SecureStore.getItemAsync(key(user))
      .then((value) => {
        if (!active) return;
        setEnabled(value === "on");
        setLocked(value === "on" && restoredSession);
        setOpened(value !== "on" || !restoredSession);
        setReady(true);
      })
      .catch(() => {
        if (active) {
          setError("No se pudo leer el bloqueo del dispositivo.");
          setEnabled(true);
          setLocked(true);
          setReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, [user]);
  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" && !prompting.current) setLocked(true);
    });
    return () => sub.remove();
  }, [enabled]);
  async function verify(toggle: boolean) {
    if (!user || prompting.current) return;
    prompting.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await LocalAuth.authenticateAsync({
        promptMessage: "Desbloquear Origins",
        cancelLabel: "Cancelar",
        disableDeviceFallback: true,
        biometricsSecurityLevel: "strong",
      });
      if (!result.success) {
        setError("No se pudo verificar tu identidad.");
        return;
      }
      if (toggle) {
        if (enabled) await clearLock(user);
        else
          await SecureStore.setItemAsync(key(user), "on", {
            keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
          });
        setEnabled(!enabled);
      } else {
        setOpened(true);
        setLocked(false);
      }
    } catch {
      setError("No se pudo completar la verificación biométrica.");
    } finally {
      prompting.current = false;
      setBusy(false);
    }
  }
  if (!user) return <>{children}</>;
  if (!ready) return <View style={{ flex: 1, backgroundColor: palette.bg }} />;
  return (
    <Context.Provider
      value={{
        locked,
        enabled,
        available,
        busy,
        error,
        toggle: () => void verify(true),
      }}
    >
      {opened && children}
      <Modal visible={locked} onRequestClose={() => {}}>
        <View
          style={{
            flex: 1,
            padding: 28,
            gap: 20,
            justifyContent: "center",
            backgroundColor: palette.bg,
          }}
        >
          <Copy kind="title">Origins está bloqueado</Copy>
          <Button
            label="Desbloquear"
            icon="lock"
            disabled={busy}
            onPress={() => void verify(false)}
          />
          {!!error && <Copy>{error}</Copy>}
          <Button
            secondary
            label="Cerrar sesión e iniciar con contraseña"
            disabled={busy}
            onPress={() => void logout()}
          />
        </View>
      </Modal>
    </Context.Provider>
  );
}
export function useDeviceLocked() {
  return useContext(Context)?.locked ?? false;
}
export function BiometricSetting() {
  const state = useContext(Context);
  if (!state || (!state.available && !state.enabled)) return null;
  return (
    <Card>
      <View style={styles.row}>
        <Copy kind="label" style={{ flex: 1 }}>
          Bloqueo biométrico
        </Copy>
        <Switch
          accessibilityLabel="Bloqueo biométrico"
          disabled={state.busy}
          value={state.enabled}
          onValueChange={state.toggle}
        />
      </View>
      <Copy kind="small">
        Protege la sesión al abrir Origins o volver del segundo plano en este
        dispositivo.
      </Copy>
      {!!state.error && <Copy>{state.error}</Copy>}
    </Card>
  );
}

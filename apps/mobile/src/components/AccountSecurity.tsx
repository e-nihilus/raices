import { useState } from "react";
import { View } from "react-native";
import { Field as TextInput , Button, Card, Copy, colors, styles } from "./ui";
import { useIsFocused } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BiometricSetting, clearLock } from "./DeviceLock";
import { useAccountResource } from "./PersonalSettings";
import { useLibrary } from "../state/LibraryProvider";
import { useGoogle } from "../lib/google";
import { endLocalSession, request, recover, sendEmail } from "../lib/api";
import { removeAudio } from "../lib/audio-files";

type Session = {
  id: string;
  current: boolean;
  device: string;
  lastSeen: string | null;
  expires: string;
};
type Security = {
  email: string | null;
  google: boolean;
  googleReady: boolean;
  hasPassword: boolean;
  sessions: Session[];
};
const titles = {
  password: "Cambiar contraseña",
  link: "Añadir correo",
  google: "Vincular Google",
  setup: "Crear contraseña",
  delete: "Eliminar mi cuenta",
  all: "Cerrar todas las sesiones",
};
type Action = keyof typeof titles;
const date = (v: string) =>
  new Date(v).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" });

export function AccountSecurity() {
  const focused = useIsFocused();
  return focused ? <SecurityPanel /> : null;
}
function SecurityPanel() {
  const { authorizeGoogle, cancelGoogle } = useGoogle();
  const lib = useLibrary();
  const { value, notice, reload } = useAccountResource<Security>("/security");
  const [busy, setBusy] = useState(false),
    [message, notify] = useState(""),
    [code, setCode] = useState(""),
    [address, setAddress] = useState(""),
    [sent, setSent] = useState(false);
  const [action, choose] = useState<Action>();
  const [password, setPassword] = useState(""),
    [next, setNext] = useState(""),
    [repeat, setRepeat] = useState(""),
    [confirmation, setConfirmation] = useState(""),
    [username, setUsername] = useState("");
  const blocked = busy || lib.recording || lib.networkBusy || lib.busy;
  function show(mode?: Action) {
    setPassword("");
    setNext("");
    setRepeat("");
    setConfirmation("");
    setUsername("");
    notify("");
    setCode("");
    setAddress("");
    setSent(false);
    choose(mode);
  }
  async function revoke(id: string) {
    setBusy(true);
    notify("");
    try {
      await request("/security/sessions/revoke", {
        method: "POST",
        body: JSON.stringify({ id }),
      });
      if (id === "all") await endLocalSession();
      else {
        reload();
        notify("Sesión cerrada.");
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "No se pudo cerrar la sesión.");
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!action || !lib.user || blocked) return;
    if (action === "all") return revoke("all");
    setBusy(true);
    notify("");
    try {
      if (action === "setup" && value?.email) {
        if (!sent) {
          await sendEmail(value.email, "recover");
          setSent(true);
          return;
        }
        await recover(value.email, code, next);
        await endLocalSession();
        return;
      }
      if (action === "link" || action === "google") {
        const google = action === "google" ? await authorizeGoogle() : null;
        if (action === "google" && !google) return;
        await request("/security/link", {
          method: "POST",
          body: JSON.stringify(
            google
              ? { action: "google", password, ...google }
              : {
                  action: sent ? "verify" : "send",
                  email: address,
                  password,
                  code,
                },
          ),
        });
        if (!google && !sent) {
          setSent(true);
          return;
        }
        show();
        reload();
        notify(google ? "Cuenta de Google vinculada." : "Correo verificado.");
        return;
      }
      await request("/security/change", {
        method: "POST",
        body: JSON.stringify({
          action,
          password,
          ...(action === "password" ? { newPassword: next } : {}),
          ...(action === "delete" ? { confirmation, username } : {}),
        }),
      });
      if (action === "delete") {
        const user = lib.user,
          items = lib.actualData.conversations;
        const clean = await Promise.allSettled([
          clearLock(user),
          AsyncStorage.removeItem("raices-library-" + user + "-v1"),
          AsyncStorage.removeItem("origins-skipped-v1/" + user),
          ...items.flatMap((item) =>
            item.audioUri ? [removeAudio(item.audioUri)] : [],
          ),
        ]);
        await endLocalSession();
        if (clean.some((r) => r.status === "rejected"))
          lib.setError(
            "Cuenta eliminada. No se pudieron borrar todas las copias locales. Borra los datos de Origins en este dispositivo.",
          );
        return;
      }
      if (action === "password") {
        await endLocalSession();
        return;
      }
    } catch (e) {
      notify(
        e instanceof Error ? e.message : "No se pudo completar la operación.",
      );
    } finally {
      setBusy(false);
    }
  }
  const field = (
    label: string,
    text: string,
    change: (v: string) => void,
    secure = true,
  ) => (
    <View style={{ gap: 6 }}>
      <Copy kind="label">{label}</Copy>
      <TextInput
        value={text}
        onChangeText={change}
        maxLength={200}
        editable={!busy}
        accessibilityLabel={label}
        autoCorrect={false}
        autoCapitalize="none"
        autoComplete={
          secure
            ? label === "Contraseña actual"
              ? "current-password"
              : "new-password"
            : "off"
        }
        secureTextEntry={secure}
        style={styles.input}
      />
    </View>
  );
  const problem = message && (
    <Copy accessibilityLiveRegion="polite" style={{ color: colors.terra }}>
      {message}
    </Copy>
  );
  if (action)
    return (
      <Card>
        <Copy kind="heading">{titles[action]}</Copy>
        {action === "password" && (
          <Copy>
            Usa al menos 8 caracteres. Se cerrarán todas las sesiones, incluida
            esta.
          </Copy>
        )}
        {action === "link" &&
          !sent &&
          field("Correo electrónico", address, setAddress, false)}
        {action === "setup" && !sent && (
          <Copy>
            Enviaremos un código a {value?.email}. Al guardar tu contraseña se
            cerrarán todas tus sesiones.
          </Copy>
        )}
        {action === "google" && (
          <Copy>
            Elige la cuenta de Google con el correo {value?.email}. Introduce
            aquí tu contraseña de Origins.
          </Copy>
        )}
        {sent && (
          <>
            <Copy>
              Si la dirección está disponible, recibirás un código de 8 cifras
              en {address || value?.email}. Caduca en 10 minutos.
            </Copy>
            {field("Código del correo", code, setCode, false)}
          </>
        )}
        {action === "all" && (
          <Copy>
            También se cerrará la sesión en este dispositivo. Tendrás que volver
            a iniciar sesión.
          </Copy>
        )}
        {action === "delete" && (
          <>
            <Copy style={{ color: colors.terra }}>
              Esta acción es irreversible. Se eliminarán tu cuenta, tus
              conexiones y los árboles, documentos y grabaciones de tus espacios
              personales. Los espacios con otros miembros se conservarán.
            </Copy>
            <Copy>
              También se borrarán los recuerdos locales pendientes de este
              dispositivo. Las copias descargadas y las de otros dispositivos se
              conservarán. Exporta antes lo que quieras guardar.
            </Copy>
            <Button
              secondary
              label="Exportar mis datos en JSON"
              disabled={blocked}
              onPress={() => void lib.run(lib.exportData)}
            />
            {field("Nombre de usuario", username, setUsername, false)}
            {field("Escribe ELIMINAR", confirmation, setConfirmation, false)}
          </>
        )}
        {action !== "all" &&
          action !== "setup" &&
          field("Contraseña actual", password, setPassword)}
        {(action === "password" || (action === "setup" && sent)) && (
          <>
            {field("Nueva contraseña", next, setNext)}
            {field("Repetir contraseña", repeat, setRepeat)}
            {!!repeat && repeat !== next && (
              <Copy>Las contraseñas no coinciden.</Copy>
            )}
          </>
        )}
        {problem}
        <Button
          label={
            action === "delete"
              ? "Eliminar cuenta definitivamente"
              : (action === "link" || action === "setup") && !sent
                ? "Enviar código"
                : titles[action]
          }
          loading={busy}
          disabled={
            blocked ||
            (action !== "all" && action !== "setup" && password.length < 8) ||
            (action === "link" && !address.includes("@")) ||
            (sent && !/^\d{8}$/.test(code)) ||
            (action === "setup" &&
              sent &&
              (next.length < 8 || repeat !== next)) ||
            (action === "password" && (next.length < 8 || repeat !== next)) ||
            (action === "delete" &&
              (confirmation !== "ELIMINAR" || username !== lib.username))
          }
          style={
            action === "delete" ? { backgroundColor: "#983c34" } : undefined
          }
          onPress={() => void confirm()}
        />
        <Button
          secondary
          label="Cancelar"
          disabled={busy && !cancelGoogle}
          onPress={cancelGoogle ?? (() => show())}
        />
      </Card>
    );
  return (
    <>
      {!!(lib.recording || lib.networkBusy) && (
        <Copy>
          Espera a que termine la grabación o el envío antes de hacer cambios.
        </Copy>
      )}
      {problem}
      <Card>
        <Copy kind="heading">Acceso a tu cuenta</Copy>
        <Copy kind="small">@{lib.username}</Copy>
        {value && (
          <>
            {value.email ? (
              <Copy>{value.email} · Verificado</Copy>
            ) : (
              <>
                <Copy>
                  Añade un correo para recuperar el acceso si olvidas tu
                  contraseña.
                </Copy>
                <Button
                  label="Añadir correo"
                  disabled={blocked}
                  onPress={() => show("link")}
                />
              </>
            )}
            {value.googleReady && value.google ? (
              <Copy kind="small">Google vinculado</Copy>
            ) : value.email && value.googleReady ? (
              <Button
                secondary
                label="Vincular Google"
                disabled={blocked}
                onPress={() => show("google")}
              />
            ) : null}
            {!value.hasPassword && (
              <Copy kind="small">
                Verifica tu correo para crear una contraseña. La necesitarás
                para eliminar tu cuenta.
              </Copy>
            )}
            <Button
              icon="key"
              secondary
              label={
                value.hasPassword ? "Cambiar contraseña" : "Crear contraseña"
              }
              disabled={blocked}
              onPress={() => show(value.hasPassword ? "password" : "setup")}
            />
          </>
        )}
      </Card>
      <BiometricSetting />
      <Card>
        <Copy kind="heading">Sesiones activas</Copy>
        {notice ??
          value?.sessions.map((s) => (
            <View key={s.id} style={{ gap: 5, paddingBottom: 10 }}>
              <Copy kind="label">
                {s.device}
                {s.current ? " · Esta sesión" : ""}
              </Copy>
              <Copy kind="small">
                {s.lastSeen
                  ? "Última actividad · " + date(s.lastSeen)
                  : "Actividad anterior sin registrar"}
              </Copy>
              <Copy kind="small">Caduca · {date(s.expires)}</Copy>
              {!s.current && (
                <Button
                  secondary
                  disabled={blocked}
                  label="Cerrar esta sesión"
                  onPress={() => void revoke(s.id)}
                />
              )}
            </View>
          ))}
        <Button
          secondary
          icon="refresh-cw"
          label="Actualizar sesiones"
          disabled={busy}
          onPress={reload}
        />
        <Button
          secondary
          icon="log-out"
          label="Cerrar todas las sesiones"
          disabled={blocked}
          onPress={() => show("all")}
        />
      </Card>
      <Card>
        <Copy kind="heading">Eliminar cuenta</Copy>
        <Copy kind="small">
          Puedes exportar tus datos antes de borrar definitivamente tu cuenta.
        </Copy>
        <Button
          secondary
          icon="trash-2"
          label={
            value?.hasPassword === false
              ? "Crear contraseña antes de eliminar"
              : "Eliminar mi cuenta"
          }
          disabled={blocked || !value}
          onPress={() => show(value?.hasPassword ? "delete" : "setup")}
        />
      </Card>
    </>
  );
}

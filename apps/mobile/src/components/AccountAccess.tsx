import { Platform } from "react-native";
import { PrivacyNotice } from "./AiConsent";
import {revocations} from "../lib/revocations";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Field as TextInput, Screen, Card, Copy, Button, styles } from "./ui";
import {
  apiUrl,
  googleLogin,
  login,
  recover,
  register,
  sendEmail,
} from "../lib/api";
import { useGoogle } from "../lib/google";

type Mode = "login" | "register" | "recover";
export function AccountAccess() {
  const pending=useSyncExternalStore(revocations.subscribe,revocations.status,()=>false);
  const { authorizeGoogle, cancelGoogle } = useGoogle();
  const [mode, setMode] = useState<Mode>("login"),
    [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false),
    [message, notify] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [code, setCode] = useState(""),
    [google, setGoogle] = useState(false);
  const signingIn = mode === "login",
    signup = mode === "register";
  useEffect(() => {
    fetch(apiUrl + "/auth/options")
      .then((r) => r.json())
      .then((data) => setGoogle(!!data.google))
      .catch(() => {});
  }, []);
  function switchTo(next: Mode) {
    setMode(next);
    setSent(false);
    setPassword("");
    setCode("");
    notify("");
    if (!email.includes("@")) setEmail("");
  }
  async function submit(action: "continue" | "google" | "resend" = "continue") {
    if (busy) return;
    setBusy(true);
    notify("");
    try {
      const address = email.trim();
      if (action === "google") {
        const input = await authorizeGoogle();
        if (input) await googleLogin(input);
      } else if (signingIn) await login(address, password);
      else if (!sent || action === "resend") {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))
          throw Error("Introduce un correo válido.");
        await sendEmail(address, mode);
        setSent(true);
        setCode("");
        if (action === "resend")
          notify("Si ha pasado un minuto, revisa tu bandeja de entrada.");
      } else if (signup) await register(address, password, code);
      else {
        await recover(address, code, password);
        switchTo("login");
        notify(
          "Contraseña restablecida. Inicia sesión con la nueva contraseña.",
        );
      }
    } catch (e) {
      notify(
        e instanceof Error ? e.message : "No se pudo acceder a tu cuenta.",
      );
    } finally {
      setBusy(false);
    }
  }
  const identifier = signingIn
    ? "Correo o nombre de usuario"
    : "Correo electrónico";
  const secret = signingIn ? "Contraseña" : "Nueva contraseña";
  return (
    <Screen hideSettings>
      {pending && <Card>
        <Copy>Sesión cerrada en este dispositivo. Falta confirmar el cierre en el servidor. Puedes revocar la sesión desde otro dispositivo en Seguridad.</Copy>
        <Button secondary label="Reintentar cierre" onPress={()=>void revocations.flush()} />
      </Card>}
      <Copy kind="title">
        {signingIn
          ? "Tu espacio familiar"
          : signup
            ? "Crear cuenta"
            : "Recuperar acceso"}
      </Copy>
      {Platform.OS === "web" && mode !== "recover" && (
        <Copy kind="small">
          ¿Navegador compartido? Cerrar la pestaña puede dejar tu sesión abierta.
          Al terminar, usa «Borrar copia y cerrar sesión» en Ajustes.
        </Copy>
      )}
      <Card>
        {google && mode !== "recover" && !sent && (
          <>
            <Button
              secondary
              label={
                cancelGoogle
                  ? "Cancelar acceso con Google"
                  : "Continuar con Google"
              }
              disabled={busy && !cancelGoogle}
              onPress={cancelGoogle ?? (() => void submit("google"))}
            />
            <Copy kind="small">O continúa con tu correo</Copy>
          </>
        )}
        {sent ? (
          <>
            <Copy>
              {signup
                ? "Si el correo está disponible, recibirás un código en "
                : "Si existe una cuenta, recibirás un código en "}
              {email.trim()}. Caduca en 10 minutos.
            </Copy>
            <TextInput
              accessibilityLabel="Código del correo"
              placeholder="Código de 8 cifras"
              keyboardType="number-pad"
              autoComplete="one-time-code"
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 8))}
              style={styles.input}
            />
          </>
        ) : (
          <>
            <Copy kind="label">{identifier}</Copy>
            <TextInput
              accessibilityLabel={identifier}
              placeholder={identifier}
              autoCorrect={false}
              autoCapitalize="none"
              autoComplete={signingIn ? "username" : "email"}
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              maxLength={254}
              style={styles.input}
            />
          </>
        )}
        {(signingIn || sent) && (
          <>
            <Copy kind="label">{secret}</Copy>
            <TextInput
              accessibilityLabel={secret}
              placeholder={secret}
              secureTextEntry
              autoComplete={signingIn ? "current-password" : "new-password"}
              value={password}
              onChangeText={setPassword}
              maxLength={200}
              style={styles.input}
            />
          </>
        )}
        {sent && (
          <Copy kind="small">
            Usa al menos 8 caracteres.
            {!signup ? " Se cerrarán todas tus sesiones." : ""}
          </Copy>
        )}
        {!!message && <Copy accessibilityLiveRegion="polite">{message}</Copy>}
        <Button
          label={
            busy
              ? "Un momento…"
              : signingIn
                ? "Iniciar sesión"
                : !sent
                  ? "Enviar código"
                  : signup
                    ? "Crear cuenta"
                    : "Restablecer contraseña"
          }
          disabled={
            busy ||
            !email.trim() ||
            (signingIn && !password) ||
            (sent && (code.length !== 8 || password.length < 8))
          }
          onPress={() => void submit()}
        />
        {signingIn ? (
          <>
            <Button
              secondary
              label="Crear cuenta"
              disabled={busy}
              onPress={() => switchTo("register")}
            />
            <Button
              secondary
              label="He olvidado mi contraseña"
              disabled={busy}
              onPress={() => switchTo("recover")}
            />
          </>
        ) : (
          <>
            {sent && (
              <>
                <Button
                  secondary
                  label="Reenviar código"
                  disabled={busy}
                  onPress={() => void submit("resend")}
                />
                <Button
                  secondary
                  label="Usar otro correo"
                  disabled={busy}
                  onPress={() => switchTo(mode)}
                />
              </>
            )}
            <Button
              secondary
              label="Volver al inicio de sesión"
              disabled={busy}
              onPress={() => switchTo("login")}
            />
          </>
        )}
      </Card>
      <PrivacyNotice />
    </Screen>
  );
}

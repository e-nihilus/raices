import { useRef, useState, type ReactNode } from "react";
import { clearBrowserCopy } from "../lib/cleanup-device";
import { Button, Card, Copy } from "./ui";

export function BrowserCopy({
  user,
  disabled,
  unsent,
  children,
}: {
  user: string;
  disabled: boolean;
  unsent: number;
  children: ReactNode;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const lock = useRef(false);
  async function clear() {
    if (disabled || lock.current) return;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await clearBrowserCopy(user);
    } catch {
      setFailed(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <Card>
        <Copy kind="heading">Navegador compartido</Copy>
        <Copy>
          «Cerrar sesión» conserva tu biblioteca, audios y borradores en este
          navegador. Otras personas con acceso al mismo perfil del navegador
          podrían leerlos.
        </Copy>
        {confirm ? (
          <>
            <Copy>
              Se borrará la copia local de esta cuenta, incluidas las
              grabaciones pendientes y las entrevistas sin terminar. Se
              conservan la cuenta, los datos del servidor y tus descargas.
            </Copy>
            {unsent > 0 && (
              <Copy kind="label">
                {unsent === 1
                  ? "Hay una grabación sin enviar."
                  : "Hay " + unsent + " grabaciones sin enviar."}
              </Copy>
            )}
            <Copy>
              Guarda primero lo que quieras conservar y cierra las demás
              pestañas de Origins. Esta acción no se puede deshacer.
            </Copy>
            {failed && (
              <Copy>
                No se pudo completar el borrado. Puede que queden datos en el
                navegador. Vuelve a intentarlo.
              </Copy>
            )}
            <Button
              destructive
              label="Confirmar borrado y salir"
              disabled={disabled || busy}
              loading={busy}
              onPress={() => void clear()}
            />
            <Button
              secondary
              label="Cancelar"
              disabled={busy}
              onPress={() => {
                setConfirm(false);
                setFailed(false);
              }}
            />
          </>
        ) : (
          <Button
            secondary
            destructive
            label="Borrar copia y cerrar sesión"
            disabled={disabled}
            onPress={() => setConfirm(true)}
          />
        )}
      </Card>
      {!confirm && children}
    </>
  );
}

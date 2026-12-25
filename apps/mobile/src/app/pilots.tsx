import { useState } from "react";
import { Redirect, useIsFocused } from "expo-router";
import { Button, Card, Copy, Screen } from "../components/ui";
import { HistoryPilot } from "../components/HistoryPilot";
import { VoicePilot } from "../components/VoicePilot";
import { useLibrary } from "../state/LibraryProvider";
export default function Pilots() {
  const { user, demo } = useLibrary();
  const focused = useIsFocused();
  const [pilot, select] = useState<"history" | "voice">();
  if (!__DEV__ && process.env.EXPO_PUBLIC_ENABLE_PILOTS !== "true") return <Redirect href="/settings" />;
  return (
    <Screen back title="Pruebas de Origins">
      <Copy kind="title">Archivo y voces</Copy>
      <Copy>
        Dos pruebas independientes con ejemplos ficticios. Ninguna accede a tus
        recuerdos, modifica el árbol ni genera cargos.
      </Copy>
      {!pilot ? (
        <>
          <Card>
            <Copy kind="heading">Fondo histórico</Copy>
            <Copy>
              Revisa coincidencias y comprueba el límite de gasto. Las consultas
              y las decisiones quedan en este dispositivo.
            </Copy>
            <Button
              label="Probar investigación histórica"
              onPress={() => select("history")}
            />
          </Card>
          <Card>
            <Copy kind="heading">Identificación de hablantes</Copy>
            <Copy>
              Evalúa la selección manual. Después puedes ensayar la retirada de
              permisos con señales artificiales.
            </Copy>
            <Button
              label="Probar selección de hablantes"
              onPress={() => select("voice")}
            />
          </Card>
        </>
      ) : (
        <>
          <Button
            secondary
            label="Salir de la prueba"
            onPress={() => select(undefined)}
          />
          {focused &&
            (pilot === "history" ? (
              <HistoryPilot account={demo ? "demo" : (user ?? "local")} />
            ) : (
              <VoicePilot key={user ?? "demo"} />
            ))}
        </>
      )}
    </Screen>
  );
}

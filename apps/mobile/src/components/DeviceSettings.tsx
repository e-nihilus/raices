import { router } from "expo-router";
import { Platform, Pressable, View, Linking } from "react-native";
import { useDevice } from "../state/DevicePreferences";
import { defaults, type DevicePreferences } from "../lib/device-preferences";
import { Button, Card, Copy, Icon, styles } from "./ui";

function Options<K extends keyof DevicePreferences>({
  setting,
  choices,
}: {
  setting: K;
  choices: [DevicePreferences[K], string][];
}) {
  const { prefs, palette, save, saving, loaded } = useDevice();
  return (
    <View style={{ gap: 8 }} accessibilityRole="radiogroup">
      {choices.map(([value, label]) => {
        const selected = prefs[setting] === value;
        return (
          <Pressable
            key={label}
            accessibilityRole="radio"
            accessibilityLabel={label}
            aria-checked={selected}
            accessibilityState={{
              checked: selected,
              disabled: saving || !loaded,
            }}
            disabled={saving || !loaded}
            onPress={() => {
              if (!selected) void save({ [setting]: value });
            }}
            style={({ pressed }) => [
              styles.row,
              {
                padding: 14,
                minHeight: 56,
                borderRadius: 16,
                backgroundColor: selected ? palette.mint : palette.card,
                borderColor: selected ? palette.primary : palette.control,
                borderWidth: 1,
                opacity: pressed ? 0.65 : 1,
              },
            ]}
          >
            <Copy kind="label" style={{ flex: 1 }}>
              {label}
            </Copy>
            <Icon name={selected ? "check-circle" : "circle"} size={19} />
          </Pressable>
        );
      })}
    </View>
  );
}
function Toggle({
  setting,
  label,
  description,
}: {
  setting:
    | "familyHome"
    | "contrast"
    | "simpleFont"
    | "reduceMotion"
    | "ready"
    | "failures";
  label: string;
  description: string;
}) {
  const { prefs, palette, save, loaded, saving } = useDevice();
  const on = prefs[setting];
  return (
    <Pressable
      accessibilityRole="switch"
      aria-checked={on}
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: on, disabled: !loaded || saving }}
      disabled={!loaded || saving}
      onPress={() => void save({ [setting]: !on })}
      style={{ gap: 5, paddingVertical: 8 }}
    >
      <View style={styles.row}>
        <Copy kind="label" style={{ flex: 1 }}>
          {label}
        </Copy>
        <View
          style={{
            backgroundColor: on ? palette.accent : palette.soft,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: on ? palette.primary : palette.muted,
            width: 50,
            height: 30,
            padding: 3,
            alignItems: on ? "flex-end" : "flex-start",
          }}
        >
          <View
            style={{
              width: 22,
              height: 22,
              borderRadius: 12,
              backgroundColor: on ? palette.onAccent : palette.muted,
            }}
          />
        </View>
      </View>
      <Copy kind="small">{description}</Copy>
    </Pressable>
  );
}
function Footer({ fields }: { fields: (keyof DevicePreferences)[] }) {
  const { save, prefs, saving, loaded, error, palette } = useDevice();
  return (
    <>
      <Copy
        accessibilityLiveRegion="polite"
        kind="small"
        style={{ color: error ? palette.error : palette.muted }}
      >
        {error ||
          (!loaded
            ? "Cargando…"
            : saving
              ? "Guardando…"
              : "Estos ajustes se guardan en este dispositivo.")}
      </Copy>
      {error && Platform.OS !== "web" && fields.includes("reminder") && (
        <Button
          secondary
          label="Abrir ajustes del dispositivo"
          onPress={() => void Linking.openSettings().catch(() => {})}
        />
      )}
      <Button
        secondary
        label="Restablecer esta sección"
        icon="refresh-cw"
        disabled={
          !loaded || saving || fields.every((k) => prefs[k] === defaults[k])
        }
        onPress={() =>
          void save(Object.fromEntries(fields.map((k) => [k, defaults[k]])))
        }
      />
    </>
  );
}
export function AppearanceSettings() {
  const { dark } = useDevice();
  return (
    <>
      <Card>
        <Copy kind="heading">Tema</Copy>
        <Copy kind="small">
          El tema del sistema sigue el modo claro u oscuro de tu dispositivo.
        </Copy>
        <Options
          setting="theme"
          choices={[
            ["light", "Claro"],
            ["dark", "Oscuro"],
            ["system", "Usar el del sistema"],
          ]}
        />
      </Card>
      <Card>
        <Copy kind="heading">Una tarde en familia</Copy>
        <Copy>
          Una fotografía, una voz y una historia que merece la pena recordar.
        </Copy>
        <Copy kind="small">
          Vista previa · {dark ? "Modo oscuro" : "Modo claro"}
        </Copy>
      </Card>
      <Footer fields={["theme"]} />
    </>
  );
}
export function AccessibilitySettings() {
  const { reduced, prefs } = useDevice();
  return (
    <>
      <Card>
        <Copy kind="heading">Tamaño del texto</Copy>
        <Copy kind="small">
          Se añade al tamaño de letra del dispositivo. Puedes ampliar las fichas
          del mapa con el zoom del árbol.
        </Copy>
        <Options
          setting="scale"
          choices={[
            [1, "Normal"],
            [1.15, "Grande"],
            [1.3, "Muy grande"],
          ]}
        />
      </Card>
      <Card>
        <Toggle
          setting="simpleFont"
          label="Letra sencilla"
          description="Usa la misma familia de letra en títulos y textos."
        />
        <Toggle
          setting="contrast"
          label="Más contraste"
          description="Refuerza el texto, los bordes y los botones."
        />
        <Toggle
          setting="reduceMotion"
          label="Reducir movimiento"
          description="Evita las transiciones de pantalla y el desplazamiento animado del árbol."
        />
        {reduced && !prefs.reduceMotion && (
          <Copy kind="small">El dispositivo ya reduce el movimiento.</Copy>
        )}
      </Card>
      <Footer fields={["scale", "contrast", "simpleFont", "reduceMotion"]} />
    </>
  );
}
export function NotificationSettings() {
  const { prefs } = useDevice();
  return (
    <>
      <Card>
        <Copy kind="heading">Mientras usas Origins</Copy>
        <Toggle
          setting="ready"
          label="Recuerdos listos"
          description="Avisa cuando termine el análisis de una conversación o documento."
        />
        <Toggle
          setting="failures"
          label="Errores de procesamiento"
          description="Avisa si necesitas reintentar un análisis."
        />
      </Card>
      <Card>
        <Copy kind="heading">Recordatorio para grabar</Copy>
        <Copy kind="small">
          {Platform.OS === "web"
            ? "Aparece dentro de Origins si tienes la web abierta o vuelves después de la hora elegida ese día."
            : "Recibirás un aviso local sin nombres ni datos familiares, incluso con la aplicación cerrada. Se aplica a este dispositivo y sigue activo al cerrar sesión."}
        </Copy>
        <Options
          setting="reminder"
          choices={[
            ["off", "Desactivado"],
            ["daily", "Cada día"],
            ["sunday", "Cada domingo"],
          ]}
        />
        {prefs.reminder !== "off" && (
          <>
            <Copy kind="label">Hora local</Copy>
            <Options
              setting="hour"
              choices={[
                [10, "10:00"],
                [17, "17:00"],
                [20, "20:00"],
              ]}
            />
          </>
        )}
      </Card>
      <Footer fields={["ready", "failures", "reminder", "hour"]} />
    </>
  );
}

export function FamilyHomeSetting() {
  const { prefs, error, saving } = useDevice();
  return (
    <Card>
      <Toggle
        setting="familyHome"
        label="Modo familiar"
        description="Abre Origins con tres opciones grandes para grabar, escuchar y ver tu familia. Se aplica a este dispositivo."
      />
      {!!error && <Copy accessibilityLiveRegion="polite">{error}</Copy>}
      {prefs.familyHome && (
        <Button
          disabled={saving}
          label="Ir al inicio familiar"
          icon="home"
          onPress={() => router.navigate("/")}
        />
      )}
    </Card>
  );
}

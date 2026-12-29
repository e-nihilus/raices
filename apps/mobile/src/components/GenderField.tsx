import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { familyGraph, genderOptions, type PersonGender } from "@raices/shared";
import { request } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";
import { useDevice } from "../state/DevicePreferences";
import { inferredGender } from "./family-kinship";
import { Button, Card, Copy, Icon, styles } from "./ui";

const labels: Record<PersonGender, string> = {
  female: "Femenino",
  male: "Masculino",
  nonbinary: "No binario",
  unspecified: "Sin indicar",
};
type Choice = PersonGender | null;

export function GenderField({ personId }: { personId: string }) {
  const { data, refresh } = useLibrary();
  const { palette } = useDevice();
  const saved = data.genderOverrides?.[personId] ?? null;
  const inferred = useMemo(() => {
    const links = data.relationships ?? [];
    return inferredGender(personId, links, familyGraph(data.people, links));
  }, [personId, data.people, data.relationships]);
  const [edit, setEdit] = useState<{ previous: Choice; value: Choice }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (!edit || busy) return;
    setBusy(true);
    setError("");
    try {
      await request("/people/" + personId + "/gender", {
        method: "PUT",
        body: JSON.stringify({ gender: edit.value, previous: edit.previous }),
      });
      setEdit(undefined);
      await refresh().catch(() =>
        setError("Cambio guardado. Falta sincronizar la ficha desde Familia."),
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo guardar el género.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Copy kind="heading">Género</Copy>
      {!edit ? (
        <>
          <Copy>{labels[saved ?? inferred ?? "unspecified"]}</Copy>
          <Copy kind="small">
            {saved
              ? "Elegido manualmente"
              : inferred
                ? "Deducido de los parentescos. Puedes corregirlo."
                : "Opcional. No hay datos suficientes para deducirlo."}
          </Copy>
          <Button
            secondary
            icon="edit-2"
            label={saved || inferred ? "Editar género" : "Indicar género"}
            onPress={() => {
              setError("");
              setEdit({ previous: saved, value: saved });
            }}
          />
        </>
      ) : (
        <>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="Género opcional"
          >
            {[null, ...genderOptions].map((value) => {
              const selected = value === edit.value;
              const label = value
                ? labels[value]
                : "Automático · " +
                  (inferred ? labels[inferred] : "Sin indicar");
              return (
                <Pressable
                  key={value ?? "auto"}
                  accessibilityRole="radio"
                  accessibilityLabel={label}
                  accessibilityState={{ checked: selected, disabled: busy }}
                  disabled={busy}
                  onPress={() => setEdit({ ...edit, value })}
                  style={[
                    styles.row,
                    {
                      minHeight: 46,
                      padding: 8,
                      borderRadius: 10,
                      backgroundColor: selected ? palette.mint : "transparent",
                    },
                  ]}
                >
                  <Icon name={selected ? "check-circle" : "circle"} size={18} />
                  <Copy>{label}</Copy>
                </Pressable>
              );
            })}
          </View>
          <Copy kind="small">
            El modo automático se actualiza con los parentescos. Las demás
            opciones se mantienen hasta que las cambies.
          </Copy>
          <Button
            label="Guardar género"
            loading={busy}
            disabled={busy || edit.value === edit.previous}
            onPress={() => void save()}
          />
          <Button
            secondary
            label="Cancelar"
            disabled={busy}
            onPress={() => {
              setEdit(undefined);
              setError("");
            }}
          />
        </>
      )}
      {!!error && (
        <Copy accessibilityRole="alert" style={{ color: palette.terra }}>
          {error}
        </Copy>
      )}
    </Card>
  );
}

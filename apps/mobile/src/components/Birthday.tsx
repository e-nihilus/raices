import { useEffect, useState } from "react";
import { AppState, View } from "react-native";
import { Field as TextInput , Button, Card, Copy, colors, styles } from "./ui";
import {
  ageInYears,
  calendarDate,
  normalizeName,
  validBirthday,
} from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { request } from "../lib/api";

export function Birthday({ personId }: { personId: string }) {
  const { data, refresh } = useLibrary();
  const saved = data.birthdays?.[personId] ?? null;
  const [editing, edit] = useState(false);
  const [previous, remember] = useState<string | null>(null);
  const [fields, setFields] = useState(["", "", ""]);
  const [removing, remove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [today, setToday] = useState(() => calendarDate());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      clearTimeout(timer);
      const now = new Date();
      setToday(calendarDate(now));
      timer = setTimeout(
        update,
        new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() + 1,
        ).getTime() -
          now.getTime() +
          100,
      );
    }
    update();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") update();
    });
    return () => {
      clearTimeout(timer);
      listener.remove();
    };
  }, []);
  const deceased = [...data.conversations, ...(data.documents ?? [])].some(
    (item) =>
      item.events.some(
        (e) =>
          e.certainty === "confirmed" &&
          e.personIds.length === 1 &&
          e.personIds[0] === personId &&
          /^(muerte|fallecio|murio|death|defuncion|fallecimiento)$/.test(
            normalizeName(e.type),
          ),
      ),
  );
  const age = saved ? ageInYears(saved, today) : null;
  function start() {
    remember(saved);
    setFields(saved ? saved.split("-").reverse() : ["", "", ""]);
    setError("");
    remove(false);
    edit(true);
  }
  async function save() {
    const [day, month, year] = fields;
    const date = removing
      ? null
      : [year, month.padStart(2, "0"), day.padStart(2, "0")].join("-");
    if (date !== null && !validBirthday(date, today)) {
      setError(
        "Indica un día, mes y año válidos. La fecha no puede ser futura.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      await request("/people/" + personId + "/birthday", {
        method: "PUT",
        body: JSON.stringify({ date, previous }),
      });
      edit(false);
      await refresh().catch(() =>
        setError("Cambio guardado. Falta sincronizar la ficha desde Familia."),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar la fecha.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Copy kind="heading">Cumpleaños</Copy>
      {!editing ? (
        <>
          {saved && (
            <View
              style={[
                styles.row,
                { justifyContent: "space-between", flexWrap: "wrap" },
              ]}
            >
              <Copy>{saved.split("-").reverse().join("/")}</Copy>
              {age !== null && !deceased && (
                <Copy style={{ fontWeight: "600", color: colors.primary }}>
                  {age} {age === 1 ? "año" : "años"}
                </Copy>
              )}
            </View>
          )}
          <Button
            secondary
            icon="calendar"
            disabled={busy}
            label={saved ? "Editar cumpleaños" : "Añadir cumpleaños"}
            onPress={start}
          />
        </>
      ) : (
        <>
          {removing ? (
            <Copy>
              ¿Quitar la fecha de nacimiento de esta ficha? Los recuerdos y
              documentos se conservarán.
            </Copy>
          ) : (
            <>
              <Copy kind="small">Fecha de nacimiento</Copy>
              <View style={[styles.row, { alignItems: "flex-start" }]}>
                {["Día", "Mes", "Año"].map((label, i) => (
                  <View
                    key={label}
                    style={{ flex: i === 2 ? 1.4 : 1, gap: 5, minWidth: 0 }}
                  >
                    <Copy kind="label">{label}</Copy>
                    <TextInput
                      accessibilityLabel={label + " de nacimiento"}
                      style={[
                        styles.input,
                        {
                          textAlign: "center",
                          paddingHorizontal: 6,
                          minWidth: 0,
                        },
                      ]}
                      keyboardType="number-pad"
                      placeholder={["DD", "MM", "AAAA"][i]}
                      maxLength={i === 2 ? 4 : 2}
                      editable={!busy}
                      value={fields[i]}
                      onChangeText={(value) => {
                        setFields((old) =>
                          old.map((f, j) =>
                            i === j ? value.replace(/\D/g, "") : f,
                          ),
                        );
                        setError("");
                      }}
                    />
                  </View>
                ))}
              </View>
            </>
          )}
          <Button
            label={removing ? "Confirmar eliminación" : "Guardar cumpleaños"}
            loading={busy}
            disabled={busy}
            onPress={() => void save()}
          />
          {previous && !removing && (
            <Button
              secondary
              label="Quitar cumpleaños"
              disabled={busy}
              onPress={() => {
                remove(true);
                setError("");
              }}
            />
          )}
          <Button
            secondary
            label="Cancelar"
            disabled={busy}
            onPress={() => {
              edit(false);
              setError("");
            }}
          />
        </>
      )}
      {!!error && (
        <Copy accessibilityRole="alert" style={{ color: colors.terra }}>
          {error}
        </Copy>
      )}
    </Card>
  );
}

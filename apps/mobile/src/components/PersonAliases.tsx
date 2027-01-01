import { useState } from "react";
import { View } from "react-native";
import { aliasConcern, type AliasInfo, type Person } from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { request, ApiError } from "../lib/api";
import { Button, Copy, Field, styles } from "./ui";
import { PersonSection } from "./PersonSection";

const labels: Record<AliasInfo["origin"], string> = {
  manual: "Edición manual",
  audio: "Análisis de audio",
  document: "Análisis de documento",
  merge: "Fusión de fichas",
  rename: "Nombre anterior",
  unknown: "Origen desconocido",
};
type Action =
  | { action: "add" | "edit"; index: number }
  | { action: "remove" | "confirm"; index: number };

export function PersonAliases({ person }: { person: Person }) {
  const lib = useLibrary();
  const [change, choose] = useState<Action>();
  const [text, update] = useState("");
  const [busy, working] = useState(false);
  const [error, warn] = useState("");
  const concerns = person.aliases.map((_, i) =>
    aliasConcern(person, i, lib.data.people),
  );
  const pending = concerns.filter(Boolean).length;
  function start(next?: Action) {
    choose(next);
    update(next?.action === "edit" ? person.aliases[next.index] : "");
    warn("");
  }
  async function save() {
    if (!change || busy) return;
    working(true);
    warn("");
    let saved = false;
    try {
      await request("/people/" + person.id + "/aliases", {
        method: "PATCH",
        body: JSON.stringify({
          name: person.name,
          previous: person.aliases,
          change: { ...change, value: text.trim() },
        }),
      });
      saved = true;
      await lib.refresh();
      start();
    } catch (e) {
      warn(
        saved
          ? "Cambio guardado. Actualiza la ficha para verlo."
          : e instanceof ApiError
            ? e.message
            : "No se pudo confirmar el cambio. Comprueba la conexión.",
      );
    } finally {
      working(false);
    }
  }
  const editing = change?.action === "edit" || change?.action === "add";
  return (
    <PersonSection
      title="Alias"
      icon="tag"
      summary={
        pending
          ? person.aliases.join(" · ") + " · " + pending + " por revisar"
          : person.aliases.length
            ? person.aliases.join(" · ")
            : "Añadir alias"
      }
    >
      {!!error && <Copy accessibilityRole="alert">{error}</Copy>}
      {person.aliases.map((alias, i) => {
        const info = person.aliasInfo?.[i];
        const source =
          info?.sourceId &&
          (info.origin === "audio"
            ? lib.data.conversations
            : lib.data.documents
          )?.find((item) => item.id === info.sourceId);
        return (
          <View key={i} style={{ gap: 8 }}>
            <Copy kind="label">{alias}</Copy>
            <Copy kind="small">
              {labels[info?.origin ?? "unknown"]}
              {source ? " · " + source.title : ""}
              {info?.confirmed ? " · Confirmado" : ""}
            </Copy>
            {!!concerns[i] && <Copy>{concerns[i]}</Copy>}
            {!change && (
              <>
                {!!concerns[i] && (
                  <Button
                    secondary
                    label={"Confirmar alias · " + alias}
                    onPress={() => start({ action: "confirm", index: i })}
                  />
                )}
                <View style={[styles.row, { flexWrap: "wrap" }]}>
                  <Button
                    secondary
                    icon="edit-3"
                    label={"Editar · " + alias}
                    onPress={() => start({ action: "edit", index: i })}
                  />
                  <Button
                    secondary
                    destructive
                    icon="trash-2"
                    label={"Eliminar · " + alias}
                    onPress={() => start({ action: "remove", index: i })}
                  />
                </View>
              </>
            )}
          </View>
        );
      })}
      {change ? (
        <>
          {editing ? (
            <Field
              accessibilityLabel="Texto del alias"
              placeholder="Nombre o apodo"
              style={styles.input}
              maxLength={100}
              editable={!busy}
              value={text}
              onChangeText={update}
            />
          ) : (
            <Copy>
              {change.action === "remove" ? "¿Eliminar" : "¿Confirmar"} «
              {person.aliases[change.index]}» como alias de {person.name}? Los
              recuerdos originales se conservan.
            </Copy>
          )}
          <Button
            loading={busy}
            disabled={busy || (editing && !text.trim())}
            destructive={change.action === "remove"}
            label={
              editing
                ? "Guardar alias"
                : change.action === "remove"
                  ? "Eliminar alias"
                  : "Sí, es su alias"
            }
            onPress={() => void save()}
          />
          <Button
            secondary
            disabled={busy}
            label="Cancelar"
            onPress={() => start()}
          />
        </>
      ) : (
        <Button
          secondary
          icon="plus"
          label="Añadir alias"
          onPress={() => start({ action: "add", index: person.aliases.length })}
        />
      )}
    </PersonSection>
  );
}

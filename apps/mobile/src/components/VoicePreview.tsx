import {
  checkVoiceBatch,
  coupleType,
  previewLinks,
  voiceChange,
  voiceMatches,
  voiceTypes,
  type VoiceBatch,
  type VoiceDraft,
  type VoiceTurn,
} from "@raices/shared";
import { randomUUID } from "expo-crypto";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Switch, View } from "react-native";
import { coupleLabels } from "./CoupleEditor";
import { FamilyTreeMap } from "./FamilyTreeMap";
import { PersonPicker } from "./PersonalSettings";
import {
  Badge,
  Button,
  Card,
  Copy,
  Field as TextInput,
  colors,
  styles,
} from "./ui";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";

export function VoicePreview({
  initial,
  history,
  busy,
  apply,
  back,
}: {
  initial: VoiceDraft;
  history: VoiceTurn[];
  busy: boolean;
  apply: (b: VoiceBatch) => void;
  back: () => void;
}) {
  const { palette } = useDevice();
  const { data, index } = useLibrary();
  const [id] = useState(() => randomUUID());
  const [nodes, setNodes] = useState(() =>
    initial.people.map((p, i) => ({
      ...p,
      id: p.existingId || "new-" + i,
      local: "new-" + i,
      allowDuplicate: false,
    })),
  );
  const [links, setLinks] = useState(() =>
    initial.links.map((l) => ({ ...l, selected: true })),
  );
  const [picker, setPicker] = useState("");
  const [focus, setFocus] = useState("");
  const node = (key: string) => nodes.find((n) => n.key === key)!;
  const name = (key: string) =>
    index.personName(node(key).id) || node(key).name;
  const change = (key: string, patch: Partial<(typeof nodes)[number]>) =>
    setNodes((old) => old.map((n) => (n.key === key ? { ...n, ...patch } : n)));
  const selected = links.filter((l) => l.selected);
  const batch: VoiceBatch = {
    id,
    people: nodes
      .filter(
        (n) =>
          n.id === n.local &&
          selected.some((l) => l.from === n.key || l.to === n.key),
      )
      .map((n) => ({
        id: n.id,
        name: n.name.trim(),
        allowDuplicate: n.allowDuplicate,
      })),
    links: selected.map((l) =>
      voiceChange(data.relationships ?? [], {
        fromId: node(l.from).id,
        toId: node(l.to).id,
        type: l.type,
      }),
    ),
  };
  const reason =
    batch.people.length > 60
      ? "Divide el dictado en sesiones de hasta 60 personas."
      : !selected.length
        ? "Selecciona al menos un vínculo."
        : checkVoiceBatch(data.people, data.relationships || [], batch);
  const people = [
    ...data.people,
    ...batch.people.map((p) => ({ ...p, aliases: [], candidateIds: [] })),
  ];
  const relationships = previewLinks(data.relationships ?? [], batch.links);
  function label(type: string) {
    const status = coupleType(type);
    return status ? coupleLabels[status] : type;
  }
  return (
    <>
      <Badge>VISTA PREVIA · SIN GUARDAR</Badge>
      <Copy kind="heading">
        {batch.people.length} fichas nuevas · {selected.length} vínculos
      </Copy>
      <Button
        secondary
        disabled={busy}
        label={
          initial.question
            ? "Volver a la pregunta"
            : "Volver y corregir el dictado"
        }
        onPress={back}
      />
      {history.length > 0 && (
        <Card>
          <Copy kind="heading">Aclaraciones utilizadas</Copy>
          {history.map((turn, i) => (
            <View key={i}>
              <Copy kind="small">{turn.question}</Copy>
              <Copy>{turn.answer}</Copy>
            </View>
          ))}
        </Card>
      )}
      {initial.warnings.map((w, i) => (
        <Copy key={i} style={{ color: colors.warning }}>
          {w}
        </Copy>
      ))}
      {!links.length && (
        <Copy>
          No encontré vínculos directos para añadir. Prueba con nombres
          completos y una relación por frase.
        </Copy>
      )}
      {nodes.map((n) => {
        const fresh = n.id === n.local;
        const possible = voiceMatches(n.name, data.people);
        return (
          <Card key={n.key}>
            <Copy kind="label">
              {fresh
                ? "Nueva ficha"
                : n.key === "yo"
                  ? "Quien habla"
                  : "Ficha existente"}{" "}
              · {name(n.key)}
            </Copy>
            {n.key !== "yo" && (
              <>
                {fresh && (
                  <TextInput
                    accessibilityLabel={"Nombre de " + n.name}
                    value={n.name}
                    editable={!busy}
                    maxLength={180}
                    onChangeText={(value) =>
                      change(n.key, { name: value, allowDuplicate: false })
                    }
                    style={styles.input}
                  />
                )}
                {fresh && possible.length > 0 && (
                  <Copy style={{ color: colors.warning }}>
                    Posible coincidencia con{" "}
                    {possible.map((p) => index.personName(p.id)).join(", ")}.
                  </Copy>
                )}
                {fresh &&
                  voiceMatches(
                    n.name,
                    people.filter((p) => p.id !== n.id),
                  ).length > 0 && (
                    <View style={styles.row}>
                      <Switch
                        disabled={busy}
                        value={n.allowDuplicate}
                        onValueChange={(value) =>
                          change(n.key, { allowDuplicate: value })
                        }
                      />
                      <Copy>Es otra persona</Copy>
                    </View>
                  )}
                <Button
                  secondary
                  disabled={busy}
                  label={
                    picker === n.key
                      ? "Cerrar búsqueda"
                      : "Elegir ficha existente"
                  }
                  onPress={() => setPicker(picker === n.key ? "" : n.key)}
                />
                {picker === n.key && !busy && (
                  <PersonPicker
                    showKinship
                    select={(p) => {
                      change(n.key, { id: p.id });
                      setPicker("");
                    }}
                  />
                )}
                {!fresh && (
                  <Button
                    secondary
                    disabled={busy}
                    label="Crear una ficha distinta"
                    onPress={() =>
                      change(n.key, { id: n.local, allowDuplicate: false })
                    }
                  />
                )}
              </>
            )}
          </Card>
        );
      })}
      {links.map((l, i) => (
        <Card
          key={i}
          style={{ backgroundColor: l.selected ? palette.card : palette.soft }}
        >
          <View style={styles.row}>
            <Switch
              accessibilityLabel={"Incluir vínculo " + (i + 1)}
              disabled={busy}
              value={l.selected}
              onValueChange={(value) =>
                setLinks((old) =>
                  old.map((r, j) => (i === j ? { ...r, selected: value } : r)),
                )
              }
            />
            <Copy kind="heading" style={{ flex: 1 }}>
              {coupleType(l.type)
                ? `${name(l.from)} y ${name(l.to)} · ${label(l.type)}`
                : `${name(l.from)} es ${l.type} de ${name(l.to)}`}
            </Copy>
          </View>
          <Copy kind="small">«{l.quote}»</Copy>
          {l.selected && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {voiceTypes.map((type) => (
                <Pressable
                  key={type}
                  accessibilityRole="button"
                  accessibilityState={{ selected: type === l.type }}
                  disabled={busy}
                  onPress={() =>
                    setLinks((old) =>
                      old.map((r, j) => (i === j ? { ...r, type } : r)),
                    )
                  }
                  style={{
                    borderRadius: 18,
                    padding: 10,
                    backgroundColor:
                      type === l.type ? palette.mint : palette.soft,
                  }}
                >
                  <Copy>{label(type)}</Copy>
                </Pressable>
              ))}
            </View>
          )}
        </Card>
      ))}
      {reason ? (
        <Copy style={{ color: colors.warning }}>{reason}</Copy>
      ) : (
        <>
          <Copy kind="heading">Así quedaría el árbol</Copy>
          <Copy kind="small">
            Las fichas nuevas aparecen en verde. Toca una ficha para ver su
            nombre.
          </Copy>
          <FamilyTreeMap
            people={people}
            relationships={relationships}
            previewIds={new Set(batch.people.map((p) => p.id))}
            referencePersonId={data.referencePersonId}
            onOpenPerson={setFocus}
          />
          {!!focus && (
            <Copy>
              {index.personName(focus) ??
                people.find((p) => p.id === focus)?.name}
            </Copy>
          )}
        </>
      )}
      {!!links.length && (
        <Button
          icon="check"
          label={"Aplicar cambios (" + selected.length + ")"}
          disabled={!!reason || busy}
          onPress={() => void apply(batch)}
        />
      )}
      <Button
        secondary
        label="Cancelar sin guardar"
        disabled={busy}
        onPress={() => router.back()}
      />
    </>
  );
}

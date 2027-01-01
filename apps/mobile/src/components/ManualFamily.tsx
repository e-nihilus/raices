import { useState } from "react";
import { Switch, View } from "react-native";
import { Field as TextInput , Button, Card, Copy, styles } from "./ui";
import {
  familyGraph,
  relativeTypes,
  directKind,
  familyVariant,
  manualRelativeRestrictions,
  type Person,
} from "@raices/shared";
import { request } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";

const types = relativeTypes;

export function ReferencePerson() {
  const lib = useLibrary();
  const [name, setName] = useState("");
  return (
    <Card>
      <Copy kind="heading">Empieza tu árbol</Copy>
      <Copy kind="small">Crea tu ficha para comenzar a añadir familiares.</Copy>
      <TextInput
        accessibilityLabel="Tu nombre"
        placeholder="Tu nombre y apellidos"
        style={styles.input}
        value={name}
        onChangeText={setName}
        maxLength={180}
      />
      <Button
        label="Crear mi ficha"
        disabled={!name.trim()}
        onPress={() =>
          void lib.run(async () => {
            await request("/people", {
              method: "POST",
              body: JSON.stringify({ name: name.trim() }),
            });
            setName("");
            await lib.refresh();
          })
        }
      />
    </Card>
  );
}

export function AddRelative({ person, initiallyOpen = false }: { person: Person; initiallyOpen?: boolean }) {
  const lib = useLibrary();
  const [open, setOpen] = useState(initiallyOpen);
  const [type, setType] = useState<(typeof types)[number] | null>(null);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [name, setName] = useState("");
  const [aliases, setAliases] = useState("");
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [targetId, setTargetId] = useState("");
  const [coParent, setCoParent] = useState("");
  const [sharedParents, setSharedParents] = useState<string[]>([]);
  const [sharedChildren, setSharedChildren] = useState<string[]>([]);
  const [sharedParentType, setSharedParentType] = useState<
    "padre" | "madre" | "progenitor"
  >("progenitor");
  const toggle = (
    <Button
      secondary
      icon={open ? "x" : "user-plus"}
      label={open ? "Cerrar formulario" : "Añadir familiar"}
      expanded={open}
      onPress={() => setOpen(!open)}
    />
  );
  if (!open) return toggle;
  const people = lib.data.people.filter((item) => item.id !== person.id);
  const graph = familyGraph(lib.data.people, lib.data.relationships || []);
  const partners = directKind(type ?? "") === "child"
    ? people.filter(({ id }) =>
        graph.partners.some((pair) => pair.includes(person.id) && pair.includes(id)),
      )
    : [];
  const childParents = mode === "existing" ? graph.parentsByChild.get(targetId) : undefined;
  const canShare = (id: string) =>
    mode === "new" ||
    (targetId !== id && new Set([...(childParents ?? []), person.id, id]).size <= 2);
  const coParentId = partners.find(({ id }) => id === coParent && canShare(id))?.id;
  const half = familyVariant(type ?? "") === "half";
  const addingSibling = directKind(type ?? "") === "sibling";
  const couple = directKind(type ?? "") === "partner";
  const parents = people.filter((p) =>
    graph.parentsByChild.get(person.id)?.has(p.id),
  );
  const selectedParents = parents
    .filter((p) => sharedParents.includes(p.id))
    .map((p) => p.id);
  const children = people.filter((item) =>
    graph.parentsByChild.get(item.id)?.has(person.id),
  );
  const childAvailable = (childId: string) => {
    const parents = graph.parentsByChild.get(childId);
    return (
      !parents ||
      parents.size < 2 ||
      (mode === "existing" && parents.has(targetId))
    );
  };
  const selectedChildren = sharedChildren.filter(
    (id) => children.some((child) => child.id === id) && childAvailable(id),
  );
  const restrictions = manualRelativeRestrictions(
    lib.data.people,
    lib.data.relationships || [],
    person.id,
  );
  const reason = (item: (typeof types)[number]) =>
    item in restrictions
      ? restrictions[item as keyof typeof restrictions]
      : undefined;
  return (
    <View style={{ gap: 10 }}>
      {toggle}
      <Card>
          <Copy kind="heading">Añadir familiar de {person.name}</Copy>
          <Copy kind="small">
            Selecciona el parentesco de la persona que vas a añadir respecto a{" "}
            {person.name}.
          </Copy>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {types.map((item) => (
              <Button
                key={item}
                secondary={type !== item}
                label={item}
                disabled={Boolean(reason(item))}
                onPress={() => {
                  setType(item);
                  setCoParent("");
                  setSharedParents([]);
                  setSharedChildren([]);
                }}
              />
            ))}
          </View>
          {[...new Set(Object.values(restrictions))].map((message) => (
            <Copy key={message} kind="small">
              {message}
            </Copy>
          ))}
          <View style={styles.row}>
            <Button
              secondary={mode !== "new"}
              label="Persona nueva"
              onPress={() => { setMode("new"); setCoParent(""); }}
            />
            <Button
              secondary={mode !== "existing"}
              label="Ya está en el árbol"
              onPress={() => { setMode("existing"); setCoParent(""); }}
            />
          </View>
          {mode === "new" ? (
            <>
              <TextInput
                accessibilityLabel="Nombre del familiar"
                placeholder="Nombre y apellidos"
                style={styles.input}
                value={name}
                onChangeText={setName}
                maxLength={180}
              />
              <TextInput
                accessibilityLabel="Apodos del familiar"
                placeholder="Apodos, separados por comas (opcional)"
                style={styles.input}
                value={aliases}
                onChangeText={setAliases}
                maxLength={500}
              />
              <View style={[styles.row, { justifyContent: "space-between" }]}>
                <Copy style={{ flex: 1 }}>
                  Es otra persona con el mismo nombre
                </Copy>
                <Switch
                  accessibilityLabel="Permitir mismo nombre"
                  value={allowDuplicate}
                  onValueChange={setAllowDuplicate}
                />
              </View>
            </>
          ) : (
            <>
              <Copy kind="small">Selecciona una ficha existente:</Copy>
              {people.map((item) => (
                <Button
                  key={item.id}
                  secondary={targetId !== item.id}
                  label={item.name}
                  onPress={() => { setTargetId(item.id); setCoParent(""); }}
                />
              ))}
              {!people.length && (
                <Copy kind="small">Aún no hay otra persona en el árbol.</Copy>
              )}
            </>
          )}
          {partners.map((partner) => {
            const recorded = childParents?.has(partner.id);
            const label = `¿También es ${type} de ${partner.name}?`;
            return (
              <View key={partner.id} style={[styles.row, { justifyContent: "space-between" }]}>
                <Copy style={{ flex: 1 }}>
                  {label}
                  {recorded
                    ? " Ya figura en su ficha."
                    : !canShare(partner.id)
                      ? " Revisa los progenitores de la ficha seleccionada."
                      : ""}
                </Copy>
                <Switch
                  accessibilityLabel={label}
                  disabled={recorded || !canShare(partner.id)}
                  value={recorded || coParentId === partner.id}
                  onValueChange={(selected) => setCoParent(selected ? partner.id : "")}
                />
              </View>
            );
          })}
          {addingSibling && (
            <View style={{ gap: 8 }}>
              <Copy kind="label">
                {half
                  ? "Elige un único progenitor en común, o déjalo pendiente si lo desconoces."
                  : "¿Qué padres tienen en común?"}
              </Copy>
              {parents.map((parent) => (
                <View
                  key={parent.id}
                  style={[styles.row, { justifyContent: "space-between" }]}
                >
                  <Copy style={{ flex: 1 }}>{parent.name}</Copy>
                  <Switch
                    accessibilityLabel={`Comparten a ${parent.name}`}
                    value={selectedParents.includes(parent.id)}
                    onValueChange={(selected) =>
                      setSharedParents((current) =>
                        selected
                          ? half
                            ? [parent.id]
                            : [...new Set([...current, parent.id])]
                          : current.filter((id) => id !== parent.id),
                      )
                    }
                  />
                </View>
              ))}
            </View>
          )}
          {couple && children.length > 0 && (
            <View style={{ gap: 8 }}>
              <Copy kind="label">¿Tienen hijos en común?</Copy>
              <Copy kind="small">
                Marca solo los hijos que también lo sean de esta pareja.
              </Copy>
              {children.map((child) => (
                <View
                  key={child.id}
                  style={[styles.row, { justifyContent: "space-between" }]}
                >
                  <Copy style={{ flex: 1 }}>
                    {child.name}
                    {!childAvailable(child.id)
                      ? " · Ya tiene dos padres registrados"
                      : ""}
                  </Copy>
                  <Switch
                    accessibilityLabel={`Hijo compartido: ${child.name}`}
                    disabled={!childAvailable(child.id)}
                    value={selectedChildren.includes(child.id)}
                    onValueChange={(selected) =>
                      setSharedChildren((current) =>
                        selected
                          ? [...new Set([...current, child.id])]
                          : current.filter((id) => id !== child.id),
                      )
                    }
                  />
                </View>
              ))}
              {selectedChildren.length > 0 && (
                <>
                  <Copy kind="small">
                    La pareja es, respecto a los hijos marcados:
                  </Copy>
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
                  >
                    {(
                      [
                        ["padre", "Padre"],
                        ["madre", "Madre"],
                        ["progenitor", "Sin especificar"],
                      ] as const
                    ).map(([value, label]) => (
                      <Button
                        key={value}
                        secondary={sharedParentType !== value}
                        label={label}
                        onPress={() => setSharedParentType(value)}
                      />
                    ))}
                  </View>
                </>
              )}
            </View>
          )}
          <Button
            label="Guardar familiar"
            disabled={
              !type ||
              Boolean(reason(type)) ||
              (addingSibling && !half && !selectedParents.length) ||
              (mode === "new" ? !name.trim() : !targetId)
            }
            onPress={() =>
              void lib.run(async () => {
                if (!type || reason(type)) return;
                if (mode === "new")
                  await request(`/people/${person.id}/relatives`, {
                    method: "POST",
                    body: JSON.stringify({
                      name: name.trim(),
                      aliases: aliases
                        .split(",")
                        .map((part) => part.trim())
                        .filter(Boolean),
                      allowDuplicate,
                      type,
                      coParentId,
                      sharedParents:
                        addingSibling && selectedParents.length
                          ? selectedParents
                          : undefined,
                      sharedChildren: couple ? selectedChildren : [],
                      sharedParentType,
                    }),
                  });
                else
                  await request("/family/relationships", {
                    method: "POST",
                    body: JSON.stringify({
                      fromId: targetId,
                      toId: person.id,
                      type,
                      coParentId,
                      sharedParents:
                        addingSibling && selectedParents.length
                          ? selectedParents
                          : undefined,
                      sharedChildren: couple ? selectedChildren : [],
                      sharedParentType,
                    }),
                  });
                setName("");
                setAliases("");
                setAllowDuplicate(false);
                setTargetId("");
                setCoParent("");
                setSharedChildren([]);
                setSharedParents([]);
                setSharedParentType("progenitor");
                setOpen(false);
                await lib.refresh();
              })
            }
          />
          <Copy kind="small">
            Para añadir un abuelo o un primo, abre primero la ficha de su
            familiar directo.
          </Copy>
      </Card>
    </View>
  );
}

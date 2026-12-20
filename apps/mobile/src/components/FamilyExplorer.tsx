import { useState, useMemo } from "react";
import { View, TextInput } from "react-native";
import { router } from "expo-router";
import { normalizeName, type Library } from "@raices/shared";
import { familyRoute } from "../lib/family-route";
import { Button, Card, Copy, colors } from "./ui";

export function FamilyExplorer({
  data,
  start,
  focus,
  change,
}: {
  data: Library;
  start: string;
  focus: string;
  change: (id: string) => void;
}) {
  const [mode, setMode] = useState<"center" | "route">();
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState("");
  const [limit, setLimit] = useState(6);
  const route = useMemo(
    () => (target ? familyRoute(data, start, target) : []),
    [start, target, data],
  );
  const name = (id: string) => data.people.find((p) => p.id === id)?.name;
  const list = data.people.filter(
    (p) =>
      (mode !== "route" || p.id !== start) &&
      normalizeName([p.name, ...p.aliases].join(" ")).includes(
        normalizeName(query),
      ),
  );
  const open = (m: typeof mode) => {
    setMode(m);
    setLimit(6);
    setQuery("");
    setTarget("");
  };
  const affinity =
    route.length > 1 &&
    route.some((s) => s.kind === "Pareja") &&
    route.some((s) =>
      ["Filiación", "Adopción", "Hermanos", "Medios hermanos"].includes(s.kind),
    );
  return (
    <Card>
      <Copy kind="label">Explorar desde {name(start)}</Copy>
      <Copy kind="small">
        El centro de la vista es temporal. Tu ficha de referencia se mantiene.
      </Copy>
      {!mode && (
        <>
          <Button
            secondary
            label="Centrar en otra persona"
            onPress={() => open("center")}
          />
          {data.people.length > 1 && (
            <Button
              secondary
              label="Ver recorrido entre personas"
              onPress={() => open("route")}
            />
          )}
          {focus && (
            <Button
              secondary
              label="Restaurar vista inicial"
              onPress={() => {
                change("");
                open(undefined);
              }}
            />
          )}
        </>
      )}
      {mode && (
        <>
          <Copy>
            {mode === "route"
              ? "Elige el destino"
              : "Elige el centro del árbol"}
          </Copy>
          <TextInput
            accessibilityLabel="Buscar familiar"
            placeholder="Nombre o alias"
            style={{
              minHeight: 46,
              borderColor: colors.primary,
              borderWidth: 1,
              padding: 10,
              borderRadius: 10,
            }}
            value={query}
            onChangeText={(v) => {
              setQuery(v);
              setLimit(6);
            }}
          />
          {list.slice(0, limit).map((p) => (
            <Button
              secondary
              key={p.id}
              label={
                [p.name, ...p.aliases].join(" · ") +
                (data.people.some(
                  (other) => other.id !== p.id && other.name === p.name,
                )
                  ? " · " + p.id.slice(-6)
                  : "")
              }
              onPress={() => {
                if (mode === "center") change(p.id);
                else setTarget(p.id);
                setMode(undefined);
              }}
            />
          ))}
          {!list.length && <Copy>Sin coincidencias.</Copy>}
          {list.length > limit && (
            <Button
              secondary
              label="Más familiares"
              onPress={() => setLimit((n) => n + 6)}
            />
          )}
          <Button
            secondary
            label="Cancelar selección"
            onPress={() => open(undefined)}
          />
        </>
      )}
      {target && name(target) && (
        <>
          <Copy kind="heading">
            {name(start)} → {name(target)}
          </Copy>
          <Copy>
            {!route.length
              ? "No hay una ruta registrada entre estas personas."
              : route.every((s) => s.supported)
                ? "Cada paso tiene una cita confirmada."
                : "Faltan pruebas para confirmar el recorrido completo."}
          </Copy>
          {affinity && (
            <Copy>
              La ruta pasa por una pareja. Puede haber afinidad. Este recorrido
              no demuestra ascendencia común.
            </Copy>
          )}
          {route.map((s, i) => (
            <View key={s.to} style={{ gap: 6 }}>
              <Copy kind="label">
                {i + 1} · {s.kind} · {name(s.from)} → {name(s.to)}
              </Copy>
              <Copy>
                {name(s.link.fromId)} · {s.link.type} de {name(s.link.toId)}
              </Copy>
              {!s.sources.length && (
                <Copy kind="small">
                  {s.link.claimId
                    ? "Sin cita localizable."
                    : "Vínculo manual sin cita."}
                </Copy>
              )}
              {s.sources.map((c) => (
                <View key={c.id + c.claim} style={{ gap: 5 }}>
                  <Copy>«{c.quote}»</Copy>
                  <Copy kind="small">
                    {[
                      c.title,
                      ...c.locations,
                      c.verified ? "Cita confirmada" : "Requiere revisión",
                    ].join(" · ")}
                  </Copy>
                  <Button
                    secondary
                    label="Abrir fuente del paso"
                    onPress={() =>
                      router.push(
                        c.segment
                          ? {
                              pathname: "/memory/[id]",
                              params: { id: c.id, segment: c.segment },
                            }
                          : {
                              pathname: "/document/[id]",
                              params: { id: c.id, citation: c.claim },
                            },
                      )
                    }
                  />
                </View>
              ))}
            </View>
          ))}
        </>
      )}
    </Card>
  );
}

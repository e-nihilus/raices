import { radius } from "./theme";
import { useDevice } from "../state/DevicePreferences";
import { useState, useMemo } from "react";
import {
  View,
  Pressable,
  Modal,
  ScrollView,
  useWindowDimensions,
} from "react-native";
import {
  Field as TextInput,
  Button,
  Card,
  Copy,
  colors,
  Icon,
  styles,
} from "./ui";
import { preference } from "../lib/preferences";
import { useLibrary } from "../state/LibraryProvider";
import { FamilyDetails } from "./FamilyDetails";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { normalizeName, type Library, type FamilyGraph } from "@raices/shared";
import { familyRoute } from "../lib/family-route";

const titles = {
  center: "Buscar familiar",
  tools: "Herramientas del árbol",
  route: "Recorrido entre personas",
  details: "Vínculos y filiaciones",
  reviews: "Parentescos por revisar",
};
type Mode = keyof typeof titles;
export type ExplorerProps = {
  data: Library;
  start: string;
  focus: string;
  change: (id: string) => void;
};

function Tool({
  icon,
  label,
  onPress,
  count,
  showLabel,
}: {
  icon: "search" | "sliders" | "alert-circle" | "x" | "arrow-left";
  label: string;
  onPress: () => void;
  count?: number;
  showLabel?: boolean;
}) {
  const { palette } = useDevice();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          justifyContent: "center",
          minWidth: 48,
          minHeight: 48,
          gap: 5,
          paddingHorizontal: showLabel ? 12 : 8,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: count ? "#efd6b8" : palette.line,
          backgroundColor: count ? palette.warm : palette.card,
          opacity: pressed ? 0.65 : 1,
        },
      ]}
    >
      <Icon
        name={icon}
        size={18}
        color={count ? colors.terra : colors.primary}
      />
      {count !== undefined && (
        <Copy kind="label" style={{ color: colors.terra }}>
          {count}
        </Copy>
      )}
      {showLabel && <Copy kind="small">{label}</Copy>}
    </Pressable>
  );
}

export function FamilyExplorer({
  data,
  start,
  focus,
  change,
  graph,
  demo,
}: ExplorerProps & { graph: FamilyGraph; demo: boolean }) {
  const { palette } = useDevice();
  const [mode, setMode] = useState<Mode>();
  const { user } = useLibrary();
  const { reduced } = useDevice();
  const wide = useWindowDimensions().width >= 640;
  const inferred = graph.childrenWithInferredParents ?? [];
  const conflicts = new Set(graph.inconsistentPeople);
  const reviewIds = demo ? [] : [...new Set([...conflicts, ...inferred])];
  const close = () => setMode(undefined);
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
  const center = (id: string) => {
    close();
    change(id);
  };
  return (
    <>
      {reviewIds.length > 0 && (
        <Tool
          icon="alert-circle"
          label={`Parentescos por revisar, ${reviewIds.length} fichas`}
          count={reviewIds.length}
          onPress={() => open("reviews")}
        />
      )}
      <Tool
        icon="search"
        label="Buscar y centrar a un familiar"
        onPress={() => open("center")}
      />
      {((user && !demo) ||
        data.people.length > 1 ||
        focus ||
        !!data.relationships?.length) && (
        <Tool
          icon="sliders"
          label="Herramientas"
          showLabel={wide}
          onPress={() => open("tools")}
        />
      )}
      {mode && (
        <Modal
          visible
          transparent
          animationType={reduced ? "none" : "fade"}
          onRequestClose={close}
        >
          <SafeAreaView
            style={{
              flex: 1,
              justifyContent: wide ? "center" : "flex-end",
              alignItems: "center",
              padding: wide ? 16 : 0,
              backgroundColor: "rgba(20,40,31,0.38)",
            }}
          >
            <Pressable
              accessible={false}
              onPress={close}
              style={{ position: "absolute", inset: 0 }}
            />
            <View
              style={{
                width: "100%",
                maxWidth: 510,
                maxHeight: "90%",
                borderRadius: radius.sheet,
                borderBottomLeftRadius: wide ? radius.sheet : 0,
                borderBottomRightRadius: wide ? radius.sheet : 0,
                backgroundColor: palette.bg,
                padding: 16,
                gap: 12,
              }}
            >
              <View style={styles.row}>
                {(mode === "route" || mode === "details") && (
                  <Tool
                    icon="arrow-left"
                    label="Volver a herramientas"
                    onPress={() => open("tools")}
                  />
                )}
                <Copy kind="heading" style={{ flex: 1 }}>
                  {titles[mode]}
                </Copy>
                <Tool icon="x" label="Cerrar panel" onPress={close} />
              </View>
              <ScrollView
                key={mode + target}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ gap: 10, paddingBottom: 4 }}
              >
                {mode === "tools" && (
                  <>
                    <Copy kind="small">Explorar desde {name(start)}</Copy>
                    {data.people.length > 1 && (
                      <Button
                        secondary
                        icon="share-2"
                        label="Ver recorrido entre personas"
                        onPress={() => open("route")}
                      />
                    )}
                    {!demo && !!data.relationships?.length && (
                      <Button
                        secondary
                        icon="list"
                        label="Ver vínculos y filiaciones"
                        onPress={() => open("details")}
                      />
                    )}
                    {!!user && !demo && (
                      <>
                        <Button
                          secondary
                          icon="inbox"
                          label="Solicitudes familiares"
                          onPress={() => {
                            close();
                            router.push(preference("requests"));
                          }}
                        />
                        <Button
                          secondary
                          icon="user-plus"
                          label="Buscar familiares"
                          onPress={() => {
                            close();
                            router.push(preference("find"));
                          }}
                        />
                        <Button
                          secondary
                          icon="users"
                          label="Árbol compartido"
                          onPress={() => {
                            close();
                            router.push(preference("shared"));
                          }}
                        />
                      </>
                    )}
                    {!!focus && (
                      <Button
                        secondary
                        icon="crosshair"
                        label="Restaurar vista inicial"
                        onPress={() => center("")}
                      />
                    )}
                  </>
                )}
                {mode === "details" && (
                  <FamilyDetails
                    embedded
                    people={data.people}
                    links={data.relationships ?? []}
                  />
                )}
                {mode === "reviews" && (
                  <>
                    {reviewIds.map((id) => (
                      <Card key={id}>
                        <Copy kind="label">{name(id)}</Copy>
                        {conflicts.has(id) && (
                          <Copy>
                            Hay vínculos incompatibles que se han ocultado del
                            mapa. Sus recuerdos y citas se conservan.
                          </Copy>
                        )}
                        {inferred.includes(id) && (
                          <Copy>
                            Por los vínculos entre hermanos, el árbol muestra a{" "}
                            {Array.from(graph.parentsByChild.get(id) ?? [])
                              .map(name)
                              .join(" y ")}{" "}
                            como{" "}
                            {graph.parentsByChild.get(id)?.size === 1
                              ? "posible progenitor"
                              : "posibles progenitores"}
                            . Comprueba la filiación en la ficha.
                          </Copy>
                        )}
                        <Button
                          secondary
                          label="Abrir ficha"
                          onPress={() => {
                            close();
                            router.push({
                              pathname: "/person/[id]",
                              params: { id },
                            });
                          }}
                        />
                      </Card>
                    ))}
                  </>
                )}
                {(mode === "center" || mode === "route") && !target && (
                  <>
                    <Copy kind="small">
                      {mode === "center"
                        ? "Centra el árbol sin cambiar tu ficha de referencia."
                        : `Elige un destino desde ${name(start)}.`}
                    </Copy>
                    {mode === "center" && !!focus && (
                      <Button
                        secondary
                        icon="crosshair"
                        label="Restaurar vista inicial"
                        onPress={() => center("")}
                      />
                    )}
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
                            (other) =>
                              other.id !== p.id && other.name === p.name,
                          )
                            ? " · " + p.id.slice(-6)
                            : "")
                        }
                        onPress={() => {
                          if (mode === "center") center(p.id);
                          else setTarget(p.id);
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
                  </>
                )}
                {mode === "route" && target && name(target) && (
                  <>
                    <Button
                      secondary
                      label="Elegir otro destino"
                      onPress={() => open("route")}
                    />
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
                        La ruta pasa por una pareja. Puede haber afinidad. Este
                        recorrido no demuestra ascendencia común.
                      </Copy>
                    )}
                    {route.map((s, i) => (
                      <View key={s.to} style={{ gap: 6 }}>
                        <Copy kind="label">
                          {i + 1} · {s.kind} · {name(s.from)} → {name(s.to)}
                        </Copy>
                        <Copy>
                          {name(s.link.fromId)} · {s.link.type} de{" "}
                          {name(s.link.toId)}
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
                                c.verified
                                  ? "Cita confirmada"
                                  : "Requiere revisión",
                              ].join(" · ")}
                            </Copy>
                            <Button
                              secondary
                              label="Abrir fuente del paso"
                              onPress={() => {
                                close();
                                router.push(
                                  c.segment
                                    ? {
                                        pathname: "/memory/[id]",
                                        params: {
                                          id: c.id,
                                          segment: c.segment,
                                        },
                                      }
                                    : {
                                        pathname: "/document/[id]",
                                        params: { id: c.id, citation: c.claim },
                                      },
                                );
                              }}
                            />
                          </View>
                        ))}
                      </View>
                    ))}
                  </>
                )}
              </ScrollView>
            </View>
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}

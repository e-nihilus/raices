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
import { FamilyEditPicker } from "./FamilyActions";
import { FamilyDetails } from "./FamilyDetails";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { normalizeName, type Library, type FamilyGraph } from "@raices/shared";
import { familyRoute } from "../lib/family-route";

import { TreeViewOptions } from "./TreeViewOptions";
import type { TreeFilter } from "../lib/tree-views";

const titles = {
  personal: "Editar ficha",
  matches: "Fusionar fichas",
  views: "Vistas del árbol",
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

export function Tool({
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
  showLabel?: boolean | string;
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
          borderColor: count ? palette.warning : palette.line,
          backgroundColor: count ? palette.warm : palette.card,
          opacity: pressed ? 0.65 : 1,
        },
      ]}
    >
      <Icon
        name={icon}
        size={18}
        color={count ? colors.warning : colors.primary}
      />
      {count !== undefined && (
        <Copy kind="label" style={{ color: colors.warning }}>
          {count}
        </Copy>
      )}
      {showLabel && (
        <Copy kind="small">
          {typeof showLabel === "string" ? showLabel : label}
        </Copy>
      )}
    </Pressable>
  );
}

export function FamilyExplorer({
  data,
  start,
  focus,
  change,
  graph,
  filter,
  show,
  demo,
  onMoveCards,
}: ExplorerProps & { onMoveCards?: () => void; graph: FamilyGraph; demo: boolean; filter: TreeFilter; show: (value: TreeFilter | string) => void }) {
  const { palette } = useDevice();
  const [mode, setMode] = useState<Mode>();
  const { user, index } = useLibrary();
  const { reduced } = useDevice();
  const { width } = useWindowDimensions();
  const wide = width >= 640;
  const inferred = graph.childrenWithInferredParents ?? [];
  const conflicts = new Set(graph.inconsistentPeople);
  const reviewIds = demo ? [] : [...new Set([...conflicts, ...inferred])];
  const close = () => setMode(undefined);
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState("");
  const [limit, setLimit] = useState(6);
  const route = useMemo(
    () => (target ? familyRoute(data, start, target, demo ? undefined : index) : []),
    [start, target, data, index, demo],
  );
  const name = index.personName;
  const term = normalizeName(query);
  const list = mode === "route" && !target
    ? data.people.filter(p => p.id !== start &&
        (!term || normalizeName([p.name, ...p.aliases].join(" ")).includes(term) || normalizeName(index.personOption(p.id)).includes(term)))
    : [];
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
      {(!demo || data.people.length > 1 || !!focus || !!data.relationships?.length) && (
        <Tool
          icon="sliders"
          label="Herramientas"
          showLabel={wide || (!demo && width >= (reviewIds.length ? 500 : 375))}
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
                {(mode !== "tools" && mode !== "reviews") && (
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
                {mode === "views" && (
                  <TreeViewOptions people={data.people} graph={graph} start={start} filter={filter}
                    apply={value => {close();show(value);}} />
                )}
                {!demo && (mode === "personal" || mode === "matches") && (
                  <FamilyEditPicker section={mode} close={close} />
                )}
                {mode === "tools" && (
                  <>
                    {(!demo || onMoveCards) && <Copy kind="label">Editar el árbol</Copy>}
                    {onMoveCards && (
                      <Button
                        secondary
                        icon="move"
                        label="Mover fichas"
                        onPress={() => {
                          close();
                          onMoveCards();
                        }}
                      />
                    )}
                    {!demo && (
                      <>
                        <Button secondary icon="edit-3" label="Editar ficha" onPress={() => open("personal")} />
                        <Button secondary icon="git-merge" label="Fusionar fichas" onPress={() => open("matches")} />
                        {!!user && (
                          <Button secondary icon="git-branch" label="Revisar vínculos familiares" onPress={() => {
                            close();
                            router.push(preference("tree"));
                          }} />
                        )}
                      </>
                    )}
                    <Copy kind="label">Explorar desde {name(start)}</Copy>
                    <Button secondary icon="layers" label="Vistas del árbol" onPress={() => open("views")} />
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
                    {!!focus && (
                      <Button
                        secondary
                        icon="crosshair"
                        label="Restaurar vista inicial"
                        onPress={() => center("")}
                      />
                    )}
                    {!!user && !demo && (
                      <>
                        <Copy kind="label">Familia y conexiones</Copy>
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
                  </>
                )}
                {mode === "details" && (
                  <FamilyDetails
                    embedded
                    personName={name}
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
                {mode === "route" && !target && (
                  <>
                    <Copy kind="small">Elige un destino desde {name(start)}.</Copy>
                    <TextInput
                      accessibilityLabel="Buscar familiar"
                      placeholder="Nombre o alias"
                      style={{
                        minHeight: 46,
                        borderColor: palette.primary,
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
                        label={index.personOption(p.id)}
                        onPress={() => setTarget(p.id)}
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
                {mode === "route" && !!target && !!name(target) && (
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
                    {!!route.length && (
                      <Button icon="share-2" label="Mostrar solo este recorrido" onPress={() => {close();show(target);}} />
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

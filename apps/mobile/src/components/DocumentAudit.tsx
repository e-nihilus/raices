import { useDevice } from "../state/DevicePreferences";
import { Excerpts } from "./ClaimSource";
import { useState } from "react";
import { View } from "react-native";
import {
  Field as TextInput,
  Button,
  Card,
  Copy,
  Badge,
  styles,
} from "./ui";
import { router } from "expo-router";
import {
  auditLabels,
  normalizeName,
  type AuditEntry,
  type AuditStatus,
  type FamilyDocument,
  type documentAudit,
} from "@raices/shared";
import { IdentityReview } from "./IdentityReview";
import { useLibrary } from "../state/LibraryProvider";
type Filter = AuditStatus | "all";
const labels = { all: "Todas", ...auditLabels };
function include(r: AuditEntry, f: Filter) {
  if (f === "all") return true;
  if (f === "match" || f === "duplicate" || f === "unverified") return r[f];
  return r.status === f;
}
export function DocumentAudit({
  doc,
  audit,
  distinct,
  toggle,
  link,
}: {
  doc: FamilyDocument;
  audit: ReturnType<typeof documentAudit>;
  distinct: string[];
  toggle: (id: string) => void;
  link: (id: string, target: string) => void;
}) {
  const { data } = useLibrary();
  const { palette } = useDevice();
  const [kind, select] = useState<"persons" | "relations">("persons");
  const [filter, set] = useState<Filter>("all"),
    [query, search] = useState(""),
    [page, move] = useState(0),
    [code, open] = useState("");
  const rows = audit[kind];
  const reset = () => {
    move(0);
    open("");
  };
  const results = rows.filter(
    (r) =>
      include(r, filter) &&
      normalizeName([r.code, r.label, ...r.endpoints].join(" ")).includes(
        normalizeName(query),
      ),
  );
  const pageSize = 6;
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(results.length / pageSize) - 1),
  );
  const selected = results.find((r) => r.code === code);
  const person = doc.people?.find((p) => p.id === selected?.targetId);
  const visible = person && data.people.some((p) => p.id === person.id);
  return (
    <Card>
      <Copy kind="heading">Revisión de detecciones</Copy>
      <Copy kind="small">
        Cada detección conserva su referencia. Una coincidencia de nombre
        requiere revisión. Los filtros pueden solaparse.
      </Copy>
      {kind === "relations" &&
        [...new Set(rows.map((r) => r.evidenceKind))].map(
          (k) =>
            k && (
              <Copy key={k} kind="small">
                {k} · {rows.filter((r) => r.evidenceKind === k).length}
              </Copy>
            ),
        )}
      <View style={[styles.row, { flexWrap: "wrap" }]}>
        {(["persons", "relations"] as const).map((k) => (
          <Button
            key={k}
            secondary={kind !== k}
            label={
              (k === "persons" ? "Personas" : "Relaciones") +
              " · " +
              audit[k].length
            }
            onPress={() => {
              select(k);
              set("all");
              search("");
              reset();
            }}
          />
        ))}
      </View>
      <View style={[styles.row, { flexWrap: "wrap" }]}>
        {(Object.keys(labels) as Filter[]).map((f) => (
          <Button
            key={f}
            style={{ minHeight: 48, paddingVertical: 8, paddingHorizontal: 10 }}
            secondary={filter !== f}
            label={labels[f] + " · " + rows.filter((r) => include(r, f)).length}
            onPress={() => {
              set(f);
              reset();
            }}
          />
        ))}
      </View>
      <TextInput
        value={query}
        style={styles.input}
        placeholder="Nombre o referencia"
        accessibilityLabel="Buscar detecciones"
        onChangeText={(v) => {
          search(v);
          reset();
        }}
      />
      <Copy accessibilityLiveRegion="polite" kind="label">
        {results.length
          ? `${current * pageSize + 1}–${Math.min(results.length, (current + 1) * pageSize)} de ${results.length}`
          : "Sin resultados"}
      </Copy>
      {results.slice(current * pageSize, (current + 1) * pageSize).map((r) => (
        <View
          key={r.code}
          style={{
            gap: 10,
            paddingTop: 14,
            borderTopWidth: 1,
            borderColor: palette.line,
          }}
        >
          <Button
            secondary={r !== selected}
            label={r.code + " · " + r.label}
            onPress={() => open(r === selected ? "" : r.code)}
          />
          <Badge
            tone={
              r.status === "conflict"
                ? "conflict"
                : r.status === "incorporated"
                  ? "success"
                  : r.unverified
                    ? "warning"
                    : "pending"
            }
          >
            {[
              auditLabels[r.status],
              r.match && "Coincidencia",
              r.duplicate && "Posible duplicado",
              r.unverified && "Sin respaldo literal",
            ]
              .filter(Boolean)
              .join(" · ")}
          </Badge>
          {r.evidenceKind && <Copy kind="label">{r.evidenceKind}</Copy>}
          <Copy>{r.reason}</Copy>
          {selected === r && (
            <>
              {!!r.endpoints.length && <Copy>{r.endpoints.join(" → ")}</Copy>}
              {r.claimIds.map((id) => {
                const i = audit.claims.findIndex((c) => c.id === id);
                const c = audit.claims[i];
                return (
                  <View key={id} style={{ gap: 4 }}>
                    <Copy kind="label">
                      C{String(i + 1).padStart(2, "0")} · {c.statement}
                    </Copy>
                    <Excerpts claim={c} source={doc} />
                    {!!c.reviewReason && (
                      <Copy kind="small">{c.reviewReason}</Copy>
                    )}
                  </View>
                );
              })}
              {person &&
                (visible ? (
                  <Button
                    label={"Ver ficha de " + person.name}
                    onPress={() =>
                      router.push({
                        pathname: "/person/[id]",
                        params: { id: person.id },
                      })
                    }
                  />
                ) : (
                  <>
                    <Copy kind="small">
                      Para crear una ficha distinta, confirma después el dato
                      que la conecta al árbol.
                    </Copy>
                    <IdentityReview
                      key={person.id}
                      document
                      person={person}
                      links={doc.relationships}
                      link={(target) => link(person.id, target)}
                      isNew={distinct.includes(person.id)}
                      create={() => toggle(person.id)}
                    />
                  </>
                ))}
            </>
          )}
        </View>
      ))}
      {results.length > pageSize && (
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          <Button
            secondary
            label="Anterior"
            disabled={!current}
            onPress={() => {
              open("");
              move(current - 1);
            }}
          />
          <Button
            secondary
            label="Siguiente"
            disabled={(current + 1) * pageSize >= results.length}
            onPress={() => {
              open("");
              move(current + 1);
            }}
          />
        </View>
      )}
    </Card>
  );
}

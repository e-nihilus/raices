import { useState } from "react";
import { Pressable, View } from "react-native";
import { coupleTypes, personCouples, type CoupleType } from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { request } from "../lib/api";
import { Card, Copy, Icon, colors, styles } from "./ui";
import { CoupleIcon } from "./FamilyArt";

export const coupleLabels: Record<CoupleType, string> = {
  pareja: "Pareja",
  cónyuge: "Matrimonio",
  separación: "Separación",
  divorcio: "Divorcio",
  expareja: "Expareja",
};
function iconFor(type: CoupleType) {
  return type === "pareja" ? "heart" : type === "cónyuge" ? "rings" : "broken";
}
export function CoupleEditor({ personId }: { personId: string }) {
  const lib = useLibrary();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const names = new Map(lib.data.people.map((p) => [p.id, p.name]));
  const pairs = [
    ...personCouples(personId, lib.data.relationships ?? []),
  ].filter(([id]) => names.has(id));
  if (!pairs.length) return null;
  async function save(toId: string, type: CoupleType) {
    setBusy(true);
    setError("");
    try {
      await request("/family/relationships/status", {
        method: "PUT",
        body: JSON.stringify({ fromId: personId, toId, type }),
      });
      await lib.refresh();
      setOpen(null);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo actualizar la relación.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Copy kind="heading">Relaciones de {names.get(personId)}</Copy>
      {pairs.map(([id, { status, children }]) => {
        const expanded = open === id;
        const label = status ? coupleLabels[status] : "Sin indicar";
        const shared = [...children]
          .map((child) => names.get(child))
          .filter(Boolean);
        return (
          <View key={id} style={{ gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded, disabled: busy }}
              accessibilityLabel={`Editar relación con ${names.get(id)}, ${label}`}
              disabled={busy}
              onPress={() => {
                setOpen(expanded ? null : id);
                setError("");
              }}
              style={[styles.row, { minHeight: 54, paddingVertical: 6 }]}
            >
              {status ? (
                <CoupleIcon icon={iconFor(status)} size={34} />
              ) : (
                <Icon name="users" color={colors.sage} size={28} />
              )}
              <View style={{ flex: 1 }}>
                <Copy style={{ fontWeight: "600" }}>{names.get(id)}</Copy>
                <Copy kind="small">
                  {expanded && busy ? "Guardando…" : label}
                </Copy>
                {!!shared.length && (
                  <Copy kind="small">En común · {shared.join(", ")}</Copy>
                )}
              </View>
              <Copy
                kind="small"
                style={{ color: colors.primary, fontWeight: "600" }}
              >
                {expanded ? "Cerrar" : "Editar"}
              </Copy>
              <Icon
                name={expanded ? "chevron-up" : "chevron-down"}
                color={colors.primary}
                size={16}
              />
            </Pressable>
            {expanded && (
              <>
                <Copy kind="small">
                  Elige el estado de esta relación. Se guardará en ambas fichas.
                </Copy>
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                >
                  {coupleTypes.map((type) => {
                    const selected = type === status;
                    return (
                      <Pressable
                        key={type}
                        accessibilityRole="button"
                        accessibilityLabel={coupleLabels[type]}
                        accessibilityState={{ selected, disabled: busy }}
                        disabled={busy}
                        onPress={() =>
                          selected ? setOpen(null) : void save(id, type)
                        }
                        style={({ pressed }) => [
                          styles.row,
                          {
                            flexBasis: 128,
                            flexGrow: 1,
                            minHeight: 48,
                            gap: 6,
                            paddingHorizontal: 9,
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor: selected ? colors.sage : colors.line,
                            backgroundColor: selected
                              ? colors.mint
                              : pressed
                                ? colors.soft
                                : colors.white,
                          },
                        ]}
                      >
                        <CoupleIcon icon={iconFor(type)} size={24} />
                        <Copy
                          kind="small"
                          style={{ color: colors.primary, fontWeight: "600" }}
                        >
                          {coupleLabels[type]}
                        </Copy>
                      </Pressable>
                    );
                  })}
                </View>
                {!!error && (
                  <Copy
                    accessibilityRole="alert"
                    style={{ color: colors.terra }}
                  >
                    {error}
                  </Copy>
                )}
              </>
            )}
          </View>
        );
      })}
    </Card>
  );
}

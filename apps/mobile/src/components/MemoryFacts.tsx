import { audioReview } from "../lib/audio-review";
import type { Conversation } from "@raices/shared";
import { certaintyLabels, formatTime } from "@raices/shared";
import { useState, useMemo } from "react";
import { Pressable, View } from "react-native";
import { confirmClaim } from "../lib/confirm-claim";
import { voiceMap } from "../lib/speaker-review";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";
import { Interpretation, Testimony } from "./ClaimSource";
import { EvidencePanel, PreviewCorrection } from "./Corrections";
import { SourceContrast } from "./SourceContrast";
import {
  Badge,
  Button,
  Card,
  Copy,
  Icon,
  Field as TextInput,
  colors,
  styles,
} from "./ui";

function ClaimAction({
  label,
  icon,
  onPress,
  disabled = false,
}: {
  label: string;
  icon: "edit-3" | "check";
  onPress: () => void;
  disabled?: boolean;
}) {
  const { palette } = useDevice();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 22,
        backgroundColor: palette.soft,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        opacity: disabled ? 0.55 : pressed ? 0.7 : 1,
      })}
    >
      <Icon name={icon} size={16} color={colors.primary} />
      <Copy kind="small" style={{ color: colors.primary, fontSize: 13 }}>
        {label}
      </Copy>
    </Pressable>
  );
}
export function useClaimDraft() {
  const [editingClaim, setEditingClaim] = useState<{
      id: string;
      quote: string;
      statement: string;
    } | null>(null),
    [claimText, setClaimText] = useState(""),
    [quoteText, setQuoteText] = useState("");
  return {
    editingClaim,
    setEditingClaim,
    claimText,
    setClaimText,
    quoteText,
    setQuoteText,
  };
}

export function MemoryFacts({
  c,
  draft,
  assignments,
  showSource,
  jump,
}: {
  c: Conversation;
  draft: ReturnType<typeof useClaimDraft>;
  assignments: ReturnType<typeof voiceMap>;
  showSource: (id: string) => void;
  jump: (time: number) => void;
}) {
  const lib = useLibrary();
  const { reasons } = useMemo(() => audioReview(c), [c]);
  const [all, showAll] = useState(false);
  const optional = c.claims.filter(
    (cl) => cl.certainty === "pending" && !reasons.has(cl.id),
  );
  const visible = (id: string) => all || reasons.has(id);
  const { palette } = useDevice();
  const {
    editingClaim,
    setEditingClaim,
    claimText,
    setClaimText,
    quoteText,
    setQuoteText,
  } = draft;
  const rows = c.claims.filter(
    (cl) =>
      cl.certainty !== "pending" ||
      visible(cl.id) ||
      editingClaim?.id === cl.id,
  );
  return (
    <>
      <Copy kind="heading">Datos y fuentes</Copy>
      {!!optional.length && (
        <>
          <Copy kind="small">
            Los testimonios con cita se guardan automáticamente. Puedes
            editarlos o confirmarlos cuando quieras.
          </Copy>
          <Button
            secondary
            label={
              all
                ? "Ocultar testimonios sin dudas"
                : "Ver testimonios guardados · " + optional.length
            }
            onPress={() => showAll(!all)}
          />
        </>
      )}
      {!c.events.length && !c.claims.length && (
        <Copy>
          Todavía no hay acontecimientos ni datos extraídos de este recuerdo.
        </Copy>
      )}
      <SourceContrast conversation={c} />
      {c.events.length > 0 && <Copy kind="heading">Acontecimientos</Copy>}
      {c.events.map((e) => {
        const claim = lib.index.firstClaim(c, e.claimIds);
        const segment = claim
          ? lib.index.segments(c).get(claim.segmentId)
          : undefined;
        return (
          <Card key={e.id}>
            <View style={[styles.row, { justifyContent: "space-between" }]}>
              <Badge>
                {e.year
                  ? `${e.year}${e.certainty === "approximate" || e.certainty === "inferred" ? " aprox." : ""}`
                  : "Fecha por conocer"}
              </Badge>
              <Icon name="map-pin" size={18} />
            </View>
            <Copy kind="heading">{e.description}</Copy>
            {Boolean(e.place) && <Copy kind="small">{e.place}</Copy>}
            <Badge
              warm={
                e.certainty !== "confirmed" &&
                (e.certainty !== "pending" || !claim || reasons.has(claim.id))
              }
            >
              {e.certainty === "pending" && claim && !reasons.has(claim.id)
                ? "Testimonio guardado"
                : certaintyLabels[e.certainty]}
            </Badge>
            {claim && (
              <>
                <View
                  style={[styles.divider, { backgroundColor: palette.line }]}
                />
                <Testimony
                  memory={c}
                  claim={claim}
                  assignments={assignments}
                  open={showSource}
                  openLabel={
                    segment
                      ? "Ver fuente · " + formatTime(segment.start)
                      : undefined
                  }
                  listen={jump}
                />
                {!c.demo && visible(claim.id) && (
                  <Button
                    secondary
                    label={
                      claim.certainty === "confirmed"
                        ? "Afirmación confirmada"
                        : "Confirmar esta afirmación"
                    }
                    icon="check"
                    disabled={claim.certainty === "confirmed"}
                    onPress={() =>
                      void lib.run(async () => {
                        await confirmClaim(claim);
                        await lib.refresh();
                      })
                    }
                  />
                )}
              </>
            )}
          </Card>
        );
      })}
      {rows.length > 0 && (
        <>
          <Copy kind="heading">Lo que nos contaron</Copy>
          {rows.map((cl) => (
            <Card key={cl.id}>
              {editingClaim?.id === cl.id ? (
                <>
                  <Copy kind="label">Dato interpretado</Copy>
                  <TextInput
                    accessibilityLabel="Dato interpretado"
                    style={styles.input}
                    value={claimText}
                    onChangeText={setClaimText}
                    multiline
                    maxLength={2000}
                  />
                  <Copy kind="small">
                    El dato que se ha extraído del recuerdo.
                  </Copy>
                  <Copy kind="label">Cita de la transcripción</Copy>
                  <TextInput
                    accessibilityLabel="Cita de la transcripción"
                    style={styles.input}
                    value={quoteText}
                    onChangeText={setQuoteText}
                    multiline
                    maxLength={2000}
                  />
                  <Copy kind="small">
                    Edita la cita directamente si la transcripción contiene un
                    error. Se actualizará ese fragmento de la transcripción. El
                    audio no cambia.
                  </Copy>
                  <PreviewCorrection
                    input={{
                      action: "claim",
                      id: cl.id,
                      quote: quoteText,
                      statement: claimText,
                      previousQuote: editingClaim.quote,
                      previousStatement: editingClaim.statement,
                    }}
                    disabled={!quoteText.trim() || !claimText.trim()}
                    close={() => setEditingClaim(null)}
                  />
                </>
              ) : (
                <>
                  <Interpretation
                    claim={cl}
                    showStatus={
                      cl.certainty !== "pending" || reasons.has(cl.id)
                    }
                  />
                  {!cl.blockReason && reasons.has(cl.id) && (
                    <Copy kind="small">{reasons.get(cl.id)}</Copy>
                  )}
                  <Testimony
                    memory={c}
                    claim={cl}
                    assignments={assignments}
                    open={showSource}
                    listen={jump}
                  />
                  {cl.blockReason && (
                    <Copy kind="small">
                      Vínculo bloqueado en la extracción · {cl.blockReason}
                    </Copy>
                  )}
                  {!c.demo && <EvidencePanel info={cl.evidence} id={cl.id} />}
                  {!c.demo && (
                    <View
                      style={{
                        flexDirection: "row",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <ClaimAction
                        label="Editar textos"
                        icon="edit-3"
                        onPress={() => {
                          setClaimText(cl.statement);
                          setQuoteText(cl.quote);
                          setEditingClaim(cl);
                        }}
                      />
                      <ClaimAction
                        label={
                          cl.certainty === "confirmed"
                            ? "Dato confirmado"
                            : reasons.has(cl.id)
                              ? "Confirmar dato"
                              : "Confirmar voluntariamente"
                        }
                        icon="check"
                        disabled={cl.certainty === "confirmed"}
                        onPress={() =>
                          void lib.run(async () => {
                            await confirmClaim(cl);
                            await lib.refresh();
                          })
                        }
                      />
                    </View>
                  )}
                </>
              )}
            </Card>
          ))}
        </>
      )}
    </>
  );
}

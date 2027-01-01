import { useDevice } from "../state/DevicePreferences";
import { useState } from "react";
import { Linking, View } from "react-native";
import { Field as TextInput , Badge, Button, Copy, styles } from "./ui";
import { router } from "expo-router";
import type {
  SourceSearch,
  InternalEvidence,
  ResearchDecision,
} from "@raices/shared";
import { request } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";

const labels = {
  pending: "Propuesta pendiente",
  accepted: "Referencia aceptada",
  rejected: "Referencia descartada",
};
export function ResearchResult({
  search,
  index,
  personId,
  refresh,
}: {
  search: SourceSearch;
  index: number;
  personId: string;
  refresh: () => Promise<void>;
}) {
  const lib = useLibrary();
  const { palette } = useDevice();
  const citation = search.citations[index],
    review = citation.review;
  const [facts, setFacts] = useState<InternalEvidence[]>();
  const [note, setNote] = useState("");
  const [chosen, setChosen] = useState("");
  const fact = review?.fact;
  const save = (decision: ResearchDecision) =>
    lib.run(async () => {
      await request(`/people/${personId}/sources/${search.id}/review`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          note,
          index,
          revision: review?.revision ?? 0,
          stamp: decision === "accepted" ? chosen : undefined,
        }),
      });
      await refresh();
      setFacts(undefined);
      setNote("");
      setChosen("");
    });
  return (
    <View
      style={{
        gap: 8,
        borderTopWidth: 1,
        borderTopColor: palette.line,
        paddingTop: 12,
      }}
    >
      <Badge warm={!fact}>
        {review?.stale
          ? "Cita modificada · Revisar de nuevo"
          : labels[review?.decision ?? "pending"]}
      </Badge>
      <Copy kind="label">{citation.title}</Copy>
      <Copy kind="small">{citation.url}</Copy>
      <Copy>“{search.text.slice(citation.start, citation.end)}”</Copy>
      <Button
        secondary
        label="Abrir fuente externa"
        disabled={!/^https?:\/\//i.test(citation.url)}
        onPress={() =>
          lib.run(async () => {
            await Linking.openURL(citation.url);
          })
        }
      />
      {review && (
        <Copy kind="small">
          {new Date(review.reviewedAt).toLocaleDateString("es-ES")} ·{" "}
          {review.note}
        </Copy>
      )}
      {fact && (
        <>
          <Copy>{fact.statement}</Copy>
          <Copy kind="small">“{fact.quote}”</Copy>
          <Button
            secondary
            label={"Abrir cita · " + fact.title}
            onPress={() =>
              fact.kind === "audio"
                ? router.push({
                    pathname: "/memory/[id]",
                    params: { id: fact.sourceId, segment: fact.segmentId },
                  })
                : router.push({
                    pathname: "/document/[id]",
                    params: { id: fact.sourceId, citation: fact.id },
                  })
            }
          />
        </>
      )}
      {!facts ? (
        <Button
          secondary
          label="Revisar referencia"
          disabled={lib.busy}
          onPress={() =>
            lib.run(async () =>
              setFacts(
                await request<InternalEvidence[]>(
                  "/people/" + personId + "/source-evidence",
                ),
              ),
            )
          }
        />
      ) : (
        <>
          <Copy>
            Comprueba el enlace y elige una cita familiar confirmada sobre el
            mismo dato. Aceptar guarda la referencia en esta ficha. El árbol no
            cambia.
          </Copy>
          {!facts.length && (
            <Copy kind="small">
              Todavía no hay citas confirmadas disponibles para contrastar esta
              referencia.
            </Copy>
          )}
          {facts.map((f) => (
            <View key={f.stamp} style={{ gap: 4 }}>
              <Copy>{f.statement}</Copy>
              <Copy kind="small">“{f.quote}”</Copy>
              <Button
                secondary={chosen !== f.stamp}
                label={
                  (chosen === f.stamp ? "Elegida · " : "Elegir · ") + f.title
                }
                onPress={() => setChosen(f.stamp)}
              />
            </View>
          ))}
          <TextInput
            style={styles.input}
            accessibilityLabel="Motivo de la decisión"
            placeholder="Motivo de la decisión"
            maxLength={500}
            multiline
            value={note}
            onChangeText={setNote}
          />
          <Button
            label="Aceptar como referencia"
            onPress={() => save("accepted")}
            disabled={lib.busy || !chosen || !note.trim()}
          />
          <Button
            secondary
            label="Descartar referencia"
            onPress={() => save("rejected")}
            disabled={lib.busy || !note.trim()}
          />
          {review && review.decision !== "pending" && (
            <Button
              secondary
              label="Devolver a pendientes"
              onPress={() => save("pending")}
              disabled={lib.busy || !note.trim()}
            />
          )}
          <Button
            secondary
            label="Cancelar"
            onPress={() => {
              setFacts(undefined);
              setNote("");
              setChosen("");
            }}
          />
        </>
      )}
    </View>
  );
}

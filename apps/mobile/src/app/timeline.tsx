import { useDevice } from "../state/DevicePreferences";
import { useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { certaintyLabels, formatTime } from "@raices/shared";
import {
  Badge,
  Button,
  Card,
  Copy,
  Screen,
  colors,
  styles,
} from "../components/ui";
import { useLibrary } from "../state/LibraryProvider";
import { displayDate, timeline } from "../lib/timeline";

export default function Timeline() {
  const { palette } = useDevice();
  const { personId } = useLocalSearchParams<{ personId?: string }>();
  const { data, index, demo, user } = useLibrary();
  const person = personId ? index.people.get(personId) : undefined;
  const [limit, setLimit] = useState(12);
  const entries = useMemo(() => timeline(data, personId, index), [data, personId, index]);
  return (
    <Screen back title="Cronología">
      <Copy kind="title">
        {personId
          ? (person?.name ?? "Ficha no disponible")
          : "Historia familiar"}
      </Copy>
      <Copy kind="small">
        Acontecimientos con citas de recuerdos y documentos. Las fechas
        incompletas aparecen al final de cada año.
      </Copy>
      {!demo && user && (!personId || person) && (
        <Button
          secondary
          icon="map"
          label="Mapa familiar"
          onPress={() => router.push({ pathname: "/family-map", params: { personId } })}
        />
      )}
      {personId && (
        <Button
          secondary
          label="Ver cronología familiar"
          onPress={() => router.replace("/timeline")}
        />
      )}
      {!entries.length && (
        <Card>
          <Copy kind="heading">Aún no hay acontecimientos con fuentes</Copy>
          <Copy>
            Cuando se identifique un hecho con una cita localizable, aparecerá
            aquí.
          </Copy>
        </Card>
      )}
      {entries.slice(0, limit).map((e, i) => (
        <View key={e.source + "/" + e.id} style={{ gap: 12,borderLeftWidth:2,borderLeftColor:palette.primary,paddingLeft:14 }}>
          {(i === 0 || entries[i - 1].year !== e.year) && (
            <Copy kind="heading" style={{ color: colors.primary }}>
              {e.year ?? "Sin fecha conocida"}
            </Copy>
          )}
          <Card>
            <View style={[styles.row, { flexWrap: "wrap" }]}>
              <Badge>{displayDate(e)}</Badge>
              <Badge warm={e.certainty !== "confirmed"}>
                {certaintyLabels[e.certainty]}
              </Badge>
            </View>
            <Copy kind="heading">{e.description}</Copy>
            {!!e.people.length && <Copy>{e.people.join(" · ")}</Copy>}
            {!!e.place && <Copy kind="small">{e.place}</Copy>}
            {(e.conflict || !!e.alternatives.length) && (
              <Copy style={{ color: colors.warning }}>
                {e.alternatives.length
                  ? "Otra versión de la fecha · " + e.alternatives.join(" · ")
                  : "Hay testimonios que requieren revisión."}
              </Copy>
            )}
            {e.citations.map((c) => (
              <View key={c.id} style={{ gap: 8 }}>
                <View style={[styles.divider, {backgroundColor:palette.line}]} />
                <Copy kind="small">
                  {e.title}
                  {c.start != null
                    ? " · " + formatTime(c.start)
                    : " · Documento"}
                </Copy>
                <Copy>«{c.quote}»</Copy>
                {c.revised && (
                  <Copy kind="small">
                    Cita original con cambios posteriores. Revisa la fuente.
                  </Copy>
                )}
                <Button
                  secondary
                  label={
                    e.document
                      ? "Abrir cita del documento"
                      : "Abrir fragmento del recuerdo"
                  }
                  onPress={() =>
                    router.push(
                      e.document
                        ? {
                            pathname: "/document/[id]",
                            params: { id: e.source, citation: c.id },
                          }
                        : {
                            pathname: "/memory/[id]",
                            params: { id: e.source, segment: c.segment },
                          },
                    )
                  }
                />
              </View>
            ))}
          </Card>
        </View>
      ))}
      {entries.length > limit && (
        <Button
          secondary
          label="Ver más acontecimientos"
          onPress={() => setLimit((n) => n + 12)}
        />
      )}
    </Screen>
  );
}

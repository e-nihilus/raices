import { ImportPreview } from "../../components/ImportPreview";
import { Manuscript } from "../../components/Manuscript";
import { MediaAccess } from "../../components/MediaAccess";
import { DocumentPassages } from "../../components/DocumentPassages";
import { DocumentAudit } from "../../components/DocumentAudit";
import { History, EvidencePanel } from "../../components/Corrections";
import { useState } from "react";
import { Linking, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Badge, Button, Card, Copy, Screen, colors } from "../../components/ui";
import { documentAudit, relationshipIdentityKey } from "@raices/shared";
import { documentUrl, request } from "../../lib/api";
import { useLibrary } from "../../state/LibraryProvider";

export default function DocumentDetail() {
  const { id, citation, subject } = useLocalSearchParams<{
    id: string;
    citation?: string;
    subject?: string;
  }>();
  const lib = useLibrary();
  const [deleting, setDeleting] = useState(false);
  const [distinct, setDistinct] = useState<string[]>([]);
  const doc = lib.data.documents?.find((x) => x.id === id);
  if (!doc)
    return (
      <Screen back>
        <Copy>No se encuentra el documento.</Copy>
      </Screen>
    );
  const source = doc.claims.find((claim) => claim.id === citation);
  const tree = new Map(lib.data.people.map((p) => [p.id, p]));
  const known = new Set(
    (lib.data.relationships || []).map(relationshipIdentityKey),
  );
  const people = new Map(doc.people?.map((p) => [p.id, p]));
  const name = (personId: string) =>
    people.get(personId)?.name || tree.get(personId)?.name || "Persona";
  const link = (personId: string, targetId: string) =>
    void lib.run(async () => {
      await request(`/documents/${doc.id}/people/${personId}/confirm`, {
        method: "POST",
        body: JSON.stringify({ targetId }),
      });
      await lib.refresh();
    });
  const audit = documentAudit(
    doc,
    lib.data.people,
    lib.data.relationships ?? [],
  );
  const claims = [...doc.claims].sort((a, b) => {
    const order = (c: typeof a) =>
      c.certainty === "confirmed" ? 2 : c.reviewReason ? 1 : 0;
    return order(a) - order(b);
  });
  return (
    <Screen back title="Fuente documental">
      <View style={{ gap: 8 }}>
        <Badge warm>{doc.kind === "other" ? "Documento" : doc.kind}</Badge>
        <Copy kind="title">{doc.title}</Copy>
        <Copy kind="small">
          {doc.fileName} · {new Date(doc.createdAt).toLocaleDateString("es-ES")}
        </Copy>
        <View style={{ gap: 8 }}>
          <Copy kind="label">Estado del análisis</Copy>
          <Badge
            tone={
              doc.status === "failed"
                ? "error"
                : doc.status === "ready"
                  ? "success"
                  : "pending"
            }
          >
            {
              (
                {
                  queued: "En cola",
                  reading: "Leyendo el documento",
                  extracting: "Identificando personas y relaciones",
                  ready: "Análisis terminado",
                  failed: "No se pudo analizar",
                } as const
              )[doc.status]
            }
          </Badge>
          {!!doc.error && (
            <Copy kind="small" style={{ color: colors.terra }}>
              {doc.error}
            </Copy>
          )}
        </View>
      </View>
      {source && (
        <Card>
          <Copy kind="label">Cita del archivo</Copy>
          <Copy>{source.originalQuote ?? source.quote}</Copy>
          {source.passages?.map((p, i) => (
            <Copy key={i}>
              Página {p.page} · {p.zone} · «{p.quote}»
            </Copy>
          ))}
        </Card>
      )}
      <Button
        secondary
        label="Abrir original privado"
        icon="folder"
        onPress={() =>
          void lib.run(async () => {
            await Linking.openURL(await documentUrl(doc.id));
          })
        }
      />
      {doc.status === "failed" && (
        <Button
          secondary
          label="Reintentar análisis"
          onPress={() =>
            void lib.run(async () => {
              await request(`/documents/${doc.id}/retry`, { method: "POST" });
              await lib.refresh();
            })
          }
        />
      )}
      {!!doc.summary && (
        <Card>
          <Copy kind="heading">Resumen</Copy>
          <Copy>{doc.summary}</Copy>
        </Card>
      )}
      {doc.status === "ready" && (
        <ImportPreview
          key={
            doc.id +
            JSON.stringify(doc.claims) +
            JSON.stringify(doc.relationships)
          }
          doc={doc}
          distinct={distinct}
        />
      )}
      <View style={{ gap: 12 }}>
        <MediaAccess
          key={doc.id + "-" + doc.media?.revision}
          item={doc}
          subject={subject}
        />
        {doc.status === "ready" && (
          <Manuscript key={doc.id} text={doc.originalText ?? doc.text} />
        )}
        <History />
      </View>
      {doc.identicalFiles?.map((id) => (
        <Copy key={id}>
          Archivo idéntico a «
          {lib.data.documents?.find((d) => d.id === id)?.title}». Ambas copias
          cuentan como una sola fuente.
        </Copy>
      ))}
      {doc.status === "ready" && (
        <Copy kind="small">
          Para distintas fotos o escaneos del mismo original, usa la misma
          procedencia al valorar las citas.
        </Copy>
      )}
      {doc.status === "ready" && (
        <DocumentAudit
          key={doc.id}
          doc={doc}
          audit={audit}
          distinct={distinct}
          toggle={(id) =>
            setDistinct((ids) =>
              ids.includes(id) ? ids.filter((k) => k !== id) : [...ids, id],
            )
          }
          link={link}
        />
      )}
      {!!claims.length && (
        <Card>
          <Copy kind="heading">Datos y parentescos</Copy>
          {claims.map((claim) => {
            const links = doc.relationships.filter(
              (r) => r.claimId === claim.id,
            );
            const involved = new Set(links.flatMap((r) => [r.fromId, r.toId]));
            if (claim.personId) involved.add(claim.personId);
            const additions = [...involved].filter((id) => !tree.has(id));
            const unresolved = additions.filter(
              (id) => people.get(id)?.matches?.length && !distinct.includes(id),
            );
            const reason = unresolved.length
              ? `Revisa las coincidencias de ${unresolved.map(name).join(", ")} en Revisión de detecciones.`
              : claim.reviewReason;
            return (
              <View key={claim.id} style={{ gap: 6, marginTop: 8 }}>
                <Copy kind="label">
                  C{String(audit.claims.indexOf(claim) + 1).padStart(2, "0")}
                </Copy>
                <Copy>{claim.statement}</Copy>
                <DocumentPassages
                  key={claim.id + "-" + claim.passageRevision}
                  doc={doc}
                  claim={claim}
                />
                <EvidencePanel info={claim.evidence} id={claim.id} />
                <Copy kind="small">“{claim.quote}”</Copy>
                {claim.originalQuote && (
                  <Copy kind="small">
                    Cita conservada · “{claim.originalQuote}”
                  </Copy>
                )}
                {links.map((r) => (
                  <Copy key={r.id} kind="label">
                    {name(r.fromId)} · {r.type} de {name(r.toId)}
                    {known.has(relationshipIdentityKey(r))
                      ? " · Ya en el árbol"
                      : ""}
                  </Copy>
                ))}
                {claim.certainty === "confirmed" ? (
                  <Badge>Confirmado</Badge>
                ) : reason ? (
                  <Copy kind="small" style={{ color: colors.terra }}>
                    {reason}
                  </Copy>
                ) : (
                  <>
                    {!!additions.length && (
                      <Copy kind="small">
                        {additions.length === 1 ? "Se añadirá" : "Se añadirán"}{" "}
                        al árbol {additions.map(name).join(", ")}.
                      </Copy>
                    )}
                    <Button
                      secondary
                      label={
                        links.length
                          ? "Confirmar dato y parentescos"
                          : "Confirmar dato"
                      }
                      onPress={() =>
                        void lib.run(async () => {
                          await request(
                            `/documents/${doc.id}/claims/${claim.id}/confirm`,
                            {
                              method: "POST",
                              body: JSON.stringify({
                                reviewedIds: [...involved],
                                newPersonIds: additions.filter((id) =>
                                  distinct.includes(id),
                                ),
                              }),
                            },
                          );
                          await lib.refresh();
                        })
                      }
                    />
                  </>
                )}
              </View>
            );
          })}
        </Card>
      )}
      {!!doc.events.length && (
        <Card>
          <Copy kind="heading">Acontecimientos</Copy>
          {doc.events.map((event) => (
            <View key={event.id} style={{ gap: 4 }}>
              <Copy kind="label">{event.description}</Copy>
              <Copy kind="small">
                {[event.year, event.place].filter(Boolean).join(" · ")}
              </Copy>
              {event.claimIds.map((claimId) => {
                const claim = doc.claims.find((c) => c.id === claimId);
                return claim ? (
                  <Copy key={claimId} kind="small">
                    “{claim.quote}”
                  </Copy>
                ) : null;
              })}
              {event.claimIds.length > 0 &&
              event.claimIds.every((id) =>
                doc.claims.some(
                  (c) => c.id === id && c.certainty === "confirmed",
                ),
              ) ? (
                <Badge>Confirmado</Badge>
              ) : (
                <Badge warm>Por confirmar</Badge>
              )}
            </View>
          ))}
        </Card>
      )}
      {!!doc.text && (
        <Card>
          <Copy kind="heading">Texto leído</Copy>
          <Copy kind="small">
            Comprueba posibles errores de lectura en el original.
          </Copy>
          <Copy>{doc.text}</Copy>
          {doc.originalText != null && (
            <>
              <Copy kind="label">
                {doc.origin === "baseline"
                  ? "Texto conservado al migrar"
                  : "Lectura inicial"}
              </Copy>
              <Copy>{doc.originalText}</Copy>
            </>
          )}
        </Card>
      )}
      {doc.status === "ready" && !doc.text && (
        <Copy kind="small">No se encontró texto legible en el archivo.</Copy>
      )}
      {!["reading", "extracting"].includes(doc.status) && (
        <Button
          secondary
          destructive
          label="Eliminar documento"
          icon="trash-2"
          onPress={() => setDeleting(!deleting)}
        />
      )}
      {deleting && (
        <Card style={{ backgroundColor: "#fff0e8" }}>
          <Copy>
            Se eliminarán el original y los datos extraídos de este documento.
          </Copy>
          <Button
            destructive
            label="Confirmar eliminación"
            icon="trash-2"
            onPress={() =>
              void lib.run(async () => {
                await request(`/documents/${doc.id}`, { method: "DELETE" });
                await lib.refresh();
                router.replace("/family");
              })
            }
          />
          <Button
            secondary
            label="Conservar documento"
            onPress={() => setDeleting(false)}
          />
        </Card>
      )}
    </Screen>
  );
}

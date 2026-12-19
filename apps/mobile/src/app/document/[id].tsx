import { useState } from "react";
import { Linking, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  Badge,
  Button,
  Card,
  Copy,
  Screen,
  colors,
  styles,
} from "../../components/ui";
import { normalizeName, relationshipIdentityKey } from "@raices/shared";
import { documentUrl, request } from "../../lib/api";
import { useLibrary } from "../../state/LibraryProvider";

export default function DocumentDetail() {
  const { id, citation } = useLocalSearchParams<{ id: string; citation?: string }>();
  const lib = useLibrary();
  const [deleting, setDeleting] = useState(false);
  const [searchId, setSearchId] = useState("");
  const [query, setQuery] = useState("");
  const [distinct, setDistinct] = useState<string[]>([]);
  const doc = lib.data.documents?.find((x) => x.id === id);
  if (!doc)
    return (
      <Screen back>
        <Copy>No se encuentra el documento.</Copy>
      </Screen>
    );
  const source = doc.claims.find(claim => claim.id === citation);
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
      setSearchId("");
      setQuery("");
      await lib.refresh();
    });
  const pending = doc.personIds.filter((personId) => !tree.has(personId));
  const identified = doc.personIds.filter((personId) => tree.has(personId));
  const claims = [...doc.claims].sort((a, b) => {
    const order = (c: typeof a) =>
      c.certainty === "confirmed" ? 2 : c.reviewReason ? 1 : 0;
    return order(a) - order(b);
  });
  return (
    <Screen back title="Fuente documental">
      <Badge warm>{doc.kind}</Badge>
      <Copy kind="title">{doc.title}</Copy>
      {source && <Card><Copy kind="label">Cita del archivo</Copy><Copy>{source.originalQuote ?? source.quote}</Copy></Card>}
      <Copy kind="small">
        {doc.fileName} · {new Date(doc.createdAt).toLocaleDateString("es-ES")}
      </Copy>
      <Card>
        <Copy kind="label">Estado del análisis</Copy>
        <Copy>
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
        </Copy>
        {!!doc.error && (
          <Copy kind="small" style={{ color: colors.terra }}>
            {doc.error}
          </Copy>
        )}
      </Card>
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
      {doc.status === "ready" && !!identified.length && (
        <Card>
          <Copy kind="heading">Fichas del árbol</Copy>
          {identified.map((personId) => (
            <Button
              key={personId}
              secondary
              label={name(personId)}
              onPress={() =>
                router.push({
                  pathname: "/person/[id]",
                  params: { id: personId },
                })
              }
            />
          ))}
        </Card>
      )}
      {!!pending.length && (
        <Card>
          <Copy kind="heading">Personas por identificar</Copy>
          <Copy kind="small">
            Vincula cada mención a su ficha. Las personas nuevas se incorporan
            al confirmar el parentesco que las conecta con el árbol.
          </Copy>
          {pending.map((personId) => {
            const matches = people.get(personId)?.matches || [];
            const isNew = distinct.includes(personId);
            const search = normalizeName(query);
            const context = doc.relationships.find(
              (r) => r.fromId === personId || r.toId === personId,
            );
            return (
              <View key={personId} style={{ gap: 8, marginTop: 10 }}>
                <Copy kind="label">{name(personId)}</Copy>
                {context && (
                  <Copy kind="small">
                    {name(context.fromId)} · {context.type} de{" "}
                    {name(context.toId)}
                  </Copy>
                )}
                {matches.map((match) => (
                  <View key={match.id} style={{ gap: 4 }}>
                    <Copy kind="small">{match.reason}</Copy>
                    <Button
                      secondary
                      label={`Ver ficha de ${name(match.id)}`}
                      onPress={() =>
                        router.push({
                          pathname: "/person/[id]",
                          params: { id: match.id },
                        })
                      }
                    />
                    <Button
                      secondary
                      label={`Vincular con ${name(match.id)}`}
                      onPress={() => link(personId, match.id)}
                    />
                  </View>
                ))}
                {!!tree.size && (
                  <Button
                    secondary
                    icon="search"
                    label={
                      searchId === personId
                        ? "Cerrar búsqueda"
                        : "Buscar otra ficha"
                    }
                    onPress={() => {
                      setSearchId(searchId === personId ? "" : personId);
                      setQuery("");
                    }}
                  />
                )}
                {searchId === personId && (
                  <>
                    <TextInput
                      style={styles.input}
                      placeholder="Nombre o apodo"
                      accessibilityLabel="Buscar en el árbol"
                      placeholderTextColor={colors.muted}
                      value={query}
                      onChangeText={setQuery}
                    />
                    {!!search &&
                      lib.data.people
                        .filter((p) =>
                          [p.name, ...p.aliases].some((alias) =>
                            normalizeName(alias).includes(search),
                          ),
                        )
                        .map((p) => (
                          <Button
                            key={p.id}
                            secondary
                            label={`Vincular con ${p.name}`}
                            onPress={() => link(personId, p.id)}
                          />
                        ))}
                  </>
                )}
                {!!matches.length && (
                  <Button
                    secondary={!isNew}
                    label={
                      isNew
                        ? "Persona distinta · Deshacer"
                        : "Es una persona distinta"
                    }
                    onPress={() =>
                      setDistinct((ids) =>
                        isNew
                          ? ids.filter((id) => id !== personId)
                          : [...ids, personId],
                      )
                    }
                  />
                )}
              </View>
            );
          })}
        </Card>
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
              ? `Revisa las coincidencias de ${unresolved.map(name).join(", ")} en Personas por identificar.`
              : claim.reviewReason;
            return (
              <View key={claim.id} style={{ gap: 6, marginTop: 8 }}>
                <Copy>{claim.statement}</Copy>
                <Copy kind="small">“{claim.quote}”</Copy>
                {claim.originalQuote && <Copy kind="small">Cita conservada · “{claim.originalQuote}”</Copy>}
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
          {doc.originalText != null && <>
            <Copy kind="label">{doc.origin === "baseline" ? "Texto conservado al migrar" : "Lectura inicial"}</Copy>
            <Copy>{doc.originalText}</Copy>
          </>}
        </Card>
      )}
      {doc.status === "ready" && !doc.text && (
        <Copy kind="small">No se encontró texto legible en el archivo.</Copy>
      )}
      {!["reading", "extracting"].includes(doc.status) && (
        <Button
          secondary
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

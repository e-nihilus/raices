import { Avatar } from "../../components/PersonalSettings";
import { useDevice } from "../../state/DevicePreferences";
import { Birthday } from "../../components/Birthday";
import { Legacy } from "../../components/Legacy";
import { Multimedia } from "../../components/Multimedia";
import { personArchive } from "../../lib/person-archive";
import { PersonArchive } from "../../components/PersonArchive";
import { useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";
import {
  Field as TextInput,
  Badge,
  Button,
  Card,
  Copy,
  Icon,
  Screen,
  colors,
  styles,
} from "../../components/ui";
import { router, useLocalSearchParams } from "expo-router";

import { PersonSharing } from "../../components/SharedTree";
import { FindRelative } from "../../components/AccountLinks";

import { CoupleEditor, coupleLabels } from "../../components/CoupleEditor";
import { coupleType } from "@raices/shared";
import { AddRelative } from "../../components/ManualFamily";
import { inferFamilySurnames } from "../../components/family-surnames";
import { useLibrary } from "../../state/LibraryProvider";
import { request } from "../../lib/api";
import {
  demoFamilyParents,
  demoFamilyPartners,
  demoUser,
} from "../../lib/demo";

import type { SourceSearch } from "@raices/shared";
import { ResearchResult } from "../../components/ResearchResult";
function SourceResearch({
  personId,
  name,
  suggestions,
}: {
  personId: string;
  name: string;
  suggestions: string[];
}) {
  const [query, setQuery] = useState(name);
  const [searches, setSearches] = useState<SourceSearch[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    request<SourceSearch[]>(`/people/${personId}/sources`)
      .then((results) => {
        if (active) setSearches(results);
      })
      .catch(() => {
        if (active) setError("No se pudieron cargar las búsquedas anteriores.");
      });
    return () => {
      active = false;
    };
  }, [personId]);
  return (
    <Card>
      <Copy kind="heading">Fuentes en internet</Copy>
      <Copy kind="small">
        Busca noticias y documentos relacionados con esta persona. Una
        coincidencia de nombre no confirma su identidad ni demuestra que el
        recuerdo sea cierto.
      </Copy>
      <Button
        secondary
        label={open ? "Cerrar búsqueda" : "Buscar fuentes"}
        icon="search"
        onPress={() => setOpen(!open)}
      />
      {open && (
        <>
          {!!suggestions.length && (
            <Copy kind="small">Puedes partir de un dato guardado:</Copy>
          )}
          {suggestions.slice(0, 5).map((suggestion, i) => (
            <Button
              key={`${i}-${suggestion}`}
              secondary
              label={suggestion}
              onPress={() => setQuery(suggestion)}
            />
          ))}
          <TextInput
            accessibilityLabel="Texto que se buscará en internet"
            style={styles.input}
            value={query}
            onChangeText={setQuery}
            multiline
            maxLength={500}
          />
          <Copy kind="small">
            Al buscar, este texto se enviará a OpenAI y podrá utilizarse en
            consultas a proveedores de búsqueda. Incluye solo los datos que
            quieras compartir.
          </Copy>
          <Button
            label={busy ? "Buscando fuentes…" : "Buscar en internet"}
            icon="search"
            loading={busy}
            disabled={query.trim().length < 5}
            onPress={() =>
              void (async () => {
                setBusy(true);
                setError("");
                try {
                  const result = await request<SourceSearch>(
                    `/people/${personId}/sources`,
                    { method: "POST", body: JSON.stringify({ query }) },
                  );
                  setSearches((previous) => [result, ...previous].slice(0, 20));
                  setOpen(false);
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "No se pudo buscar",
                  );
                } finally {
                  setBusy(false);
                }
              })()
            }
          />
        </>
      )}
      {!!error && <Copy kind="small">{error}</Copy>}
      {searches.map((search) => {
        const citations = [...search.citations].sort(
          (a, b) => a.start - b.start,
        );
        let cursor = 0;
        const fragments: React.ReactNode[] = [];
        for (const citation of citations) {
          if (
            !/^https?:\/\//i.test(citation.url) ||
            citation.start < cursor ||
            citation.end > search.text.length
          )
            continue;
          fragments.push(search.text.slice(cursor, citation.start));
          fragments.push(
            <Text
              key={`${citation.start}-${citation.url}`}
              accessibilityRole="link"
              onPress={() =>
                void Linking.openURL(citation.url).catch(() =>
                  setError("No se pudo abrir el enlace."),
                )
              }
              style={{ color: colors.primary, textDecorationLine: "underline" }}
            >
              {search.text.slice(citation.start, citation.end)} [
              {citation.title}]
            </Text>,
          );
          cursor = citation.end;
        }
        fragments.push(search.text.slice(cursor));
        return (
          <View
            key={search.id}
            style={{
              gap: 8,
              borderTopWidth: 1,
              borderTopColor: colors.line,
              paddingTop: 12,
            }}
          >
            <Copy kind="label">{search.query}</Copy>
            <Copy kind="small">
              {new Date(search.createdAt).toLocaleDateString("es-ES")} · Resumen
              de búsqueda · Revisa cada enlace
            </Copy>
            <Copy>{fragments}</Copy>
            {search.citations.map((c, index) => (
              <ResearchResult
                key={index}
                index={index}
                search={search}
                personId={personId}
                refresh={async () =>
                  setSearches(
                    await request<SourceSearch[]>(
                      `/people/${personId}/sources`,
                    ),
                  )
                }
              />
            ))}
            {!citations.length && (
              <Copy kind="small">
                No se encontraron enlaces citados para comprobar este resultado.
              </Copy>
            )}
          </View>
        );
      })}
    </Card>
  );
}
export default function Person() {
  const { palette } = useDevice();
  const { id } = useLocalSearchParams<{ id: string }>();
  const lib = useLibrary();
  const [tab, setTab] = useState<"history" | "sources">("sources");
  const person = lib.data.people.find((p) => p.id === id);
  if (!person)
    return (
      <Screen back>
        <Copy>No se encuentra la persona.</Copy>
      </Screen>
    );
  const inferredName = !lib.demo
    ? inferFamilySurnames(lib.data.people, lib.data.relationships || []).get(
        person.id,
      )
    : undefined;
  const sources = personArchive(lib.data, person);
  const conversations = sources
    .filter((s) => "segments" in s.item)
    .map((s) => s.item);
  const documents = sources.filter((s) => "text" in s.item);
  const events = sources.flatMap((s) => s.events);
  const sameParents = (first: string, second: string) => {
    const a = demoFamilyParents[first] || [];
    const b = demoFamilyParents[second] || [];
    return (
      a.length > 0 &&
      a.length === b.length &&
      a.every((parentId) => b.includes(parentId))
    );
  };
  const parents = demoFamilyParents[id] || [];
  const siblings = Object.keys(demoFamilyParents).filter(
    (relativeId) => relativeId !== id && sameParents(id, relativeId),
  );
  const auntsAndUncles = Object.keys(demoFamilyParents).filter(
    (relativeId) =>
      !parents.includes(relativeId) &&
      parents.some((parentId) => sameParents(parentId, relativeId)),
  );
  const cousins = Object.entries(demoFamilyParents)
    .filter(([, parentIds]) =>
      parentIds.some((parentId) => auntsAndUncles.includes(parentId)),
    )
    .map(([relativeId]) => relativeId);
  const children = Object.entries(demoFamilyParents)
    .filter(([, parentIds]) => parentIds.includes(id))
    .map(([relativeId]) => relativeId);
  const partners = demoFamilyPartners.flatMap(([first, second]) =>
    first === id ? [second] : second === id ? [first] : [],
  );
  const familyGroups = [
    { title: "Padres", ids: parents },
    { title: "Pareja", ids: partners },
    { title: "Hermanos", ids: siblings },
    { title: "Tíos", ids: auntsAndUncles },
    { title: "Primos", ids: cousins },
    { title: "Hijos", ids: children },
  ].filter((group) => group.ids.length > 0);
  return (
    <Screen back title="Ficha biográfica">
      <View
        style={[styles.row, { gap: 16, paddingVertical: 8, flexWrap: "wrap" }]}
      >
        <Avatar name={person.name} />
        <View style={{ flexGrow: 1, flexBasis: 190, gap: 4 }}>
          <Copy kind="title">{person.name}</Copy>
          {!!person.aliases.length && (
            <Copy kind="small">{person.aliases.join(" · ")}</Copy>
          )}
          {lib.demo && <Badge warm>Perfil de ejemplo · datos ficticios</Badge>}
        </View>
      </View>
      {inferredName && (
        <Card>
          <Badge warm>Apellidos por confirmar</Badge>
          <Copy>Posible nombre: {inferredName}</Copy>
          <Copy kind="small">
            Deducido de los parentescos. El nombre registrado sigue siendo{" "}
            {person.name}.
          </Copy>
          <Button
            secondary
            label="Confirmar este nombre"
            onPress={() =>
              void lib.run(async () => {
                await request(`/people/${person.id}/name`, {
                  method: "PATCH",
                  body: JSON.stringify({
                    originalName: person.name,
                    name: inferredName,
                  }),
                });
                await lib.refresh();
              })
            }
          />
        </Card>
      )}
      {!lib.demo && (
        <Birthday key={`birthday:${person.id}`} personId={person.id} />
      )}
      {!lib.demo && (
        <Multimedia
          key={[
            lib.user,
            person.id,
            ...[...lib.data.conversations, ...(lib.data.documents ?? [])]
              .filter((i) => i.media?.subjects.includes(person.id))
              .map((i) => i.id + "-" + i.media?.revision),
          ].join("/")}
          person={person.id}
        />
      )}
      <Button
        secondary
        label="Cronología personal"
        icon="calendar"
        onPress={() =>
          router.push({
            pathname: "/timeline" as never,
            params: { personId: person.id },
          })
        }
      />
      {lib.demo && person.id === demoUser.personId && (
        <Card>
          <Copy kind="heading">Sobre Elena</Copy>
          <Copy>
            Creció entre Madrid y los veranos en Jaén. Hoy reúne las voces de su
            familia para conservar los recuerdos que escuchó de niña.
          </Copy>
          <Copy kind="small">Correo de ejemplo: {demoUser.email}</Copy>
        </Card>
      )}
      {lib.demo && familyGroups.length > 0 && (
        <Card>
          <Copy kind="heading">Vínculos familiares</Copy>
          {familyGroups.map((group) => (
            <View key={group.title} style={{ gap: 7 }}>
              <Copy kind="label">{group.title}</Copy>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {group.ids.map((relativeId) => {
                  const relative = lib.data.people.find(
                    (p) => p.id === relativeId,
                  );
                  return relative ? (
                    <Button
                      key={relativeId}
                      secondary
                      label={relative.name}
                      style={{ minHeight: 48, paddingHorizontal: 12 }}
                      onPress={() =>
                        router.push({
                          pathname: "/person/[id]",
                          params: { id: relativeId },
                        })
                      }
                    />
                  ) : null;
                })}
              </View>
            </View>
          ))}
        </Card>
      )}
      {!lib.demo &&
        (lib.data.relationships || []).some(
          (r) => r.fromId === id || r.toId === id,
        ) && (
          <Card>
            <Copy kind="heading">Vínculos registrados</Copy>
            {(lib.data.relationships || [])
              .filter((r) => r.fromId === id || r.toId === id)
              .map((r) => {
                const first = lib.data.people.find(
                  (p) => p.id === r.fromId,
                )?.name;
                const second = lib.data.people.find(
                  (p) => p.id === r.toId,
                )?.name;
                const status = coupleType(r.type);
                return first && second ? (
                  <Copy key={r.id} kind="small">
                    {first} — {status ? coupleLabels[status] : r.type + " de"} —{" "}
                    {second}
                  </Copy>
                ) : null;
              })}
          </Card>
        )}
      {!lib.demo && <Copy kind="heading">Familia</Copy>}
      {!lib.demo && (
        <CoupleEditor key={`couple:${person.id}`} personId={person.id} />
      )}
      {!lib.demo && <AddRelative person={person} />}
      <Card style={{ backgroundColor: palette.mint, borderWidth: 0 }}>
        <View style={[styles.row, { justifyContent: "space-between" }]}>
          <View style={{ flex: 1 }}>
            <Copy kind="heading">Archivo personal</Copy>
            <Copy kind="small">
              {conversations.length}{" "}
              {conversations.length === 1 ? "recuerdo" : "recuerdos"} ·{" "}
              {documents.length}{" "}
              {documents.length === 1 ? "documento" : "documentos"} ·{" "}
              {events.length}{" "}
              {events.length === 1 ? "acontecimiento" : "acontecimientos"} ·
              Afirmaciones: {sources.reduce((n, s) => n + s.claims.length, 0)}
            </Copy>
          </View>
          <Icon name="heart" color={colors.terra} />
        </View>
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          <Button
            secondary={tab !== "history"}
            label="Historia"
            icon="book-open"
            style={{
              flexBasis: 120,
              flexGrow: 1,
              minHeight: 48,
              paddingHorizontal: 6,
            }}
            onPress={() => setTab("history")}
          />
          <Button
            secondary={tab !== "sources"}
            label="Fuentes"
            icon="folder"
            style={{
              flexBasis: 120,
              flexGrow: 1,
              minHeight: 48,
              paddingHorizontal: 6,
            }}
            onPress={() => setTab("sources")}
          />
        </View>
      </Card>
      {(person.matches?.map((m) => m.id) ?? person.candidateIds)
        .slice(0, 3)
        .map((candidateId) => {
          const candidate = lib.data.people.find((p) => p.id === candidateId);
          if (!candidate) return null;
          return (
            <Card key={candidateId} style={{ backgroundColor: "#fff2e7" }}>
              <Copy kind="small">
                {person.matches?.find((m) => m.id === candidateId)?.reason}
              </Copy>
              {person.matches
                ?.find((m) => m.id === candidateId)
                ?.conflicts?.map((w) => (
                  <Copy key={w}>Conflicto · {w}</Copy>
                ))}
              <Badge warm>Ayúdanos a conectar la historia</Badge>
              <Copy>
                ¿{person.name} y {candidate.name} son la misma persona?
              </Copy>
              <View style={styles.row}>
                <Button
                  label="Sí, unir"
                  style={{ flex: 1 }}
                  onPress={() =>
                    void lib.run(async () => {
                      await lib.merge(person.id, candidateId);
                      router.replace({
                        pathname: "/person/[id]",
                        params: { id: candidateId },
                      });
                    })
                  }
                />
                <Button
                  secondary
                  label="Son distintos"
                  style={{ flex: 1 }}
                  onPress={() => void lib.run(() => lib.distinct(person.id))}
                />
              </View>
              <Button
                secondary
                label="Ver por qué es una posible coincidencia"
                icon="search"
                onPress={() =>
                  router.push({
                    pathname: "/candidate" as never,
                    params: { personId: person.id, candidateId },
                  })
                }
              />
              <Copy kind="small">
                Puedes revisarlo más tarde. Sus datos siguen separados hasta que
                lo confirmes.
              </Copy>
            </Card>
          );
        })}
      <PersonArchive sources={sources} tab={tab} />
      <Card style={{ backgroundColor: "#f5f1eb", borderWidth: 0 }}>
        <Copy kind="heading">Grados de certeza</Copy>
        <Copy kind="small">
          Cada historia conserva el tipo de evidencia que la respalda.
        </Copy>
        <View style={{ gap: 6 }}>
          {[
            ["Documentado", "Fuente original o registro oficial"],
            ["Corroborado", "Varias fuentes independientes coinciden"],
            ["Testimonio familiar", "Recuerdo grabado de un familiar"],
            ["Por verificar", "Aún no existe evidencia suficiente"],
          ].map(([title, text]) => (
            <View
              key={title}
              style={[styles.row, { alignItems: "flex-start" }]}
            >
              <Icon name="check-circle" size={16} color={colors.sage} />
              <View style={{ flex: 1 }}>
                <Copy kind="small" style={{ color: colors.ink }}>
                  {title}
                </Copy>
                <Copy kind="small">{text}</Copy>
              </View>
            </View>
          ))}
        </View>
      </Card>
      {!lib.demo && (
        <SourceResearch
          key={`research:${person.id}`}
          personId={person.id}
          name={person.name}
          suggestions={conversations.flatMap((conversation) =>
            conversation.claims
              .filter((claim) => claim.personId === id)
              .map((claim) => claim.statement),
          )}
        />
      )}
      {!lib.demo && <Copy kind="heading">Conexiones y legado</Copy>}{" "}
      {lib.user && !lib.demo && <PersonSharing personId={person.id} />}
      {lib.user && !lib.demo && (
        <FindRelative personId={person.id} name={person.name} />
      )}
      {!lib.demo && (
        <Legacy key={lib.user + "-" + person.id} person={person.id} />
      )}
    </Screen>
  );
}

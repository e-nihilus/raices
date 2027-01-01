import { AddRelative } from "../../components/ManualFamily";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { FindRelative } from "../../components/AccountLinks";
import { Birthday } from "../../components/Birthday";
import { GenderField } from "../../components/GenderField";
import { Legacy } from "../../components/Legacy";
import { Multimedia } from "../../components/Multimedia";
import { PersonHighlights } from "../../components/PersonHighlights";
import { PersonHistory } from "../../components/PersonHistory";
import { PersonMatches } from "../../components/PersonMatches";
import { PersonRelations, demoGroups } from "../../components/PersonRelations";
import { PersonSection } from "../../components/PersonSection";
import { PersonSharing } from "../../components/SharedTree";
import { SourceResearch } from "../../components/SourceResearch";
import { inferFamilySurnames } from "../../components/family-surnames";
import { Button, Card, Copy, Screen } from "../../components/ui";
import { demoUser } from "../../lib/demo";
import { personArchive } from "../../lib/person-archive";
import { timeline } from "../../lib/timeline";
import { useLibrary } from "../../state/LibraryProvider";
import { useTreePerspective } from "../../state/TreePerspective";

export default function Person() {
  const { id, section, candidate } = useLocalSearchParams<{
    id: string;
    section?: string;
    candidate?: string;
  }>();
  const lib = useLibrary();
  const { ownId, perspectiveId, viewFrom } = useTreePerspective();
  const person = lib.index.people.get(id);
  const entries = useMemo(
    () => timeline(lib.data, id, lib.index),
    [lib.data, id, lib.index],
  );
  const sources = useMemo(
    () => (person ? personArchive(lib.data, person, lib.index) : []),
    [lib.data, person, lib.index],
  );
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
  const birthday = lib.data.birthdays?.[person.id];
  const choices = (
    person.matches?.map((m) => m.id) ?? person.candidateIds
  ).filter((id) => lib.index.people.has(id));
  const candidates =
    candidate && choices.includes(candidate)
      ? [candidate, ...choices.filter((id) => id !== candidate).slice(0, 2)]
      : choices.slice(0, 3);
  const pending = !!inferredName || candidates.length > 0;

  const familyGroups = lib.demo ? demoGroups(id) : [];
  const showFamily = !lib.demo || familyGroups.length > 0;
  return (
    <Screen back title="Ficha biográfica">
      <PersonHighlights key={`highlights:${id}`} id={id} entries={entries} />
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

      {!lib.demo && (
        <AddRelative
          key={`add:${id}`}
          person={person}
          initiallyOpen={section === "add"}
        />
      )}
      {!lib.demo && lib.user && (
        <Button
          icon="book-open"
          label="Ver biografía"
          onPress={() =>
            router.push({ pathname: "/biography", params: { personId: id } })
          }
        />
      )}
      <PersonHistory
        key={`history:${id}`}
        id={id}
        entries={entries}
        sources={sources}
        showStories={lib.demo || !lib.user}
      />
      {!lib.demo && <Multimedia key={`media:${lib.user}:${id}`} person={id} />}
      {lib.data.people.length > 1 && (id !== ownId || perspectiveId) && (
        <Button
          secondary
          icon="users"
          label={
            id === ownId
              ? "Volver a mí"
              : id === perspectiveId
                ? "Volver al árbol"
                : "Ver el árbol desde esta persona"
          }
          onPress={() => {
            viewFrom(id);
            router.dismissTo("/family");
          }}
        />
      )}
      {(showFamily || pending) && (
        <Card
          key={`details:${person.id}`}
          style={{ gap: 0, padding: 12, paddingVertical: 4 }}
        >
          {showFamily && (
            <PersonRelations
              person={person}
              section={section}
              familyGroups={familyGroups}
            />
          )}
          {pending && (
            <PersonMatches
              person={person}
              candidates={candidates}
              inferredName={inferredName}
              section={section}
            />
          )}
          {!lib.demo && (
            <PersonSection
              initiallyOpen={section === "personal"}
              title="Datos personales"
              icon="user"
              summary={
                birthday
                  ? "Género · Nacimiento " +
                    birthday.split("-").reverse().join("/")
                  : "Género y cumpleaños"
              }
              keepMounted
            >
              <GenderField personId={person.id} />
              <Birthday personId={person.id} />
            </PersonSection>
          )}
          {!lib.demo && (
            <>
              <PersonSection
                title="Fuentes en internet"
                icon="search"
                keepMounted
              >
                <SourceResearch
                  key={`research:${person.id}`}
                  personId={person.id}
                  name={person.name}
                  suggestions={sources.flatMap(({ item: conversation }) =>
                    "segments" in conversation
                      ? conversation.claims
                          .filter((claim) => claim.personId === id)
                          .map((claim) => claim.statement)
                      : [],
                  )}
                />
              </PersonSection>
              <PersonSection
                title="Conexiones y legado"
                icon="share-2"
                keepMounted
              >
                {lib.user && <PersonSharing personId={person.id} />}
                {lib.user && (
                  <FindRelative personId={person.id} name={person.name} />
                )}
                <Legacy key={lib.user + "-" + person.id} person={person.id} />
              </PersonSection>
            </>
          )}
        </Card>
      )}
    </Screen>
  );
}

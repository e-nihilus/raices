import type { Conversation } from "@raices/shared";
import { router } from "expo-router";
import { useMemo } from "react";
import { View } from "react-native";
import { request } from "../lib/api";
import { mentionedPeople } from "../lib/saved-memory";
import { useLibrary } from "../state/LibraryProvider";
import { Excerpts } from "./ClaimSource";
import { MemoryParticipants, VoiceEditor } from "./ConversationReview";
import { IdentityReview } from "./IdentityReview";
import { Badge, Button, Card, Copy } from "./ui";

export function MemoryPeople({ c }: { c: Conversation }) {
  const lib = useLibrary();
  function resolvePerson(
    personId: string,
    resolution: { action: "existing"; targetId: string } | { action: "new" },
  ) {
    void lib.run(async () => {
      await request(
        `/conversations/${c.id}/pending-people/${personId}/resolve`,
        { method: "POST", body: JSON.stringify(resolution) },
      );
      await lib.refresh();
    });
  }
  const mentioned = mentionedPeople(c, lib.index.people);
  const voices = useMemo(
    () => [
      ...new Set(c.segments.flatMap((s) => (s.speaker ? [s.speaker] : []))),
    ],
    [c.segments],
  );

  return (
    <>
      <Copy kind="heading">Participantes</Copy>
      {c.demo || !lib.actualData.people.length ? (
        <Copy>
          {c.participantIds
            ?.map((id) => lib.index.people.get(id)?.name)
            .filter(Boolean)
            .join(", ") || "No hay participantes identificados."}
        </Copy>
      ) : (
        <MemoryParticipants key={c.id} c={c} />
      )}
      {!!mentioned.length && (
        <>
          <Copy kind="heading">Personas mencionadas</Copy>
          {mentioned.map((person) => (
            <Button
              key={person.id}
              label={"Ver ficha de " + person.name}
              secondary
              icon="user"
              onPress={() =>
                router.push({
                  pathname: "/person/[id]",
                  params: { id: person.id },
                })
              }
            />
          ))}
        </>
      )}
      {!!c.pendingPeople?.length && (
        <Card>
          <Copy kind="heading">Personas por identificar</Copy>
          <Copy kind="small">
            Comprueba las citas de este recuerdo. Estos nombres y sus vínculos
            no se añaden al árbol hasta que los identifiques.
          </Copy>
          {c.pendingPeople.map((person) => (
            <View key={person.id} style={{ gap: 8 }}>
              <Badge warm>Por confirmar</Badge>
              <Copy>¿A quién se refiere «{person.name}»?</Copy>
              {c.claims
                .filter(
                  (cl) =>
                    cl.personId === person.id ||
                    c.pendingLinks?.some(
                      (r) =>
                        r.claimId === cl.id &&
                        (r.fromId === person.id || r.toId === person.id),
                    ),
                )
                .slice(0, 2)
                .map((cl) => (
                  <Excerpts
                    key={cl.id}
                    claim={cl}
                    source={lib.index.segments(c).get(cl.segmentId)}
                  />
                ))}
              <IdentityReview
                person={person}
                links={c.pendingLinks ?? []}
                link={(targetId) =>
                  resolvePerson(person.id, { action: "existing", targetId })
                }
                create={() => resolvePerson(person.id, { action: "new" })}
              />
            </View>
          ))}
        </Card>
      )}
      {!c.demo && !!voices.length && !!lib.data.people.length && (
        <>
          <Copy kind="heading">¿Quién habla?</Copy>
          <Copy kind="small">
            Elige una persona y revisa los cambios antes de confirmar. Puedes
            cambiarla o quitarla. La lectura de los parentescos es orientativa y
            no modifica el árbol.
          </Copy>
          {voices.map((label) => (
            <VoiceEditor key={c.id + label} c={c} label={label} />
          ))}
        </>
      )}
    </>
  );
}

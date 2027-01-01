import type { Person } from "@raices/shared";
import { router } from "expo-router";
import { View } from "react-native";
import { request } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";
import { PersonSection } from "./PersonSection";
import { Badge, Button, Card, Copy, styles } from "./ui";

export function PersonMatches({
  person,
  inferredName,
  candidates,
  section,
}: {
  person: Person;
  inferredName?: string;
  candidates: string[];
  section?: string;
}) {
  const lib = useLibrary();
  return (
    <PersonSection
      initiallyOpen={section === "matches"}
      title="Dudas por resolver"
      icon="alert-circle"
      summary={[
        inferredName && "Apellidos",
        candidates.length > 0 && "Posibles coincidencias",
      ]
        .filter(Boolean)
        .join(" · ")}
    >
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
      {candidates.map((candidateId) => {
        const candidate = lib.index.people.get(candidateId);
        if (!candidate) return null;
        return (
          <Card key={candidateId} tone="warning">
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
                  pathname: "/candidate",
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
    </PersonSection>
  );
}

import type { Person } from "@raices/shared";
import { router } from "expo-router";
import { View } from "react-native";
import { demoFamilyParents, demoFamilyPartners } from "../lib/demo";
import { useLibrary } from "../state/LibraryProvider";
import { CoupleEditor } from "./CoupleEditor";
import { PersonFamily } from "./PersonFamily";
import { PersonSection } from "./PersonSection";
import { Button, Card, Copy } from "./ui";

export function demoGroups(id: string) {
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
  return [
    { title: "Padres", ids: parents },
    { title: "Pareja", ids: partners },
    { title: "Hermanos", ids: siblings },
    { title: "Tíos", ids: auntsAndUncles },
    { title: "Primos", ids: cousins },
    { title: "Hijos", ids: children },
  ].filter((group) => group.ids.length > 0);
}
export function PersonRelations({
  person,
  section,
  familyGroups,
}: {
  person: Person;
  section?: string;
  familyGroups: ReturnType<typeof demoGroups>;
}) {
  const lib = useLibrary();
  const id = person.id;
  return (
    <PersonSection
      initiallyOpen={section === "family"}
      first
      title="Familia cercana"
      icon="users"
      keepMounted
    >
      {lib.demo && familyGroups.length > 0 && (
        <Card>
          <Copy kind="heading">Vínculos familiares</Copy>
          {familyGroups.map((group) => (
            <View key={group.title} style={{ gap: 7 }}>
              <Copy kind="label">{group.title}</Copy>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: 8,
                }}
              >
                {group.ids.map((relativeId) => {
                  const relative = lib.index.people.get(relativeId);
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
      {!lib.demo && <PersonFamily id={id} />}
      {!lib.demo && (
        <CoupleEditor key={`couple:${person.id}`} personId={person.id} />
      )}
    </PersonSection>
  );
}

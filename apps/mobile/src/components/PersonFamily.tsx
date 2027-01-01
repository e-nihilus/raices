import { router } from "expo-router";
import { View } from "react-native";
import { coupleType, relationshipIdentityKey } from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { relationshipCitations } from "../lib/family-route";
import { familyGroups } from "../lib/tree-views";
import { coupleLabels } from "./CoupleEditor";
import { Button, Copy } from "./ui";

export function PersonFamily({ id }: { id: string }) {
  const { data, index } = useLibrary();
  const links = index.linksFor(id);
  if (!links.length) return null;
  const citations = relationshipCitations(data, index, id);
  const relatives = familyGroups(data.people, index, id);
  return (
    <>
      {[...relatives].map(([other, group]) => {
        const name = index.personName(other);
        if (!name) return null;
        return (
          <View key={other} style={{ gap: 6 }}>
            <Button
              secondary
              icon="user"
              label={"Ver ficha de " + name}
              onPress={() =>
                router.push({
                  pathname: "/person/[id]",
                  params: { id: other },
                })
              }
            />
            {!group.length && (
              <Copy kind="small">
                Vínculo deducido a partir del árbol. Revisa los parentescos
                registrados.
              </Copy>
            )}
            {group.map((link) => {
              const status = coupleType(link.type);
              const sources =
                citations.get(relationshipIdentityKey(link)) ?? [];
              return (
                <View key={link.id} style={{ gap: 6 }}>
                  <Copy kind="label">
                    {index.people.get(link.fromId)?.name}{" "}
                    {status
                      ? "· " + coupleLabels[status] + " ·"
                      : "es " + link.type + " de"}{" "}
                    {index.people.get(link.toId)?.name}
                  </Copy>
                  {sources.map((c) => (
                    <Button
                      secondary
                      key={c.id + "/" + c.claim}
                      icon={c.segment ? "mic" : "file-text"}
                      label={["Fuente", c.title, !c.verified && "Por revisar"]
                        .filter(Boolean)
                        .join(" · ")}
                      onPress={() =>
                        router.push(
                          c.segment
                            ? {
                                pathname: "/memory/[id]",
                                params: { id: c.id, segment: c.segment },
                              }
                            : {
                                pathname: "/document/[id]",
                                params: { id: c.id, citation: c.claim },
                              },
                        )
                      }
                    />
                  ))}
                </View>
              );
            })}
          </View>
        );
      })}
    </>
  );
}

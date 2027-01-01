import { useState } from "react";
import { View } from "react-native";
import { Field as TextInput , Button, Copy, colors, styles } from "./ui";
import { router } from "expo-router";
import { type Person, type Relationship, identityIndex } from "@raices/shared";
import { candidatesFor } from "../lib/archive-search";
import { useLibrary } from "../state/LibraryProvider";

export function IdentityReview({
  person,
  links,
  link,
  create,
  isNew = false,
  document = false,
}: {
  person: Person;
  links: Relationship[];
  link: (target: string) => void;
  create: () => void;
  isNew?: boolean;
  document?: boolean;
}) {
  const lib = useLibrary();
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState("");
  const [later, setLater] = useState(false);
  const [more, setMore] = useState(false);
  if (later)
    return (
      <Button
        secondary
        label={"Pendiente · Revisar " + person.name}
        onPress={() => setLater(false)}
      />
    );
  const candidates = candidatesFor(person, lib.data.people, query, more);
  const matches = query.trim()
    ? identityIndex(lib.data)(person, links, candidates)
    : person.matches;
  return (
    <>
      <TextInput
        accessibilityLabel={"Buscar otra coincidencia para " + person.name}
        placeholder="Buscar por nombre o apodo"
        style={styles.input}
        value={query}
        onChangeText={(value) => {
          setQuery(value);
          setChosen("");
          setMore(false);
        }}
      />
      {query.trim() && !candidates.length ? (
        <Copy kind="small">No se han encontrado fichas.</Copy>
      ) : null}
      {candidates.map((p) => {
        const match = matches?.find((m) => m.id === p.id);
        return (
          <View key={p.id} style={{ gap: 6 }}>
            <Copy kind="label">
              {p.name} · {p.id.slice(-6)}
            </Copy>
            <Copy kind="small">
              {match?.reason ?? "Candidato pendiente de revisión"}
            </Copy>
            {match?.conflicts?.map((w) => (
              <Copy key={w} kind="small" style={{ color: colors.warning }}>
                Conflicto · {w}
              </Copy>
            ))}
            {chosen === p.id ? (
              <>
                <Copy>
                  ¿Vincular «{person.name}» con esta ficha? Comprueba las citas
                  antes de confirmar.
                </Copy>
                <Button
                  secondary
                  label="Ver ficha"
                  onPress={() =>
                    router.push({
                      pathname: "/person/[id]",
                      params: { id: p.id },
                    })
                  }
                />
                <Button
                  label="Confirmar vinculación"
                  disabled={lib.busy}
                  onPress={() => link(p.id)}
                />
                <Button
                  secondary
                  label="Cancelar"
                  onPress={() => setChosen("")}
                />
              </>
            ) : (
              <Button
                secondary
                label={"Vincular con " + p.name}
                onPress={() => setChosen(p.id)}
              />
            )}
          </View>
        );
      })}
      {!query.trim() &&
        (person.matches?.length ?? person.candidateIds.length) > 3 && (
          <Button
            secondary
            label={more ? "Mostrar tres sugerencias" : "Ver más coincidencias"}
            onPress={() => setMore(!more)}
          />
        )}
      <Button
        secondary={!isNew}
        label={
          isNew
            ? "Persona distinta · Deshacer"
            : document
              ? "Es una persona distinta"
              : "Es una persona nueva"
        }
        disabled={lib.busy}
        onPress={create}
      />
      {!isNew && (
        <Button
          secondary
          label="Dejar pendiente"
          onPress={() => {
            setChosen("");
            setLater(true);
          }}
        />
      )}
    </>
  );
}

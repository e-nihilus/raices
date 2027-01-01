import { useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { formatTime } from "@raices/shared";
import { useDevice } from "../state/DevicePreferences";
import { useLibrary } from "../state/LibraryProvider";
import {
  responseOrigin,
  sourceNote,
  type ArchiveResponse,
} from "../lib/archive-responses";
import { Button, Badge, Card, Copy, colors, styles } from "./ui";

export function ArchiveAnswer({
  answer,
  position,
  total,
  selected,
  choose,
}: {
  answer: ArchiveResponse;
  position: number;
  total: number;
  selected?: string;
  choose: (id: string) => void;
}) {
  const { index: library } = useLibrary();
  const [limit, setLimit] = useState(6);
  const { text, sources, choices, versions, tree } = answer;
  const mixed = sources.some((s) => !!s.document !== !!sources[0]?.document);
  return (
    <Card>
      {total > 1 && (
        <Copy kind="label" style={{ color: colors.primary }}>
          Respuesta {position} de {total}
        </Copy>
      )}
      <Badge warm={!sources.length && !tree}>{responseOrigin(answer)}</Badge>
      <Copy>{text}</Copy>
      {tree && (
        <>
          {tree.relatives.slice(0, limit).map((relative) => (
            <View key={relative.id} style={{ gap: 4 }}>
              <Copy kind="label">{library.personName(relative.id)}</Copy>
              <Copy kind="small">
                {relative.inferred
                  ? "Deducción · " + relative.description
                  : "Vínculo registrado · " + relative.description}
              </Copy>
            </View>
          ))}
          {tree.relatives.length > limit && (
            <Button
              secondary
              label="Ver más familiares"
              onPress={() => setLimit(limit + 6)}
            />
          )}
          <Copy kind="small">
            El árbol reúne vínculos registrados por la familia. Algunos no
            tienen una cita que los respalde.
          </Copy>
          <Button
            secondary
            label={
              tree.relatives.length ? "Ver vínculos y fuentes" : "Abrir ficha"
            }
            icon="users"
            onPress={() =>
              router.push({
                pathname: "/person/[id]",
                params: {
                  id: tree.personId,
                  section: "family",
                },
              })
            }
          />
        </>
      )}
      {!!sources.length &&
        !answer.supported &&
        !versions &&
        !sources.every((s) => s.document && !s.citation) && (
          <Copy kind="small">
            Son coincidencias para revisar. Por sí solas no confirman una
            respuesta.
          </Copy>
        )}
      {answer.supported && sources.some((s) => !s.document) && (
        <Copy kind="small">
          La conversación recoge un testimonio. Comprueba si hay otras fuentes
          que lo respalden.
        </Copy>
      )}
      {choices?.map((person) => (
        <Button
          secondary
          key={person.id}
          label={
            library.personOption(person.id) ||
            [person.name, ...person.aliases].join(" · ")
          }
          onPress={() => choose(person.id)}
        />
      ))}
      {selected && (
        <Button
          secondary
          label="Elegir otra persona"
          onPress={() => choose("")}
        />
      )}
      {sources.slice(0, limit).map((source, i) => (
        <Citation key={i} source={source} versions={versions} mixed={mixed} />
      ))}
      {sources.length > limit && (
        <Button
          secondary
          label="Ver más fuentes"
          onPress={() => setLimit(limit + 6)}
        />
      )}
    </Card>
  );
}
function Citation({
  source,
  versions,
  mixed,
}: {
  source: ArchiveResponse["sources"][number];
  versions: ArchiveResponse["versions"];
  mixed: boolean;
}) {
  const { palette } = useDevice();
  const note = sourceNote(source);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        source.document
          ? router.push({
              pathname: "/document/[id]",
              params: {
                id: source.id,
                citation: source.citation,
              },
            })
          : router.push({
              pathname: "/memory/[id]",
              params: {
                id: source.id,
                segment: source.segment,
              },
            })
      }
      style={{
        gap: 10,
        paddingVertical: 10,
        paddingLeft: 12,
        borderLeftWidth: 3,
        borderColor: palette.control,
        minHeight: 48,
      }}
    >
      {versions
        ?.filter((v) => v.sources.includes(source))
        .map((v) => (
          <Copy key={v.text} kind="label">
            {v.text}
          </Copy>
        ))}
      <View style={[styles.row, { flexWrap: "wrap", gap: 6 }]}>
        {mixed && (
          <Badge>{source.document ? "Documento" : "Conversación"}</Badge>
        )}
        {source.inferred && <Badge warm>Deducción</Badge>}
        {source.hypothesis && <Badge warm>Hipótesis</Badge>}
        {source.pending && <Badge warm>Dato pendiente</Badge>}
        {source.document &&
          source.confirmed &&
          !note &&
          !source.revised &&
          !source.disputed &&
          !source.qualified && <Badge>Dato confirmado</Badge>}
      </View>
      {source.document && !source.citation ? (
        <Copy kind="small">Archivo · {source.quote}</Copy>
      ) : (
        <Copy
          style={{
            fontFamily: "NewsreaderItalic",
            fontSize: 21,
            lineHeight: 31,
          }}
        >
          «{source.quote}»
        </Copy>
      )}
      {!!note && <Copy kind="small">{note}</Copy>}
      {source.baseline && (
        <Copy kind="small">Versión conservada al migrar</Copy>
      )}
      {source.revised && (
        <Copy kind="small">
          {source.correctedQuote
            ? "Versión corregida · «" + source.correctedQuote + "»"
            : "Existe una corrección posterior"}
        </Copy>
      )}

      {source.disputed && (
        <Badge tone="conflict" warm>
          En contradicción
        </Badge>
      )}
      <Copy kind="label" style={{ color: colors.primary }}>
        {[
          source.title,
          source.speaker,
          source.start != null && formatTime(source.start),
        ]
          .filter(Boolean)
          .join(" · ")}{" "}
        →
      </Copy>
    </Pressable>
  );
}

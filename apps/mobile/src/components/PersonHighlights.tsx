import { PersonAliases } from "./PersonAliases";
import { useState } from "react";
import { router } from "expo-router";
import { View } from "react-native";
import { formatTime } from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { profileDates, profileMedia } from "../lib/person-profile";
import type { TimelineEntry } from "../lib/timeline";
import { Thumbnail } from "./Multimedia";
import { Avatar } from "./PersonalSettings";
import { AudioPlayer } from "./AudioPlayer";
import { Button, Card, Copy, styles, Badge } from "./ui";

type Voice = NonNullable<ReturnType<typeof profileMedia>["voice"]>;
export function VoiceSample({ voice }: { voice: Voice }) {
  const [seek, play] = useState<{ time: number; nonce: number }>();
  const { item, segment } = voice;
  return seek ? (
    <>
      <Copy kind="small">
        {item.title} · Desde {formatTime(segment.start)}
      </Copy>
      <AudioPlayer compact conversation={item} seek={seek} />
      <Button
        secondary
        label="Cerrar reproductor"
        onPress={() => play(undefined)}
      />
    </>
  ) : (
    <Button
      icon="headphones"
      label="Escuchar su voz"
      onPress={() => play({ time: segment.start, nonce: Date.now() })}
    />
  );
}

export function PersonHighlights({
  id,
  entries,
}: {
  id: string;
  entries: TimelineEntry[];
}) {
  const { data, index, demo, recording } = useLibrary();
  const person = index.people.get(id)!;
  const { picture, voice } = profileMedia(data, id);
  const avatar = <Avatar name={person.name} />;
  const role = demo ? undefined : index.kinship.get(id);
  const reference =
    data.referencePersonId && index.people.get(data.referencePersonId);
  return (
    <Card>
      <View style={[styles.row, { gap: 14, flexWrap: "wrap" }]}>
        {picture && !demo ? (
          <Thumbnail
            key={picture.id + "-" + picture.media?.revision}
            id={picture.id}
            revision={picture.media?.revision}
            caption={"Fotografía vinculada · " + picture.title}
            fallback={avatar}
          />
        ) : (
          avatar
        )}
        <View style={{ flexGrow: 1, flexBasis: 154, gap: 4 }}>
          <Copy kind="title">{person.name}</Copy>
          {demo && !!person.aliases.length && (
            <Copy kind="small">{person.aliases.join(" · ")}</Copy>
          )}
          {!!role && (
            <Copy kind="label">
              {role[0].toUpperCase() + role.slice(1)}
              {reference && id !== reference.id
                ? (role === "Hijos en común" ? " con " : " de ") +
                  reference.name
                : ""}
            </Copy>
          )}
          {demo && <Badge warm>Perfil de ejemplo · datos ficticios</Badge>}
        </View>
      </View>
      {!demo && (
        <PersonAliases
          key={JSON.stringify([id, person.name, person.aliases])}
          person={person}
        />
      )}
      {profileDates(entries, data.birthdays?.[id]).map(
        ({ fact, label, entry, conflict }) => {
          if (!entry) return <Copy key={fact}>{label}</Copy>;
          const citation = entry.citations[0];
          return (
            <Button
              key={fact}
              secondary
              icon={conflict ? "calendar" : "book-open"}
              label={label}
              onPress={() =>
                router.push(
                  conflict
                    ? { pathname: "/timeline", params: { personId: id } }
                    : entry.document
                      ? {
                          pathname: "/document/[id]",
                          params: { id: entry.source, citation: citation.id },
                        }
                      : {
                          pathname: "/memory/[id]",
                          params: {
                            id: entry.source,
                            segment: citation.segment,
                          },
                        },
                )
              }
            />
          );
        },
      )}
      {!demo && !recording && voice && (
        <VoiceSample
          key={JSON.stringify([
            voice.item.id,
            voice.item.media?.revision,
            voice.segment.id,
          ])}
          voice={voice}
        />
      )}
    </Card>
  );
}

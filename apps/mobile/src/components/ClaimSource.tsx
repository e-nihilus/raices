import { Linking, View } from "react-native";
import { router } from "expo-router";
import {
  certaintyLabels,
  formatTime,
  type Claim,
  type Conversation,
  type FamilyDocument,
  type Segment,
} from "@raices/shared";
import { documentUrl } from "../lib/api";
import { verifiedQuotes } from "../lib/review-quotes";
import { voiceMap, speakerContext } from "../lib/speaker-review";
import { useLibrary } from "../state/LibraryProvider";
import { Badge, Button, Copy } from "./ui";

type Assertion = Claim | FamilyDocument["claims"][number];

export function Interpretation({
  claim,
  showStatus = true,
}: {
  claim: Assertion;
  showStatus?: boolean;
}) {
  return (
    <>
      <Copy kind="small">
        {claim.originalStatement
          ? "Interpretación corregida"
          : "Dato interpretado"}
      </Copy>
      <Copy>{claim.statement}</Copy>
      {!!claim.originalStatement && (
        <Copy kind="small">
          Interpretación anterior · {claim.originalStatement}
        </Copy>
      )}
      {showStatus && (
        <Badge warm={claim.certainty !== "confirmed"}>
          {claim.certainty === "confirmed"
            ? "Confirmado por la familia"
            : certaintyLabels[claim.certainty]}
        </Badge>
      )}
    </>
  );
}

export function Excerpts({
  claim,
  source,
}: {
  claim: Assertion;
  source?: Segment | FamilyDocument;
}) {
  const { quotes, warning } = verifiedQuotes(claim, source);
  return (
    <>
      {quotes.map(({ label, text }) => (
        <View key={label} style={{ gap: 4 }}>
          <Copy kind="label">{label}</Copy>
          <Copy>“{text}”</Copy>
        </View>
      ))}
      {!!warning && <Copy kind="small">{warning}</Copy>}
    </>
  );
}

export function Testimony({
  memory,
  claim,
  open,
  listen,
  disabled = false,
  openLabel = "Ver fragmento original",
  assignments,
}: {
  memory: Conversation;
  claim: Claim;
  open?: (id: string) => void;
  listen?: (time: number) => void;
  disabled?: boolean;
  openLabel?: string;
  assignments?: ReadonlyMap<string, string>;
}) {
  const lib = useLibrary();
  const segment = lib.index.segments(memory).get(claim.segmentId);
  if (!segment)
    return (
      <>
        <Copy kind="small">Recuerdo · {memory.title}</Copy>
        <Excerpts claim={claim} />
      </>
    );
  const time = formatTime(segment.start);
  const speaker = speakerContext(
    segment,
    assignments ?? voiceMap(memory),
    lib.index.people,
  );
  const available = memory.audioAvailable !== false && !memory.demo;
  return (
    <View style={{ gap: 8 }}>
      <Copy kind="small">
        Testimonio · {memory.title} · {time} · {speaker}
      </Copy>
      <Excerpts claim={claim} source={segment} />
      {!available ? (
        <Copy kind="small">
          Audio no disponible. Puedes consultar la transcripción.
        </Copy>
      ) : lib.recording ? (
        <Copy kind="small">
          Podrás escuchar el audio cuando termine la grabación.
        </Copy>
      ) : (
        listen && (
          <Button
            secondary
            icon="play"
            label={"Escuchar en " + time}
            disabled={disabled}
            onPress={() => listen(segment.start)}
          />
        )
      )}
      <Button
        secondary
        icon="file-text"
        label={openLabel}
        disabled={disabled}
        onPress={() =>
          open
            ? open(segment.id)
            : router.push({
                pathname: "/memory/[id]",
                params: { id: memory.id, segment: segment.id },
              })
        }
      />
    </View>
  );
}

export function OpenDocument({
  doc,
  page,
}: {
  doc: FamilyDocument;
  page?: number;
}) {
  const lib = useLibrary();
  return (
    <Button
      secondary
      icon="folder"
      label={
        page ? "Abrir original · página " + page : "Abrir original privado"
      }
      onPress={() =>
        void lib.run(async () => {
          const url = await documentUrl(doc.id);
          await Linking.openURL(
            url +
              (page && doc.mimeType === "application/pdf"
                ? "#page=" + page
                : ""),
          );
        })
      }
    />
  );
}

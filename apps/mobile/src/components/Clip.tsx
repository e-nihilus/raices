import { useState, useEffect } from "react";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { View } from "react-native";
import { formatTime, type Segment } from "@raices/shared";
import { Button, Card, Copy, styles } from "./ui";
import { request } from "../lib/api";
import { shareCopy } from "../lib/audio-files";
import { useLibrary } from "../state/LibraryProvider";
type Preview = { audio: string; preview: string; start: number };
function Listen({ copy, approve }: { copy: Preview; approve: () => void }) {
  const player = useAudioPlayer("data:audio/mpeg;base64," + copy.audio);
  const status = useAudioPlayerStatus(player);
  const [heard, setHeard] = useState(false);
  const [consent, setConsent] = useState(false);
  useEffect(() => {
    const sub = player.addListener("playbackStatusUpdate", (event) => {
      if (event.didJustFinish) setHeard(true);
    });
    return () => sub.remove();
  }, [player]);
  return (
    <>
      <Copy>
        Desde {formatTime(copy.start)} · {formatTime(status.currentTime)} /{" "}
        {formatTime(status.duration)}
      </Copy>
      <Button
        secondary
        disabled={!status.isLoaded}
        label={status.playing ? "Pausar clip" : "Escuchar clip"}
        onPress={() => {
          if (status.playing) player.pause();
          else player.play();
        }}
      />
      {heard ? (
        <>
          <Button
            secondary
            label={
              consent
                ? "Retirar confirmación"
                : "Confirmo que puedo compartir todas las voces"
            }
            onPress={() => setConsent(!consent)}
          />
          {consent && <Button label="Exportar copia MP3" onPress={approve} />}
        </>
      ) : (
        <Copy kind="small">
          Escucha el clip entero y comprueba las voces antes de exportar.
        </Copy>
      )}
    </>
  );
}
export function Clip({ id, segment }: { id: string; segment: Segment }) {
  const [open, setOpen] = useState(false);
  const [margins, setMargins] = useState({ before: 0, after: 0 });
  const [copy, setCopy] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const { run } = useLibrary();
  const path = "/media/audio/" + id + "/clip";
  const body = { segment: segment.id, ...margins };
  if (!open)
    return (
      <Button
        secondary
        label={"Crear clip desde " + formatTime(segment.start)}
        onPress={() => setOpen(true)}
      />
    );
  return (
    <Card>
      <Copy kind="heading">Copia de audio</Copy>
      <Copy kind="small">
        El original se conserva. El clip puede incluir otras voces. Máximo de
        tres minutos.
      </Copy>
      {(["before", "after"] as const).map((key) => (
        <View key={key} style={[styles.row, { flexWrap: "wrap" }]}>
          <Copy>
            {key === "before" ? "Antes" : "Después"} · {margins[key]} s
          </Copy>
          {[-1, 1].map((n) => (
            <Button
              secondary
              key={n}
              label={
                (n < 0 ? "Quitar" : "Añadir") +
                " 1 s " +
                (key === "before" ? "antes" : "después")
              }
              disabled={busy || margins[key] + n < 0 || margins[key] + n > 15}
              onPress={() => {
                setCopy(undefined);
                setMargins({ ...margins, [key]: margins[key] + n });
              }}
            />
          ))}
        </View>
      ))}
      <Button
        disabled={busy}
        label={busy ? "Preparando copia…" : "Preparar escucha previa"}
        onPress={() => {
          setBusy(true);
          setCopy(undefined);
          void run(async () =>
            setCopy(
              await request<Preview>(path, {
                method: "POST",
                body: JSON.stringify(body),
              }),
            ),
          ).finally(() => setBusy(false));
        }}
      />
      {copy && (
        <Listen
          key={copy.preview}
          copy={copy}
          approve={() =>
            void run(async () => {
              await request(path, {
                method: "POST",
                body: JSON.stringify({
                  ...body,
                  preview: copy.preview,
                  reviewed: true,
                }),
              });
              await shareCopy(copy.audio, "clip");
              setCopy(undefined);
            })
          }
        />
      )}
      <Button
        secondary
        label="Cerrar clip"
        onPress={() => {
          setOpen(false);
          setCopy(undefined);
        }}
      />
    </Card>
  );
}

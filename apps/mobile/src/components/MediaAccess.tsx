import { useState } from "react";
import { Field as TextInput, Button, Card, Copy } from "./ui";
import {
  normalizeName,
  photo,
  type Piece,
  type MediaSettings,
} from "@raices/shared";
import { request } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";
const labels = {
  archive: "Solo archivo familiar",
  include: "Autorizar uso multimedia",
  exclude: "Excluir de perfiles y exportaciones",
};
const input = {
  padding: 12,
  borderWidth: 1,
  borderRadius: 12,
  fontSize: 16,
  minHeight: 46,
};
export function MediaAccess({
  item,
  subject,
}: {
  item: Piece;
  subject?: string;
}) {
  const lib = useLibrary();
  const [open, setOpen] = useState(false);
  const current = item.media;
  const [policy, setPolicy] = useState<MediaSettings["policy"]>(
    current?.policy ?? "archive",
  );
  const [tags, setTags] = useState(current?.tags.join(", ") ?? "");
  const [subjects, setSubjects] = useState([
    ...new Set([
      ...(current?.subjects ?? []),
      ...(subject && lib.data.people.some((p) => p.id === subject)
        ? [subject]
        : []),
    ]),
  ]);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(5);
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>();
  if (lib.demo || item.status === "local") return null;
  const path =
    "/media/" + ("segments" in item ? "audio" : "document") + "/" + item.id;
  const people = lib.data.people.filter((p) =>
    normalizeName([p.name, ...p.aliases].join(" ")).includes(
      normalizeName(query),
    ),
  );
  const list = () => [
    ...new Set(
      tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  ];
  function act(fn: () => Promise<void>) {
    setBusy(true);
    void lib.run(fn).finally(() => setBusy(false));
  }
  return (
    <Card>
      <Copy kind="label">
        Uso multimedia ·{" "}
        {current?.policy === "include"
          ? "Autorizado"
          : current?.policy === "exclude"
            ? "Excluido"
            : "Solo archivo"}
      </Copy>
      {!!current?.tags.length && <Copy>{current.tags.join(" · ")}</Copy>}
      {photo(item) && !open && (
        <Copy kind="small">
          Personas en la foto ·{" "}
          {lib.data.people
            .filter((p) => current?.subjects.includes(p.id))
            .map((p) => p.name)
            .join(", ") || "Sin etiquetas"}
        </Copy>
      )}
      {current?.canEdit === false ? (
        <Copy kind="small">
          El responsable de esta pieza gestiona sus permisos.
        </Copy>
      ) : !open ? (
        <Button
          secondary
          label={
            photo(item)
              ? "Etiquetar personas y revisar permisos"
              : "Revisar permisos y perfiles"
          }
          onPress={() => setOpen(true)}
        />
      ) : (
        <>
          <Copy>
            El original sigue disponible en el archivo familiar. Por defecto se
            incluye en la exportación de datos. Excluirlo lo retira también de
            esa exportación.
          </Copy>
          {!current && (
            <Copy kind="small">
              Al guardar serás responsable de los permisos de esta pieza
              anterior.
            </Copy>
          )}
          {(["archive", "include", "exclude"] as const).map((k) => (
            <Button
              key={k}
              secondary={policy !== k}
              label={(policy === k ? "✓ " : "") + labels[k]}
              onPress={() => setPolicy(k)}
            />
          ))}
          {(policy === "include" || photo(item)) && (
            <>
              {photo(item) && <Copy kind="label">Personas en la foto</Copy>}
              {policy === "include" ? (
                <Copy>
                  Autorizo el uso en perfiles, historias y, si hay audio, clips.
                  Elige las fichas que correspondan. Solo la familia identifica
                  a las personas.
                </Copy>
              ) : (
                <Copy>
                  Etiquetar a una persona no autoriza el uso de la foto en
                  perfiles ni historias.
                </Copy>
              )}
              <TextInput
                style={input}
                accessibilityLabel="Buscar fichas para esta pieza"
                placeholder="Nombre o alias"
                value={query}
                onChangeText={setQuery}
              />
              {people.slice(0, limit).map((p) => (
                <Button
                  key={p.id}
                  secondary
                  label={
                    (subjects.includes(p.id) ? "Quitar de " : "Vincular a ") +
                    p.name +
                    (lib.data.people.some(
                      (o) => o.id !== p.id && o.name === p.name,
                    )
                      ? " · " + p.id.slice(-6)
                      : "")
                  }
                  onPress={() =>
                    setSubjects(
                      subjects.includes(p.id)
                        ? subjects.filter((id) => id !== p.id)
                        : [...subjects, p.id],
                    )
                  }
                />
              ))}
              {people.length > limit && (
                <Button
                  secondary
                  label="Ver más fichas"
                  onPress={() => setLimit(limit + 8)}
                />
              )}
              <Copy kind="small">
                Fichas elegidas ·{" "}
                {lib.data.people
                  .filter((p) => subjects.includes(p.id))
                  .map((p) => p.name)
                  .join(", ") || "Ninguna"}
              </Copy>
            </>
          )}
          {photo(item) && policy !== "exclude" && (
            <>
              <Copy>
                Escenas y objetos · hasta 16 etiquetas separadas por comas
              </Copy>
              <TextInput
                style={input}
                accessibilityLabel="Etiquetas de la imagen"
                value={tags}
                onChangeText={setTags}
                placeholder="Jardín, flores, bicicleta"
              />
              {current?.policy !== "exclude" && (
                <>
                  <Copy kind="small">
                    Opcional. Se enviará esta imagen a OpenAI para proponer
                    escenas y objetos. Puede tener coste. Revisa las sugerencias
                    antes de guardarlas.
                  </Copy>
                  <Button
                    secondary
                    disabled={busy}
                    label="Enviar imagen a OpenAI y sugerir etiquetas"
                    onPress={() =>
                      act(async () =>
                        setSuggestions(
                          (
                            await request<{ tags: string[] }>(
                              path + "/suggest",
                              {
                                method: "POST",
                                body: JSON.stringify({ consent: true }),
                              },
                            )
                          ).tags,
                        ),
                      )
                    }
                  />
                  {suggestions?.length === 0 && (
                    <Copy>No hay sugerencias claras.</Copy>
                  )}
                  {suggestions
                    ?.filter((t) => !list().includes(t))
                    .map((t) => (
                      <Button
                        secondary
                        key={t}
                        label={"Añadir · " + t}
                        onPress={() => setTags([...list(), t].join(", "))}
                      />
                    ))}
                </>
              )}
            </>
          )}
          <Button
            label="Guardar permisos y etiquetas"
            disabled={busy}
            onPress={() =>
              act(async () => {
                await request(path + "/settings", {
                  method: "POST",
                  body: JSON.stringify({
                    revision: current?.revision ?? 0,
                    policy,
                    tags: list(),
                    subjects,
                  }),
                });
                await lib.refresh();
                setOpen(false);
              })
            }
          />
          <Button
            secondary
            label="Cancelar cambios"
            onPress={() => {
              setOpen(false);
              setPolicy(current?.policy ?? "archive");
              setSubjects(current?.subjects ?? []);
              setTags(current?.tags.join(", ") ?? "");
            }}
          />
        </>
      )}
    </Card>
  );
}

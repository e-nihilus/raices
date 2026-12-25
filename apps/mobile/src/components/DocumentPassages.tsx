import { useState } from "react";
import { Linking, View } from "react-native";
import { Field as TextInput , Button, Copy, colors } from "./ui";
import type { FamilyDocument, Passage } from "@raices/shared";
import { documentUrl, request } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";

const field = {
  borderWidth: 1,
  borderColor: colors.primary,
  padding: 10,
  minHeight: 46,
  borderRadius: 10,
  fontSize: 16,
};
export function DocumentPassages({
  doc,
  claim,
}: {
  doc: FamilyDocument;
  claim: FamilyDocument["claims"][number];
}) {
  const lib = useLibrary();
  const [draft, setDraft] = useState<Passage[]>();
  const [saving, setSaving] = useState(false);
  const image = doc.mimeType.startsWith("image/");
  const saved = claim.passages ?? [];
  const edit = (index: number, patch: Partial<Passage>) =>
    setDraft((rows) =>
      rows?.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  const invalid = draft?.some(
    (p) =>
      !p.page ||
      p.page > 99999 ||
      !p.zone.trim() ||
      !p.quote.trim() ||
      !(doc.originalText ?? doc.text).includes(p.quote.trim()),
  );
  async function save() {
    setSaving(true);
    try {
      await lib.run(async () => {
        await request(`/documents/${doc.id}/claims/${claim.id}/passages`, {
          method: "POST",
          body: JSON.stringify({
            revision: claim.passageRevision ?? 0,
            passages: draft,
          }),
        });
        await lib.refresh();
        setDraft(undefined);
      });
    } finally {
      setSaving(false);
    }
  }
  if (!draft)
    return (
      <View style={{ gap: 6 }}>
        {saved.map((p, i) => (
          <View key={i} style={{ gap: 5 }}>
            <Copy kind="label">
              Página {p.page} · {p.zone}
            </Copy>
            <Copy>«{p.quote}»</Copy>
            <Button
              secondary
              label={"Abrir original · página " + p.page}
              onPress={() =>
                void lib.run(async () => {
                  const url = await documentUrl(doc.id);
                  await Linking.openURL(
                    url +
                      (doc.mimeType === "application/pdf"
                        ? "#page=" + p.page
                        : ""),
                  );
                })
              }
            />
          </View>
        ))}
        {!lib.demo && (
          <Button
            secondary
            label={
              saved.length ? "Editar pasajes" : "Localizar cita en el original"
            }
            onPress={() =>
              setDraft(
                saved.length
                  ? saved
                  : [
                      {
                        page: 1,
                        zone: "",
                        quote: claim.originalQuote ?? claim.quote,
                      },
                    ],
              )
            }
          />
        )}
      </View>
    );
  return (
    <View style={{ gap: 8 }}>
      <Copy kind="small">
        Comprueba la página y la zona en el original. Copia cada pasaje del
        texto conservado. Guardar la ubicación deja intacta la valoración del
        dato.
      </Copy>
      {draft.map((p, i) => (
        <View key={i} style={{ gap: 6 }}>
          <Copy kind="label">
            Pasaje {i + 1} {image ? "· Página 1" : ""}
          </Copy>
          {!image && (
            <>
              <Copy>Página</Copy>
              <TextInput
                accessibilityLabel="Página"
                style={field}
                keyboardType="number-pad"
                value={String(p.page || "")}
                maxLength={5}
                onChangeText={(v) =>
                  edit(i, { page: Number(v.replace(/\D/g, "")) })
                }
              />
            </>
          )}
          <TextInput
            accessibilityLabel="Zona del original"
            placeholder="Zona, apartado o líneas"
            maxLength={140}
            style={field}
            value={p.zone}
            onChangeText={(zone) => edit(i, { zone })}
          />
          <TextInput
            accessibilityLabel="Pasaje literal"
            multiline
            maxLength={2000}
            style={field}
            value={p.quote}
            onChangeText={(quote) => edit(i, { quote })}
          />
          <Button
            secondary
            label={"Quitar pasaje " + (i + 1)}
            onPress={() => setDraft(draft.filter((_, k) => k !== i))}
          />
        </View>
      ))}
      {draft.length < 12 && (
        <Button
          secondary
          label="Añadir otro pasaje"
          onPress={() =>
            setDraft([
              ...draft,
              { page: draft.at(-1)?.page ?? 1, zone: "", quote: "" },
            ])
          }
        />
      )}
      {invalid && (
        <Copy kind="small">
          Completa la ubicación y comprueba que el pasaje coincide con el texto
          original.
        </Copy>
      )}
      <Button
        disabled={saving || invalid}
        label={draft.length ? "Guardar pasajes" : "Guardar sin ubicaciones"}
        onPress={() => void save()}
      />
      <Button
        secondary
        disabled={saving}
        label="Cancelar edición"
        onPress={() => setDraft(undefined)}
      />
    </View>
  );
}

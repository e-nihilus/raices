import { useDevice } from "../state/DevicePreferences";
import { useState } from "react";
import { View } from "react-native";
import { Field as TextInput , Button, Card, Copy } from "./ui";
import { profilePieces } from "@raices/shared";
import { request, exportLegacy } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";
type LegacyData = {
  members: { id: string; username: string }[];
  delegate: string | null;
  revision: number;
  selected: string[];
  collections: {
    manager: string;
    name: string;
    titles: string[];
    stale: boolean;
    revision: number;
    restored: string | null;
  }[];
};
export function Legacy({ person }: { person: string }) {
  const lib = useLibrary();
  const { palette } = useDevice();
  const [state, set] = useState<LegacyData>();
  const [today] = useState(Date.now);
  const [busy, working] = useState(false);
  const [proof, write] = useState("");
  const path = "/legacy/" + person;
  const own = profilePieces(lib.data, person).filter((p) => p.media?.canEdit);
  const act = (fn: () => Promise<void>) => {
    working(true);
    void lib.run(fn).finally(() => working(false));
  };
  async function load() {
    await lib.refresh();
    set(await request<LegacyData>(path));
    write("");
  }
  if (!state)
    return (
      <Button
        secondary
        disabled={busy}
        label="Custodia del legado"
        onPress={() => act(load)}
      />
    );
  return (
    <Card>
      <Copy kind="heading">Custodia del legado</Copy>
      <Copy>
        Selecciona los originales que puedes conservar y entregar. Se incluyen
        las voces de toda la grabación. Esta selección no modifica la ficha ni
        declara un fallecimiento.
      </Copy>
      {!own.length && (
        <Copy kind="small">
          Para añadir piezas, autoriza el uso multimedia en un recuerdo o
          documento que gestionas y vincula esta ficha.
        </Copy>
      )}
      {own.map((p) => (
        <Button
          secondary
          key={p.id}
          label={
            (state.selected.includes(p.id) ? "Quitar · " : "Añadir · ") +
            p.title
          }
          onPress={() =>
            set({
              ...state,
              selected: state.selected.includes(p.id)
                ? state.selected.filter((id) => id !== p.id)
                : [...state.selected, p.id],
            })
          }
        />
      ))}
      <Copy kind="label">Responsable · tú</Copy>
      <Copy kind="small">
        La persona delegada puede descargar ahora los originales seleccionados.
        Solo se ofrecen cuentas de tu mismo archivo familiar.
      </Copy>
      <Button
        secondary={!!state.delegate}
        label="Sin delegación"
        onPress={() => set({ ...state, delegate: null })}
      />
      {state.members.map((m) => (
        <Button
          key={m.id}
          secondary={state.delegate !== m.id}
          label={"Delegar en " + m.username}
          onPress={() => set({ ...state, delegate: m.id })}
        />
      ))}
      {(own.length > 0 || state.revision > 0) && (
        <Button
          disabled={busy}
          label={
            state.selected.length
              ? "Confirmar selección y permisos"
              : "Retirar todo el legado"
          }
          onPress={() =>
            act(async () => {
              await request(path, {
                method: "POST",
                body: JSON.stringify({
                  revision: state.revision,
                  pieces: state.selected,
                  delegate: state.delegate,
                }),
              });
              await load();
            })
          }
        />
      )}
      {state.collections.map((c) => (
        <View key={c.manager} style={{ gap: 8 }}>
          <Copy kind="heading">Selección guardada · {c.name}</Copy>
          <Copy>{c.titles.join(" · ")}</Copy>
          {c.stale ? (
            <Copy>
              Han cambiado los permisos o faltan piezas. El responsable debe
              volver a confirmar la selección.
            </Copy>
          ) : (
            <>
              <Copy kind="small">
                Incluye el inventario y los originales sin cifrar. Guárdalos en
                un lugar privado. Retirar permisos no recupera copias
                descargadas.
              </Copy>
              <Button
                disabled={busy}
                label="Exportar legado autorizado"
                onPress={() =>
                  act(() => exportLegacy(person, c.manager, c.revision))
                }
              />
              <Copy>
                {c.restored
                  ? "Última recuperación registrada · " +
                    new Date(c.restored).toLocaleDateString("es-ES")
                  : "Sin recuperación registrada"}
              </Copy>
              {(!c.restored ||
                today - Date.parse(c.restored) > 365 * 86400000) && (
                <Copy kind="label">Prueba anual pendiente</Copy>
              )}
              <Copy kind="small">
                Restaura la última descarga en una carpeta nueva con el
                verificador restaurar-legado.py. Revisa las voces y exclusiones
                antes de registrar el código obtenido.
              </Copy>
              <TextInput
                value={proof}
                onChangeText={write}
                accessibilityLabel="Código de recuperación"
                placeholder="Código del verificador"
                autoCapitalize="none"
                style={{
                  minHeight: 46,
                  borderColor: palette.primary,
                  borderWidth: 1,
                  padding: 10,
                  borderRadius: 10,
                }}
              />
              <Button
                secondary
                disabled={busy || !/^[a-f0-9]{64}$/.test(proof.trim())}
                label="Confirmar recuperación revisada"
                onPress={() =>
                  act(async () => {
                    await request(path + "/" + c.manager + "/restored", {
                      method: "POST",
                      body: JSON.stringify({ proof: proof.trim() }),
                    });
                    await load();
                  })
                }
              />
            </>
          )}
        </View>
      ))}
      <Button
        secondary
        disabled={busy}
        label="Cerrar custodia"
        onPress={() => set(undefined)}
      />
    </Card>
  );
}

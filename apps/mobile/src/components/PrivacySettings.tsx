import { AiConsent, PrivacyNotice } from "./AiConsent";
import { useState } from "react";
import { Linking, Platform, Switch, View } from "react-native";
import { Field as TextInput , Button, Card, Copy, styles } from "./ui";
import { AudioModule } from "expo-audio";
import { normalizeName } from "@raices/shared";
import { useLibrary } from "../state/LibraryProvider";
import { request } from "../lib/api";
import { useAccountResource, type Profile } from "./PersonalSettings";
import { SettingsRow } from "./SettingsRow";
import { MediaAccess } from "./MediaAccess";

export function PrivacySettings() {
  const profile = useAccountResource<{ profile: Profile | null }>("/profile");
  const mine = useAccountResource<{ personIds: string[] }>("/shared-tree/mine");
  const lib = useLibrary();
  const [busy, setBusy] = useState(false),
    [mic, setMic] = useState(""),
    [remove, setRemove] = useState("");
  const user = profile.value?.profile;
  function update(action: () => Promise<void>) {
    setBusy(true);
    void lib.run(action).finally(() => setBusy(false));
  }
  return (
    <>
      <AiConsent />
      <PrivacyNotice />
      <Card>
        <Copy kind="heading">Quién puede encontrarme</Copy>
        <Copy kind="small">
          Permite buscarte por nombre completo o usuario exacto. Desactivarlo
          mantiene las conexiones existentes.
        </Copy>
        {profile.notice ??
          (user ? (
            <View style={[styles.row, { justifyContent: "space-between" }]}>
              <Copy style={{ flex: 1 }}>Permitir que me encuentren</Copy>
              <Switch
                accessibilityLabel="Permitir que me encuentren"
                value={user.discoverable}
                disabled={busy}
                onValueChange={(next) =>
                  update(async () => {
                    await request("/profile/visibility", {
                      method: "PATCH",
                      body: JSON.stringify({ discoverable: next }),
                    });
                    profile.setValue({
                      profile: { ...user, discoverable: next },
                    });
                  })
                }
              />
            </View>
          ) : (
            <SettingsRow
              section="profile"
              icon="user"
              detail="Completa el perfil para activar la búsqueda"
              last
            />
          ))}
      </Card>
      <Card>
        <Copy kind="heading">Fichas que comparto</Copy>
        <Copy kind="small">
          Las cuentas conectadas, incluso a través de otros familiares, pueden
          ver nombres, alias y parentescos entre estas fichas. Para compartir
          otra, abre su ficha en Familia.
        </Copy>
        {mine.notice ??
          (mine.value?.personIds?.length ? (
            mine.value.personIds.map((id) => (
              <View key={id} style={{ gap: 6 }}>
                <Copy kind="label">
                  {lib.data.people.find((p) => p.id === id)?.name ??
                    "Ficha " + id.slice(-6)}
                </Copy>
                {remove === id ? (
                  <>
                    <Button
                      label="Confirmar retirada"
                      disabled={busy}
                      onPress={() =>
                        update(async () => {
                          await request("/shared-tree/people/" + id, {
                            method: "PUT",
                            body: JSON.stringify({ shared: false }),
                          });
                          mine.setValue({
                            personIds: mine.value!.personIds.filter(
                              (other) => other !== id,
                            ),
                          });
                          setRemove("");
                        })
                      }
                    />
                    <Button
                      secondary
                      label="Cancelar"
                      disabled={busy}
                      onPress={() => setRemove("")}
                    />
                  </>
                ) : (
                  <Button
                    secondary
                    label="Dejar de compartir"
                    disabled={busy}
                    onPress={() => setRemove(id)}
                  />
                )}
              </View>
            ))
          ) : (
            <Copy>No compartes ninguna ficha.</Copy>
          ))}
        <SettingsRow
          section="connections"
          icon="users"
          detail="Consultar quién tiene acceso"
          last
        />
      </Card>
      <Card>
        <Copy kind="heading">Audio, fotos y documentos</Copy>
        <Copy kind="small">
          Origins usa ElevenLabs para transcribir grabaciones y OpenAI para
          analizar textos, documentos y parentescos. Al grabar, pide permiso a
          cada participante.
        </Copy>
        <SettingsRow
          section="media"
          icon="folder"
          detail="Revisar el uso multimedia y las exclusiones de la exportación"
          last
        />
      </Card>
      <Card>
        <Copy kind="heading">Micrófono</Copy>
        <Button
          secondary
          label="Consultar permiso"
          icon="mic"
          onPress={() =>
            void AudioModule.getRecordingPermissionsAsync()
              .then((p) =>
                setMic(
                  p.granted
                    ? "Permitido"
                    : p.status === "denied"
                      ? "Denegado"
                      : "Sin decidir",
                ),
              )
              .catch(() => setMic("No se pudo consultar el permiso."))
          }
        />
        {!!mic && <Copy>{mic}</Copy>}
        {Platform.OS === "web" ? (
          <Copy kind="small">
            Cambia el permiso en los ajustes de este sitio en tu navegador.
          </Copy>
        ) : (
          <Button
            secondary
            label="Abrir ajustes del dispositivo"
            onPress={() => void lib.run(() => Linking.openSettings())}
          />
        )}
      </Card>
    </>
  );
}

export function MediaSettings() {
  const { data } = useLibrary();
  const [query, search] = useState(""),
    [limit, more] = useState(8);
  const items = [...data.conversations, ...(data.documents ?? [])].filter(
    (item) =>
      item.status !== "local" &&
      normalizeName(item.title).includes(normalizeName(query)),
  );
  return (
    <>
      <Copy kind="small">
        Revisa qué piezas se pueden incluir en perfiles y exportaciones. Estos
        permisos son independientes de las fichas del árbol compartido.
      </Copy>
      <TextInput
        accessibilityLabel="Buscar por título"
        placeholder="Buscar por título"
        style={styles.input}
        value={query}
        onChangeText={(t) => {
          search(t);
          more(8);
        }}
      />
      {!items.length && <Copy>No hay piezas sincronizadas que mostrar.</Copy>}
      {items.slice(0, limit).map((item) => (
        <View key={item.id} style={{ gap: 8 }}>
          <Copy kind="label">{item.title}</Copy>
          <MediaAccess key={item.media?.revision ?? 0} item={item} />
        </View>
      ))}
      {items.length > limit && (
        <Button secondary label="Ver más" onPress={() => more(limit + 8)} />
      )}
    </>
  );
}

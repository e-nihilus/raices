import { VoiceProfile } from "./VoiceProfile";
import {useDevice} from "../state/DevicePreferences";
import { useEffect, useState } from "react";
import { Image, Platform, View } from "react-native";
import { Field as TextInput , Button, Card, Copy, colors, styles } from "./ui";
import { router, useIsFocused } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import { normalizeName, type Person } from "@raices/shared";
import { request } from "../lib/api";
import { useLibrary } from "../state/LibraryProvider";
import { Birthday } from "./Birthday";
import { ReferencePerson } from "./ManualFamily";
import { SettingsRow } from "./SettingsRow";

export type Profile = {
  firstName: string;
  surname1: string;
  surname2: string;
  discoverable: boolean;
};
const empty: Profile = {
  firstName: "",
  surname1: "",
  surname2: "",
  discoverable: false,
};
export function fullName(p: Profile) {
  return [p.firstName, p.surname1, p.surname2]
    .map((x) => x.trim())
    .filter(Boolean)
    .join(" ");
}
export function useAccountResource<T>(path: string) {
  const [value, setValue] = useState<T>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    let active = true;
    request<T>(path)
      .then((data) => {
        if (active) {
          setFailed(false);
          setValue(data);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [path, attempt, focused]);
  const reload = () => {
    setFailed(false);
    setValue(undefined);
    retry((n) => n + 1);
  };
  const notice = failed ? (
    <Button
      secondary
      icon="refresh-cw"
      label="Error al cargar. Reintentar"
      onPress={reload}
    />
  ) : value === undefined ? (
    <Copy kind="small">Cargando…</Copy>
  ) : null;
  return { value, setValue, notice, reload };
}
export function Avatar({ name, jpeg }: { name: string; jpeg?: string | null }) {
  const {palette}=useDevice();
  const size = { width: 64, height: 64, borderRadius: 32 };
  if (jpeg)
    return (
      <Image
        accessibilityLabel="Foto de perfil"
        source={{ uri: "data:image/jpeg;base64," + jpeg }}
        style={size}
      />
    );
  return (
    <View
      style={[
        size,
        {
          backgroundColor: palette.mint,
          alignItems: "center",
          justifyContent: "center",
        },
      ]}
    >
      <Copy kind="heading" style={{ color: colors.primary }}>
        {name
          .split(/\s+/)
          .slice(0, 2)
          .map((p) => p[0])
          .join("")
          .toUpperCase()}
      </Copy>
    </View>
  );
}
function Photo({ name }: { name: string }) {
  const { value, setValue, notice } = useAccountResource<{
    jpeg: string | null;
  }>("/profile/avatar");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function upload(remove = false) {
    let temporaryUrl: string | undefined;
    setBusy(true);
    setError("");
    try {
      let body: FormData | undefined;
      if (!remove) {
        const result = await DocumentPicker.getDocumentAsync({
          type: ["image/jpeg", "image/png"],
          copyToCacheDirectory: true,
          base64: false,
        });
        if (result.canceled) return;
        const asset = result.assets[0];
        if (Platform.OS === "web" && asset.uri.startsWith("blob:"))
          temporaryUrl = asset.uri;
        if ((asset.size ?? 0) > 8 * 1024 * 1024)
          throw Error("Elige una imagen de hasta 8 MB.");
        body = new FormData();
        if (Platform.OS === "web")
          body.append(
            "photo",
            asset.file ?? (await (await fetch(asset.uri)).blob()),
            asset.name,
          );
        else
          body.append("photo", {
            uri: asset.uri,
            name: asset.name,
            type: asset.mimeType || "image/jpeg",
          } as unknown as Blob);
      }
      setValue(
        await request<{ jpeg: string | null }>("/profile/avatar", {
          method: remove ? "DELETE" : "PUT",
          body,
        }),
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo actualizar la foto.",
      );
    } finally {
      if (temporaryUrl) URL.revokeObjectURL(temporaryUrl);
      setBusy(false);
    }
  }
  return (
    <Card>
      <View style={styles.row}>
        <Avatar name={name} jpeg={value?.jpeg} />
        <View style={{ flex: 1 }}>
          <Copy kind="label">Foto privada</Copy>
          <Copy kind="small">Solo tú la ves. JPG o PNG de hasta 8 MB.</Copy>
        </View>
      </View>
      {notice ?? (
        <>
          <Button
            secondary
            icon="image"
            disabled={busy}
            label={value?.jpeg ? "Cambiar foto" : "Añadir foto"}
            onPress={() => void upload()}
          />
          {!!value?.jpeg && (
            <Button
              secondary
              disabled={busy}
              label="Quitar foto"
              onPress={() => void upload(true)}
            />
          )}
        </>
      )}
      {!!error && <Copy>{error}</Copy>}
    </Card>
  );
}

export function ProfileEditor() {
  const { username, data, refresh } = useLibrary();
  const { value, setValue, notice } = useAccountResource<{
    profile: Profile | null;
  }>("/profile");
  const [draft, setDraft] = useState<Profile>();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const profile = value?.profile ?? empty;
  const form = draft ?? profile;
  const fields = [
    ["firstName", "Nombre"],
    ["surname1", "Primer apellido"],
    ["surname2", "Segundo apellido (opcional)"],
  ] as const;
  const dirty = fields.some(([key]) => profile[key] !== form[key].trim());
  const person = data.people.find((p) => p.id === data.referencePersonId);
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const { firstName, surname1, surname2 } = form;
      const result = await request<{ profile: Profile }>("/profile", {
        method: "PUT",
        body: JSON.stringify({ firstName, surname1, surname2 }),
      });
      setValue(result);
      setDraft(undefined);
      setMessage("Perfil guardado.");
      await refresh().catch(() =>
        setMessage("Perfil guardado. Falta actualizar el árbol."),
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Photo name={fullName(profile) || username || "Mi perfil"} />
      {notice ?? (
        <Card>
          <Copy kind="heading">@{username}</Copy>
          {fields.map(([key, label]) => (
            <View key={key} style={{ gap: 5 }}>
              <Copy kind="label">{label}</Copy>
              <TextInput
                editable={!busy}
                accessibilityLabel={label}
                value={form[key]}
                style={styles.input}
                maxLength={80}
                onChangeText={(text) => {
                  setDraft({ ...form, [key]: text });
                  setMessage("");
                }}
              />
            </View>
          ))}
          {dirty && (
            <>
              <Copy kind="small">
                Guardar actualiza tu perfil. El nombre registrado en el árbol se
                conserva.
              </Copy>
              <Button
                label="Guardar perfil"
                disabled={
                  busy || !form.firstName.trim() || !form.surname1.trim()
                }
                onPress={() => void save()}
              />
            </>
          )}
          {!!message && <Copy accessibilityLiveRegion="polite">{message}</Copy>}
        </Card>
      )}
      <Card>
        <SettingsRow
          section="reference"
          icon="git-branch"
          detail={
            person?.name ?? "Elige una ficha para gestionar tu cumpleaños"
          }
          last
        />
        {person &&
          !!value?.profile &&
          normalizeName(fullName(profile)) !== normalizeName(person.name) && (
            <Copy kind="small">
              El nombre del perfil difiere del de la ficha. Comprueba que sea la
              tuya antes de editar el cumpleaños.
            </Copy>
          )}
      </Card>
      <VoiceProfile />
      {person && <Birthday key={person.id} personId={person.id} />}
    </>
  );
}
export function PersonPicker(props: {people?: Person[]; showKinship?: boolean} & (
  | { select: (p: Person) => void }
  | { renderResult: (person: Person, label: string) => React.ReactNode }
)) {
  const { data, index } = useLibrary();
  const [query, search] = useState(""),
    [limit, more] = useState(8);
  const term = normalizeName(query);
  const list = (props.people ?? data.people).filter((p) =>
    !term || normalizeName([p.name, ...p.aliases].join(" ")).includes(term) ||
    normalizeName(index.personOption(p.id, props.showKinship)).includes(term),
  );
  return (
    <>
      <TextInput
        accessibilityLabel="Buscar ficha"
        placeholder="Nombre o alias"
        style={styles.input}
        value={query}
        onChangeText={(t) => {
          search(t);
          more(8);
        }}
      />
      {list.slice(0, limit).map((p) => {
        const label = index.personOption(p.id, props.showKinship);
        return "renderResult" in props ? (
          <View key={p.id}>{props.renderResult(p, label)}</View>
        ) : (
          <Button secondary key={p.id} label={label} onPress={() => props.select(p)} />
        );
      })}
      {!list.length && <Copy kind="small">No hay coincidencias.</Copy>}
      {list.length > limit && (
        <Button secondary label="Ver más" onPress={() => more(limit + 8)} />
      )}
    </>
  );
}
export function ReferenceSettings() {
  const { data, refresh, syncState } = useLibrary();
  const { value } = useAccountResource<{ profile: Profile | null }>("/profile");
  const [selected, select] = useState<Person>();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const current = data.people.find((p) => p.id === data.referencePersonId);
  if (!data.people.length)
    return syncState === "ready" ? (
      <ReferencePerson />
    ) : (
      <Button
        secondary
        label="Actualizar árbol"
        onPress={() => void refresh().catch(() => {})}
      />
    );
  async function confirm() {
    if (!selected) return;
    setBusy(true);
    try {
      await request("/family/reference-person", {
        method: "PUT",
        body: JSON.stringify({ personId: selected.id }),
      });
      select(undefined);
      setMessage("Tu ficha se ha guardado.");
      await refresh().catch(() =>
        setMessage("Ficha guardada. Falta sincronizar el árbol."),
      );
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "No se pudo guardar la ficha.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Card>
        <Copy kind="heading">{current?.name ?? "Elige tu ficha"}</Copy>
        <Copy kind="small">
          Elige la ficha que te representa. Así podrás ver qué parentesco tiene
          cada persona contigo. Ver el árbol desde otro familiar no cambia tu ficha.
        </Copy>
        {!!current && (
          <Button
            secondary
            label="Abrir mi ficha"
            onPress={() =>
              router.push({
                pathname: "/person/[id]",
                params: { id: current.id },
              })
            }
          />
        )}
      </Card>
      <Card>
        {selected ? (
          <>
            <Copy kind="heading">{selected.name}</Copy>
            {!!value?.profile &&
              normalizeName(fullName(value.profile)) !==
                normalizeName(selected.name) && (
                <Copy>
                  Tu perfil figura como {fullName(value.profile)}. Los nombres
                  se conservarán por separado.
                </Copy>
              )}
            <Button
              secondary
              label="Revisar ficha"
              disabled={busy}
              onPress={() =>
                router.push({
                  pathname: "/person/[id]",
                  params: { id: selected.id },
                })
              }
            />
            <Button
              label="Esta es mi ficha"
              disabled={busy}
              onPress={() => void confirm()}
            />
            <Button
              secondary
              label="Cancelar"
              disabled={busy}
              onPress={() => select(undefined)}
            />
          </>
        ) : (
          <>
            <Copy kind="label">Seleccionar mi ficha</Copy>
            <PersonPicker
              select={(p) => {
                select(p);
                setMessage("");
              }}
            />
          </>
        )}
        {!!message && <Copy>{message}</Copy>}
      </Card>
    </>
  );
}

import { useState } from "react";
import { View } from "react-native";
import { Field as TextInput , Button, Card, Copy, styles } from "./ui";
import { request } from "../lib/api";
import { PersonPicker, useAccountResource } from "./PersonalSettings";
import { SettingsRow } from "./SettingsRow";
import { useLibrary } from "../state/LibraryProvider";
import type { Person } from "@raices/shared";
type LinkRequest = {
  id: string;
  senderUsername: string;
  recipientUsername: string;
  personName: string;
  relationship: string;
  status: string;
  incoming: boolean;
};
type Match = { id: string; name: string; username: string };
export function FindRelative({
  personId,
  name,
  expanded = false,
}: {
  personId: string;
  name: string;
  expanded?: boolean;
}) {
  const [open, setOpen] = useState(expanded);
  const [query, setQuery] = useState(name);
  const [relationship, setRelationship] = useState("");
  const [matches, setMatches] = useState<Match[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <Copy kind="heading">Conectar con su cuenta</Copy>
      <Copy kind="small">
        Busca por nombre completo o nombre de usuario. Comprueba el usuario con
        tu familiar antes de enviar una solicitud. Verá tu usuario, el nombre de
        la ficha y el parentesco indicado.
      </Copy>
      <Button
        secondary
        label={open ? "Cerrar búsqueda" : "Buscar cuenta"}
        onPress={() => setOpen(!open)}
      />
      {open && (
        <>
          <TextInput
            accessibilityLabel="Nombre completo o usuario"
            placeholder="Nombre completo o usuario"
            style={styles.input}
            value={query}
            onChangeText={setQuery}
          />
          <TextInput
            accessibilityLabel="Parentesco contigo"
            placeholder="Parentesco contigo (por ejemplo, hermano)"
            style={styles.input}
            value={relationship}
            onChangeText={setRelationship}
            maxLength={80}
          />
          <Button
            label="Buscar"
            disabled={busy || query.trim().length < 3}
            onPress={() =>
              void (async () => {
                setBusy(true);
                setMessage("");
                try {
                  const result = await request<{ matches: Match[] }>(
                    `/account-search?q=${encodeURIComponent(query.trim())}`,
                  );
                  setMatches(result.matches);
                  if (!result.matches.length)
                    setMessage(
                      "No hay cuentas visibles con ese nombre exacto o usuario.",
                    );
                } catch (e) {
                  setMessage(
                    e instanceof Error ? e.message : "No se pudo buscar",
                  );
                } finally {
                  setBusy(false);
                }
              })()
            }
          />
          {matches.map((match) => (
            <View key={match.id} style={{ gap: 6 }}>
              <Copy>{match.name}</Copy>
              <Copy kind="small">@{match.username}</Copy>
              <Button
                secondary
                label={`Solicitar a @${match.username}`}
                disabled={busy || !relationship.trim()}
                onPress={() =>
                  void (async () => {
                    setBusy(true);
                    setMessage("");
                    try {
                      await request("/family-links", {
                        method: "POST",
                        body: JSON.stringify({
                          recipientId: match.id,
                          personId,
                          relationship,
                        }),
                      });
                      setMessage(
                        "Solicitud enviada con el nombre de la ficha y el parentesco indicado.",
                      );
                      setMatches([]);
                    } catch (e) {
                      setMessage(
                        e instanceof Error ? e.message : "No se pudo enviar",
                      );
                    } finally {
                      setBusy(false);
                    }
                  })()
                }
              />
            </View>
          ))}
        </>
      )}
      {!!message && <Copy kind="small">{message}</Copy>}
    </Card>
  );
}

function ConnectionMenu() {
  const { value } = useAccountResource<{ requests: LinkRequest[] }>(
    "/family-links",
  );
  const pending = value?.requests?.filter(
    (r) => r.incoming && r.status === "pending",
  ).length;
  return (
    <Card style={{ paddingVertical: 4, gap: 0 }}>
      <SettingsRow
        section="requests"
        icon="inbox"
        detail={pending ? pending + " por responder" : undefined}
      />
      <SettingsRow section="find" icon="user-plus" />
      <SettingsRow section="shared" icon="git-branch" last />
    </Card>
  );
}
export function Connections() {
  const { value, notice } = useAccountResource<{ accounts: string[] }>(
    "/family-links/network",
  );
  return (
    <>
      <ConnectionMenu />
      <Card>
        <Copy kind="heading">Quién puede ver mis fichas compartidas</Copy>
        <Copy kind="small">
          Incluye conexiones directas y las que pasan por otros familiares. Las
          nuevas conexiones también verán las fichas que decidas compartir.
        </Copy>
        {notice ??
          (value?.accounts?.length ? (
            value.accounts.map((u) => <Copy key={u}>@{u}</Copy>)
          ) : (
            <Copy>Todavía no hay cuentas conectadas.</Copy>
          ))}
        <SettingsRow
          section="privacy"
          icon="shield"
          detail="Revisar las fichas que comparto"
          last
        />
      </Card>
    </>
  );
}
export function SearchFamily() {
  const { data } = useLibrary();
  const [chosen, setChosen] = useState<Person>();
  return chosen ? (
    <>
      <Button
        secondary
        label="Elegir otra ficha"
        onPress={() => setChosen(undefined)}
      />
      <Copy kind="heading">{chosen.name}</Copy>
      <FindRelative
        key={chosen.id}
        expanded
        personId={chosen.id}
        name={chosen.name}
      />
    </>
  ) : (
    <Card>
      <Copy kind="label">Elige a quién quieres conectar</Copy>
      <Copy kind="small">
        Selecciona la ficha de tu familiar y busca su cuenta de Origins. Para
        enviar solicitudes debes completar tu perfil.
      </Copy>
      {data.people.length ? (
        <PersonPicker select={setChosen} />
      ) : (
        <Copy>Primero añade a tu familiar al árbol.</Copy>
      )}
      <SettingsRow section="profile" icon="user" last />
    </Card>
  );
}
export function Requests() {
  const { value, notice, reload } = useAccountResource<{
    requests: LinkRequest[];
  }>("/family-links");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function decide(
    r: LinkRequest,
    decision: "accepted" | "rejected" | "revoked",
  ) {
    setBusy(true);
    setMessage("");
    const cancel = decision === "revoked";
    try {
      await request(
        "/family-links/" + r.id + (cancel ? "/revoke" : "/respond"),
        {
          method: "POST",
          body: JSON.stringify(cancel ? { status: r.status } : { decision }),
        },
      );
      setConfirm("");
      reload();
      setMessage("Solicitud actualizada.");
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "No se pudo actualizar la solicitud.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Copy kind="small">
        Al aceptar, ambas familias podrán ver los nombres, alias y parentescos
        de las fichas compartidas en la red. Los audios y documentos siguen
        siendo privados.
      </Copy>
      {!!message && <Copy>{message}</Copy>}
      {notice ??
        (!value?.requests?.length ? (
          <Copy>No hay solicitudes.</Copy>
        ) : (
          value.requests.map((r) => (
            <Card key={r.id}>
              <Copy kind="heading">
                @{r.incoming ? r.senderUsername : r.recipientUsername}
              </Copy>
              <Copy>
                {r.personName} · {r.relationship}
              </Copy>
              <Copy kind="small">
                {r.incoming ? "Recibida" : "Enviada"} ·{" "}
                {r.status === "accepted"
                  ? "Conectados"
                  : r.status === "pending"
                    ? "Pendiente"
                    : r.status === "rejected"
                      ? "Rechazada"
                      : "Retirada"}
              </Copy>
              {r.incoming && r.status === "pending" && (
                <>
                  <Button
                    disabled={busy}
                    label="Aceptar solicitud"
                    onPress={() => void decide(r, "accepted")}
                  />
                  <Button
                    secondary
                    disabled={busy}
                    label="Rechazar"
                    onPress={() => void decide(r, "rejected")}
                  />
                </>
              )}
              {((!r.incoming && r.status === "pending") ||
                r.status === "accepted") &&
                (confirm === r.id ? (
                  <>
                    {r.status === "accepted" && (
                      <Copy kind="small">
                        Si existe otra conexión a través de familiares, esta
                        cuenta aún podría ver tus fichas compartidas. Puedes
                        retirarlas en Privacidad y permisos.
                      </Copy>
                    )}
                    <Button
                      disabled={busy}
                      label="Confirmar retirada"
                      onPress={() => void decide(r, "revoked")}
                    />
                    <Button
                      disabled={busy}
                      secondary
                      label="Cancelar"
                      onPress={() => setConfirm("")}
                    />
                  </>
                ) : (
                  <Button
                    disabled={busy}
                    secondary
                    label={
                      r.status === "pending"
                        ? "Cancelar solicitud"
                        : "Desconectar cuenta"
                    }
                    onPress={() => setConfirm(r.id)}
                  />
                ))}
            </Card>
          ))
        ))}
    </>
  );
}

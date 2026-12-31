import {useDevice} from "../../state/DevicePreferences";
import {MediaAccess} from "../../components/MediaAccess";
import {Clip} from "../../components/Clip";
import {SourceContrast} from "../../components/SourceContrast";
import {CorrectionEditor,History,EvidencePanel,PreviewCorrection} from "../../components/Corrections";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Field as TextInput ,
  Badge,
  Button,
  Card,
  Copy,
  Icon,
  Screen,
  colors,
  styles,
} from "../../components/ui";
import { router, useLocalSearchParams } from "expo-router";
import {
  certaintyLabels,
  formatTime,

} from "@raices/shared";
import { AudioPlayer } from "../../components/AudioPlayer";
import { useLibrary } from "../../state/LibraryProvider";
import { request } from "../../lib/api";
import { shareAudio } from "../../lib/audio-files";
import { MemoryReview, VoiceEditor } from "../../components/ConversationReview";
import { speakerContext, voiceMap } from "../../lib/speaker-review";
import {IdentityReview} from "../../components/IdentityReview";
function ClaimAction({
  label,
  icon,
  onPress,
  disabled = false,
}: {
  label: string;
  icon: "edit-3" | "check";
  onPress: () => void;
  disabled?: boolean;
}) {
  const {palette}=useDevice();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 22,
        backgroundColor: palette.soft,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        opacity: disabled ? 0.55 : pressed ? 0.7 : 1,
      })}
    >
      <Icon name={icon} size={16} color={colors.primary} />
      <Copy kind="small" style={{ color: colors.primary, fontSize: 13 }}>
        {label}
      </Copy>
    </Pressable>
  );
}
export default function Memory() {
  const {palette}=useDevice();
  const { id, segment } = useLocalSearchParams<{ id: string; segment?: string }>();

  const lib = useLibrary();
  const c = lib.data.conversations.find((c) => c.id === id);
  const [tab, setTab] = useState("summary"),
    [seek, setSeek] = useState<{ time: number; nonce: number }>(),
    [deleting, setDeleting] = useState(false),
    [editing, setEditing] = useState(false),
    [title, setTitle] = useState(""),
    [titleChanged, setTitleChanged] = useState(false),
    [correcting, setCorrecting] = useState(false),
    [editingClaim, setEditingClaim] = useState<{id:string;quote:string;statement:string} | null>(null),
    [claimText, setClaimText] = useState(""),
    [quoteText, setQuoteText] = useState("");
  const [editVoice,setEditVoice]=useState<string>();
  const assignments = c ? voiceMap(c) : new Map<string,string>();
  const voices = [...new Set(c?.segments.flatMap(s => s.speaker ? [s.speaker] : []))];
  const source = c?.segments.find(s => s.id === segment);
  if (!c)
    return (
      <Screen back>
        <Copy>No se encuentra el recuerdo.</Copy>
      </Screen>
    );
  const playable = !lib.recording && c.audioAvailable!==false;
  const highlights = c.highlights ?? c.bookmarks.map(start=>({start,title:"Momento marcado",marked:true}));
  return (
    <Screen back title="Un recuerdo">
      <View style={{ gap: 8 }}>
        <Copy kind="title">{c.title}</Copy>
      <Copy kind="small">
        {new Date(c.createdAt).toLocaleDateString("es-ES", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })}{" "}
        · {new Date(c.createdAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}
        {" · "}{c.duration ? `Duración: ${formatTime(c.duration)}` : "Audio importado"}
      </Copy>
      </View>
      {source && <Card>
        <Copy kind="small">{speakerContext(source, assignments, lib.data.people)}</Copy>
        <Copy>{source.originalText ?? source.text}</Copy>
        {source.originalText != null && <Copy kind="small">Versión corregida · {source.text}</Copy>}
        {playable && <Button secondary label={`Escuchar desde ${formatTime(source.start)}`} onPress={() => setSeek({ time: source.start, nonce: Date.now() })} />}
      </Card>}
      {c.audioAvailable===false ? <Copy kind="small">Solo transcripción · Audio no disponible</Copy> : lib.recording ? <Copy kind="small">Podrás escuchar el audio cuando termine la grabación.</Copy> : <AudioPlayer conversation={c} seek={seek} />}
      <MediaAccess key={c.id+"-"+c.media?.revision} item={c}/>
      {source&&playable&&c.media?.policy==="include"&&<Clip key={source.id+"-"+c.media.revision} id={c.id} segment={source}/>}
      <View style={styles.row}>
        {[
          ["summary", "Resumen"],
          ["transcript", "Transcripción"],
        ].map(([key, label]) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === key }}
            onPress={() => setTab(key)}
            style={{
              flex: 1,
              paddingVertical:12,paddingHorizontal:5,minHeight:48,
              borderRadius: 12,
              backgroundColor: tab === key ? colors.primary : palette.soft,
              alignItems: "center",
            }}
          >
            <Copy
              kind="label"
              style={{ color: tab === key ? "white" : colors.primary }}
            >
              {label}
            </Copy>
          </Pressable>
        ))}
      </View>
      {c.status !== "ready" && (
        <Card>
          <Badge warm={c.status === "failed"}>
            {c.status === "local"
              ? "Conservado en tu dispositivo"
              : c.status === "queued"
                ? "En cola"
                : c.status === "failed"
                  ? c.canRetry===false ? "Sin transcripción" : "Procesamiento pendiente de reintento"
                  : "Procesando"}
          </Badge>
          <Copy>
            {c.error ||
              "La transcripción y los acontecimientos aparecerán aquí cuando termine el procesamiento con IA."}
          </Copy>
          {c.canRetry!==false && ["local", "failed"].includes(c.status) && (
            <Button
              label={
                c.status === "local"
                  ? "Enviar para procesar con IA"
                  : "Reintentar procesamiento"
              }
              icon="upload-cloud"
              onPress={() => void lib.run(() => lib.retry(c))}
            />
          )}
        </Card>
      )}
      {tab === "summary" ? (
        <>
          <Copy style={{ color: colors.muted }}>
            {c.summary || "Todavía no hay un resumen disponible."}
          </Copy>
          {highlights.length > 0 && (
            <View style={{gap:10}}>
              <Copy kind="heading">Momentos destacados</Copy>
              {highlights.map(({start,title,marked},i)=>{
                const label = formatTime(start) + " · " + title;
                return !playable || c.demo ? (
                  <Copy key={i}>{label}</Copy>
                ) : (
                  <Button key={i} secondary icon={marked?"bookmark":"play-circle"}
                    label={label} onPress={()=>setSeek({time:start,nonce:Date.now()})}/>
                );
              })}
            </View>
          )}
          <SourceContrast conversation={c}/>
          {!c.demo&&c.status!=="local"&&<MemoryReview c={c} seek={time=>setSeek({time,nonce:Date.now()})}/>}
          {!!c.pendingPeople?.length && <Card>
            <Copy kind="heading">Personas por identificar</Copy>
            <Copy kind="small">Comprueba las citas de este recuerdo. Estos nombres y sus vínculos no se añaden al árbol hasta que los identifiques.</Copy>
            {c.pendingPeople.map((person) => <View key={person.id} style={{ gap: 8 }}>
              <Badge warm>Por confirmar</Badge>
              <Copy>¿A quién se refiere «{person.name}»?</Copy>
              {c.claims.filter(cl=>cl.personId===person.id||c.pendingLinks?.some(r=>r.claimId===cl.id&&(r.fromId===person.id||r.toId===person.id))).slice(0,2).map(cl=><Copy kind="small" key={cl.id}>“{cl.originalQuote??cl.quote}”</Copy>)}
              <IdentityReview person={person} links={c.pendingLinks??[]} link={targetId=>void lib.run(async()=>{
                await request(`/conversations/${c.id}/pending-people/${person.id}/resolve`,{method:"POST",body:JSON.stringify({action:"existing",targetId})});
                await lib.refresh();
              })} create={()=>void lib.run(async()=>{
                await request(`/conversations/${c.id}/pending-people/${person.id}/resolve`,{method:"POST",body:JSON.stringify({action:"new"})});
                await lib.refresh();
              })}/>
            </View>)}
          </Card>}
          {c.events.length > 0 && (
            <Copy kind="heading">Momentos que quedan</Copy>
          )}
          {c.events.map((e) => {
            const claim = c.claims.find((cl) => e.claimIds.includes(cl.id));
            const segment = c.segments.find((s) => s.id === claim?.segmentId);
            return (
              <Card key={e.id}>
                <View style={[styles.row, { justifyContent: "space-between" }]}>
                  <Badge>
                    {e.year
                      ? `${e.year}${e.certainty === "approximate" || e.certainty === "inferred" ? " aprox." : ""}`
                      : "Fecha por conocer"}
                  </Badge>
                  <Icon name="map-pin" size={18} />
                </View>
                <Copy kind="heading">{e.description}</Copy>
                {Boolean(e.place) && <Copy kind="small">{e.place}</Copy>}
                <Badge warm={e.certainty !== "confirmed"}>
                  {certaintyLabels[e.certainty]}
                </Badge>
                {claim && (
                  <>
                    <View style={styles.divider} />
                    <Copy
                      style={{ fontFamily: "NewsreaderItalic", fontSize: 21 }}
                    >
                      “{claim.quote}”
                    </Copy>
                    <Copy kind="small">
                      Fuente: esta conversación ·{" "}
                      {segment ? speakerContext(segment, assignments, lib.data.people) : "Hablante sin identificar"} ·{" "}
                      {formatTime(segment?.start || 0)}
                    </Copy>
                    {segment && playable && (
                      <Button
                        secondary
                        label={`Escuchar en ${formatTime(segment.start)}`}
                        icon="play"
                        disabled={c.demo}
                        onPress={() =>
                          setSeek({ time: segment.start, nonce: Date.now() })
                        }
                      />
                    )}{" "}
                    {!c.demo && (
                      <Button
                        secondary
                        label={
                          claim.certainty === "confirmed"
                            ? "Afirmación confirmada"
                            : "Confirmar esta afirmación"
                        }
                        icon="check"
                        disabled={claim.certainty === "confirmed"}
                        onPress={() =>
                          void lib.run(async () => {
                            await request(`/claims/${claim.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({ certainty: "confirmed" }),
                            });
                            await lib.refresh();
                          })
                        }
                      />
                    )}
                  </>
                )}
              </Card>
            );
          })}
          {c.claims.length > 0 && (
            <>
              <Copy kind="heading">Lo que nos contaron</Copy>
              {c.claims.map((cl) => (
                <Card key={cl.id}>
                  {editingClaim?.id === cl.id ? (
                    <>
                      <Copy kind="label">Dato interpretado</Copy>
                      <TextInput
                        accessibilityLabel="Dato interpretado"
                        style={styles.input}
                        value={claimText}
                        onChangeText={setClaimText}
                        multiline
                        maxLength={2000}
                      />
                      <Copy kind="small">
                        El dato que se ha extraído del recuerdo.
                      </Copy>
                      <Copy kind="label">Cita de la transcripción</Copy>
                      <TextInput
                        accessibilityLabel="Cita de la transcripción"
                        style={styles.input}
                        value={quoteText}
                        onChangeText={setQuoteText}
                        multiline
                        maxLength={2000}
                      />
                      <Copy kind="small">
                        Edita la cita directamente si la transcripción contiene
                        un error. Se actualizará ese fragmento de la
                        transcripción. El audio no cambia.
                      </Copy>
                      <PreviewCorrection input={{action:"claim",id:cl.id,quote:quoteText,statement:claimText,previousQuote:editingClaim.quote,previousStatement:editingClaim.statement}} disabled={!quoteText.trim()||!claimText.trim()} close={()=>setEditingClaim(null)}/>
                    </>
                  ) : (
                    <>
                      <Copy kind="small">Dato interpretado</Copy>
                      <Copy>{cl.statement}</Copy>
                      {cl.blockReason&&<Copy kind="small">Vínculo bloqueado en la extracción · {cl.blockReason}</Copy>}
                      {!c.demo&&<EvidencePanel info={cl.evidence} id={cl.id}/>}
                      <Badge warm={cl.certainty !== "confirmed"}>
                        {certaintyLabels[cl.certainty]}
                      </Badge>
                      <Copy kind="small">
                        Cita de la transcripción: “{cl.quote}”
                      </Copy>
                      {cl.originalQuote && <Copy kind="small">Cita conservada · “{cl.originalQuote}”</Copy>}
                      {cl.originalStatement && <Copy kind="small">Interpretación anterior a las correcciones · {cl.originalStatement}</Copy>}
                      {!c.demo && (
                        <View
                          style={{
                            flexDirection: "row",
                            flexWrap: "wrap",
                            gap: 8,
                          }}
                        >
                          <ClaimAction
                            label="Editar textos"
                            icon="edit-3"
                            onPress={() => {

                              setClaimText(cl.statement);
                              setQuoteText(cl.quote);
                              setEditingClaim(cl);
                            }}
                          />
                          <ClaimAction
                            label={
                              cl.certainty === "confirmed"
                                ? "Dato confirmado"
                                : "Confirmar dato"
                            }
                            icon="check"
                            disabled={cl.certainty === "confirmed"}
                            onPress={() =>
                              void lib.run(async () => {
                                await request(`/claims/${cl.id}`, {
                                  method: "PATCH",
                                  body: JSON.stringify({
                                    certainty: "confirmed",
                                  }),
                                });
                                await lib.refresh();
                              })
                            }
                          />
                        </View>
                      )}
                    </>
                  )}
                </Card>
              ))}
            </>
          )}
        </>
      ) : (
        <>
          {!c.demo && !!voices.length && !!lib.data.people.length && <>
            <Copy kind="heading">¿Quién habla?</Copy>
            <Copy kind="small">Elige una persona y revisa los cambios antes de confirmar. Puedes cambiarla o quitarla. La lectura de los parentescos es orientativa y no modifica el árbol.</Copy>
            {voices.map(label => <VoiceEditor key={c.id+label} c={c} label={label}/>)}
          </>}
          {c.segments.length ? (
            c.segments.map((s) => (
              <View key={s.id} style={{gap:8}}>
              <Pressable
                key={s.id}
                disabled={!playable}
                accessibilityRole="button"
                onPress={() =>
                  !c.demo && setSeek({ time: s.start, nonce: Date.now() })
                }
              >
                <Card style={{borderLeftWidth:3,borderLeftColor:palette.primary}}>
                  <Copy kind="label" style={{ color: colors.primary }}>
                    {formatTime(s.start)} ·{" "}
                    {speakerContext(s, assignments, lib.data.people)}
                  </Copy>
                  <Copy>{s.text}</Copy>
                  {s.originalText != null && <Copy kind="small">{s.origin === "baseline" ? "Texto conservado al migrar" : "Transcripción inicial"} · {s.originalText}</Copy>}
                </Card>
              </Pressable>
              {playable&&c.media?.policy==="include"&&s.id!==source?.id&&<Clip key={s.id+"-"+c.media.revision} id={c.id} segment={s}/>}
              {!c.demo&&<Button secondary label={editVoice===s.id?"Cerrar edición de voz":"Corregir voz de este fragmento"} onPress={()=>setEditVoice(editVoice===s.id?undefined:s.id)}/>}
              {editVoice===s.id&&<VoiceEditor c={c} label={formatTime(s.start)} segment={s}/>}
              </View>
            ))
          ) : (
            <Copy style={{ color: colors.muted }}>
              La transcripción aún no está disponible.
            </Copy>
          )}
        </>
      )}
      {playable && !!c.assistantRanges?.length && <Card>
        <Copy kind="heading">Consultas de voz · Revisar audio</Copy>
        <Copy kind="small">Los fragmentos que coinciden con estas intervenciones se omiten de la transcripción y del análisis. Escucha el original para revisar las voces superpuestas.</Copy>
        {c.assistantRanges.map((range,index)=><Pressable key={index} accessibilityRole="button" onPress={()=>setSeek({time:range.start,nonce:Date.now()})}>
          <Copy kind="label">{formatTime(range.start)} – {formatTime(range.end)} · {range.kind==="question"?"Pregunta":"Respuesta del asistente"}</Copy>
        </Pressable>)}
      </Card>}
      {!c.demo && (
        <>
          {c.status === "ready" && (
            <>
              <Button
                secondary
                label="Corregir texto o dato"
                icon="edit-3"
                onPress={() => setCorrecting(!correcting)}
              />
              {correcting && <CorrectionEditor c={c} segment={source?.id} close={()=>setCorrecting(false)}/>}
            </>
          )}
          <History/>
          <Button
            secondary
            label="Cambiar título"
            icon="edit-3"
            onPress={() => {
              setTitle(c.title);
              setTitleChanged(false);
              setEditing(!editing);
            }}
          />
          {editing && (
            <Card>
              <TextInput
                accessibilityLabel="Nuevo título"
                style={styles.input}
                value={title}
                onChangeText={setTitle}
                maxLength={180}
              />
              <Button
                label="Guardar título"
                onPress={() =>
                  void lib.run(async () => {
                    await lib.rename(c.id, title);
                    setEditing(false);
                    setTitleChanged(true);
                  })
                }
                disabled={!title.trim()}
              />
            </Card>
          )}
          {titleChanged && <Copy kind="small" style={{ color: colors.primary }}>Título cambiado</Copy>}
          {Boolean(c.audioUri) && c.media?.policy!=="exclude" && (
            <Button
              secondary
              label="Exportar audio original"
              icon="download"
              onPress={() => void lib.run(async () => {if(c.status!=="local")await request("/media/audio/"+c.id+"/export");await shareAudio(c.audioUri!)})}
            />
          )}
          <Button
            secondary
            label="Eliminar este recuerdo"
            icon="trash-2"
            onPress={() => setDeleting(!deleting)}
          />
          {deleting && (
            <Card style={{ backgroundColor: "#fff0e8" }}>
              <Copy>
                Se eliminarán el audio y los datos extraídos de esta
                conversación.
              </Copy>
              <Button
                label="Confirmar eliminación"
                icon="trash-2"
                onPress={() =>
                  void lib.run(async () => {
                    await lib.remove(c.id);
                    router.replace("/memories");
                  })
                }
              />
              <Button
                secondary
                label="Conservar recuerdo"
                onPress={() => setDeleting(false)}
              />
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}

import {useDevice} from "../../state/DevicePreferences";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Field as TextInput , Badge, Card, Copy, Icon, Screen, colors, styles } from "../../components/ui";
import { router } from "expo-router";
import { useLibrary } from "../../state/LibraryProvider";

import { answerQuestions } from "../../lib/archive-answer";
import { formatTime } from "@raices/shared";

export default function Archive() {
  const {palette}=useDevice();
  const { data } = useLibrary();
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const hasQuery = normalizedQuery.length > 0;
  const matches = data.people.filter((person) => `${person.name} ${person.aliases.join(" ")}`.toLowerCase().includes(normalizedQuery));
  const [question, setQuestion] = useState("");
  const [draft, setDraft] = useState("");
  const [picked,setPicked]=useState<Record<number,string>>({});
  const answers = useMemo(() => answerQuestions(data, question,picked), [data, question,picked]);
  const testimonies=answers.filter(a=>a.testimony).length;
  const [limit, setLimit] = useState(6);
  const ask = (value: string) => { setLimit(6); setPicked({}); setDraft(value); setQuestion(value.trim()); };
  return (
    <Screen>
      <Badge warm>▤ MEMORIA VIVA Y CONTRASTADA</Badge>
      <Copy kind="title">Consultar al Archivo Familiar</Copy>
      <Copy style={{ color: colors.muted }}>Pregunta por anécdotas, fechas y personas. Las respuestas se apoyan sólo en el archivo guardado.</Copy>
      <View style={{ gap: 9 }}>
        <Copy kind="label">Sugerencias para explorar</Copy>
        {["¿Qué sabemos de nuestra familia?", "¿Qué historias siguen sin comprobar?", "¿Qué documentos tenemos?"] .map((suggestion) => (
          <Pressable accessibilityRole="button" key={suggestion} onPress={() => ask(suggestion)} style={{ backgroundColor: palette.soft, padding: 14, borderRadius: 22 }}>
            <Copy>♡ {suggestion}</Copy>
          </Pressable>
        ))}
      </View>
      {question ? (
        <>
          <View style={{ alignSelf: "flex-end", maxWidth: "88%", backgroundColor: colors.primary, padding: 16, borderRadius: 18 }}><Copy style={{ color: "white" }}>{question}</Copy></View>
          <Card style={{ backgroundColor: "#e8f0e9", borderWidth: 0 }}>
            <View style={styles.row}><View style={styles.logo}><Icon name="zap" /></View><Copy kind="label">Archivo Origins</Copy></View>
            <Copy kind="small" style={{ color: colors.terra }}>SEGÚN LOS RECUERDOS GUARDADOS</Copy>
            {answers.map(({text, sources,choices,versions}, index) => <View key={index} style={{ gap: 8 }}>
            <Copy>{text}</Copy>
            {choices?.map(person=><Pressable accessibilityRole="button" key={person.id} style={{padding:12,backgroundColor:palette.card,borderRadius:12}} onPress={()=>setPicked(prev=>({...prev,[index]:person.id}))}><Copy>{[person.name,...person.aliases].join(" · ")}</Copy></Pressable>)}
            {picked[index]&&<Pressable accessibilityRole="button" onPress={()=>setPicked(prev=>({...prev,[index]:""}))}><Copy kind="label">Elegir otra persona</Copy></Pressable>}
            {sources.slice(0, limit).map((source, i) => (
              <Pressable key={i} accessibilityRole="button" onPress={() => source.document
                ? router.push({ pathname: "/document/[id]", params: { id: source.id, citation: source.citation } })
                : router.push({ pathname: "/memory/[id]", params: { id: source.id, segment: source.segment } })} style={{ gap: 6, paddingVertical: 8, minHeight: 44 }}>
                {versions?.filter(v=>v.sources.includes(source)).map(v=><Copy key={v.text} kind="label">{v.text}</Copy>)}
                <Copy>«{source.quote}»</Copy>
                {source.document && source.citation && <Badge warm={!source.confirmed}>{source.confirmed ? "Documento confirmado" : "Documento pendiente"}</Badge>}
                {source.baseline && <Copy kind="small">Versión conservada al migrar</Copy>}
                {source.revised && <Copy kind="small">{source.correctedQuote ? "Versión corregida · «"+source.correctedQuote+"»" : "Existe una corrección posterior"}</Copy>}
                {source.qualified && <Badge warm>Requiere revisión</Badge>}
                {source.disputed && <Badge warm>En contradicción</Badge>}
                <Copy kind="label" style={{ color: colors.primary }}>{[source.title, source.speaker, source.start != null && formatTime(source.start)].filter(Boolean).join(" · ")} →</Copy>
              </Pressable>
            ))}
            {sources.length > limit && <Pressable accessibilityRole="button" onPress={() => setLimit(limit + 6)}><Copy kind="label">Ver más fuentes</Copy></Pressable>}
            </View>)}
            {testimonies ? <Copy kind="small">{testimonies} de {answers.length} respuestas con testimonio explícito. Queda por comprobar si hay documentos independientes que respalden cada dato.</Copy> : <Copy kind="small">Esta respuesta no completa huecos ni convierte testimonios en hechos documentados.</Copy>}
          </Card>
        </>
      ) : (
        <Card style={{ backgroundColor: "#e8f0e9", borderWidth: 0 }}>
          <Copy kind="heading">Un archivo que crece contigo</Copy>
          <Copy>Pregunta por una persona o un lugar para consultar las fuentes disponibles.</Copy>
        </Card>
      )}
      <View style={[styles.row, { backgroundColor: palette.card, borderRadius: 28, padding: 8, borderWidth: 1, borderColor: palette.line }]}>
        <TextInput accessibilityLabel="Pregunta al Archivo IA" value={draft} onChangeText={value => { setDraft(value); setQuestion(""); }} onSubmitEditing={() => ask(draft)} placeholder="Escribe tu pregunta…" placeholderTextColor={colors.muted} style={[styles.input, { flex: 1, minWidth: 0, borderWidth: 0, paddingVertical: 8 }]} />
        <Pressable accessibilityRole="button" accessibilityLabel="Enviar pregunta" onPress={() => ask(draft)} style={{ width: 46, height: 46, borderRadius: 24, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" }}><Icon name="arrow-up" color="white" /></Pressable>
      </View>
      <TextInput
        accessibilityLabel="Buscar persona"
        placeholder="Buscar un nombre o parentesco…"
        value={query}
        onChangeText={setQuery}
        style={styles.input}
      />
      {hasQuery &&
        matches.map((person) => (
          <Pressable
            key={person.id}
            accessibilityRole="button"
            onPress={() => openPerson(person.id)}
          >
            <Card>
              <View style={styles.row}>
                <View
                  style={{
                    width: 54,
                    height: 54,
                    borderRadius: 28,
                    backgroundColor: palette.mint,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Copy kind="heading" style={{ color: colors.primary }}>
                    {initials(person.name)}
                  </Copy>
                </View>
                <View style={{ flex: 1 }}>
                  <Copy kind="heading">{person.name}</Copy>
                  <Copy kind="small">
                    {person.aliases.join(" · ") ||
                      "Mencionado en tus recuerdos"}
                  </Copy>
                </View>
                <Icon name="chevron-right" />
              </View>
              {person.candidateIds.length > 0 && (
                <Badge warm>Identidad pendiente de revisar</Badge>
              )}
            </Card>
          </Pressable>
        ))}
      {hasQuery && !matches.length && (
        <Copy style={{ color: colors.muted }}>
          No encontramos a nadie con ese nombre o parentesco.
        </Copy>
      )}
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/relic" as never)}
        style={{
          padding: 16,
          backgroundColor: "#fff2e7",
          borderRadius: 22,
        }}
      >
        <View style={styles.row}>
          <Icon name="camera" color={colors.terra} />
          <View style={{ flex: 1 }}>
            <Copy kind="label">Añadir documento u objeto</Copy>
            <Copy kind="small">
              Una carta, fotografía o reliquia también puede abrir una historia.
            </Copy>
          </View>
          <Icon name="chevron-right" />
        </View>
      </Pressable>
      {!!data.documents?.length && (
        <View style={{ gap: 8 }}>
          <Copy kind="heading">Documentos familiares</Copy>
          {data.documents.map((doc) => (
            <Pressable
              key={doc.id}
              onPress={() =>
                router.push({
                  pathname: "/document/[id]",
                  params: { id: doc.id },
                } as never)
              }
            >
              <Card>
                <Copy kind="label">{doc.title}</Copy>
                <Copy kind="small">
                  {doc.status === "ready"
                    ? `${doc.personIds.length} personas · ${doc.relationships.length} relaciones`
                    : doc.status === "failed"
                      ? "Análisis fallido · toca para reintentar"
                      : "Procesando documento…"}
                </Copy>
              </Card>
            </Pressable>
          ))}
        </View>
      )}

    </Screen>
  );
}

function openPerson(id: string) {
  router.push({ pathname: "/person/[id]", params: { id } });
}

function initials(name: string) {
  return name
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0])
    .join("");
}

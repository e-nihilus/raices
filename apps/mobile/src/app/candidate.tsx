import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Badge, Button, Card, Copy, Icon, Screen, colors, styles } from "../components/ui";
import { useLibrary } from "../state/LibraryProvider";

export default function Candidate() {
  const { personId, candidateId } = useLocalSearchParams<{ personId: string; candidateId: string }>();
  const lib = useLibrary();
  const person = lib.index.people.get(personId);
  const candidate = lib.index.people.get(candidateId);
  if (!person || !candidate) return <Screen back><Copy>No se encuentra esta posible coincidencia.</Copy></Screen>;
  const match=person.matches?.find(m=>m.id===candidateId);
  return (
    <Screen back title="Posible coincidencia">
      <Badge warm>Sin confirmar</Badge>
      <Copy kind="title">¿{person.name} y {candidate.name} son la misma persona?</Copy>
      <Copy style={{ color: colors.muted }}>Origins mantiene las dos fichas separadas hasta que confirmes que quieres unirlas.</Copy>
      <Card tone="warning" style={{ borderWidth: 0 }}>
        <View style={styles.row}><Icon name="alert-circle" color={colors.warning} /><Copy kind="label" style={{ flex: 1 }}>Comprueba si es la misma persona</Copy></View>
        <Copy kind="small">Compara los datos con tu familia o con un documento. Si tienes dudas, deja la revisión pendiente.</Copy>
      </Card>
      <Card tone="success" style={{ borderWidth: 0 }}>
        <Copy kind="heading">Motivo de la comparación</Copy>
        <Copy>{match?.reason??"No hay detalles disponibles sobre la coincidencia."}</Copy>
        {match?.conflicts?.map(w=><Copy key={w}>Conflicto · {w}</Copy>)}
      </Card>
      <Card tone="warning" style={{ borderWidth: 0 }}>
        <Copy kind="heading">Por verificar con la familia</Copy>
        <Copy>• Segundo apellido o nombre completo</Copy>
        <Copy>• Fecha y localidad de nacimiento</Copy>
        <Copy>• Padres, pareja o hermanos</Copy>
      </Card>
      {!lib.demo && (
        <Button
          label="Preparar pregunta"
          icon="help-circle"
          onPress={() => router.push({ pathname: "/questions", params: { personId, candidateId } })}
        />
      )}
      <Button label="Dejar pendiente" icon="bookmark" onPress={() => router.back()} />
      {lib.recording ? (
        <Copy kind="small">Termina la grabación en curso antes de empezar otra.</Copy>
      ) : (
        <Button
          secondary
          label="Elegir modo de grabación"
          icon="mic"
          onPress={() => router.push("/conversation-mode")}
        />
      )}
    </Screen>
  );
}

import { lazy, Suspense } from "react";
import { useLocalSearchParams } from "expo-router";
import { useLibrary } from "../state/LibraryProvider";
import { Screen, Copy } from "../components/ui";

const FamilyMap = lazy(() => import("../components/FamilyMap"));
export default function MapScreen() {
  const { personId } = useLocalSearchParams<{ personId?: string }>();
  const { index, user, demo } = useLibrary();
  const loading = (
    <Screen back title="Mapa familiar">
      <Copy>Preparando mapa…</Copy>
    </Screen>
  );
  if (!user || demo || (personId && !index.people.has(personId)))
    return (
      <Screen back title="Mapa familiar">
        <Copy>Mapa no disponible para esta ficha.</Copy>
      </Screen>
    );
  return (
    <Suspense fallback={loading}>
      <FamilyMap
        key={user + "/" + (personId ?? "")}
        owner={user}
        personId={personId}
      />
    </Suspense>
  );
}

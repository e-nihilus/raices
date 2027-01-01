import { InterviewPreparation } from "../components/InterviewPreparation";
import type { InterviewPlan } from "../lib/interview-plan";
import { useEffect, useState } from "react";
import { LiveInterview } from "../components/LiveInterview";
import { Button, Copy, Screen } from "../components/ui";
import { useLibrary } from "../state/LibraryProvider";

import { InterviewTurns } from "../components/InterviewTurns";
export default function Interview() {
  const lib = useLibrary();
  if (lib.audioSave.postponed)
    return (
      <Screen back title="Grabación pendiente">
        <Button
          label="Revisar grabación"
          onPress={() => lib.audioSave.showPending()}
        />
      </Screen>
    );
  if (lib.recording)
    return (
      <Screen back title="Entrevista">
        <Copy>Termina la grabación antes de empezar una entrevista.</Copy>
      </Screen>
    );
  if (!lib.user || lib.demo)
    return (
      <Screen back>
        <Copy>Inicia sesión para hacer una entrevista.</Copy>
      </Screen>
    );
  return <InterviewSession key={lib.user} account={lib.user} />;
}

function InterviewSession({ account }: { account: string }) {
  const { participantIds, setParticipantIds } = useLibrary();
  const [selected] = useState(participantIds);
  const [plan, setPlan] = useState<InterviewPlan>();
  const [editing, setEditing] = useState(false);
  const [classic, setClassic] = useState(false);
  // Both interview modes share this selection, even after leaving Home.
  useEffect(() => {
    setParticipantIds([]);
  }, [setParticipantIds]);
  if (editing)
    return (
      <InterviewPreparation
        account={account}
        initial={plan}
        selected={selected}
        cancel={() => setEditing(false)}
        apply={(next) => {
          setPlan(next);
          setEditing(false);
        }}
      />
    );
  const participants = plan
    ? [...new Set([...selected, plan.personId])]
    : selected;
  if (!classic)
    return (
      <LiveInterview
        participants={participants}
        plan={plan}
        prepare={() => setEditing(true)}
        onClassic={() => setClassic(true)}
      />
    );
  return (
    <InterviewTurns account={account} selected={participants} plan={plan} />
  );
}

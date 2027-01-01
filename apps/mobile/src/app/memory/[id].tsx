import { useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AudioPlayer } from "../../components/AudioPlayer";
import { MemoryFacts, useClaimDraft } from "../../components/MemoryFacts";
import { MemoryPeople } from "../../components/MemoryPeople";
import {
  MemorySections,
  type MemorySection,
} from "../../components/MemorySections";
import { MemorySummary } from "../../components/MemorySummary";
import { MemoryTools, useMemoryTools } from "../../components/MemoryTools";
import { MemoryTranscript } from "../../components/MemoryTranscript";
import { Copy, Screen } from "../../components/ui";
import { memoryStatus } from "../../lib/memory-status";
import { voiceMap } from "../../lib/speaker-review";
import { useLibrary } from "../../state/LibraryProvider";

export default function Memory() {
  const { id, segment, section } = useLocalSearchParams<{
    id: string;
    segment?: string;
    section?: string;
  }>();

  return (
    <MemoryDetail
      key={JSON.stringify([id, segment, section])}
      id={id}
      segment={segment}
      section={section}
    />
  );
}
function MemoryDetail({
  id,
  segment,
  section,
}: {
  id: string;
  segment?: string;
  section?: string;
}) {
  const insets = useSafeAreaInsets();
  const lib = useLibrary();
  const c = lib.index.conversations.get(id);
  const [tab, setTab] = useState<MemorySection>(
      segment
        ? "transcript"
        : section === "people" ||
            section === "facts" ||
            section === "transcript"
          ? section
          : "summary",
    ),
    [sourceId, setSourceId] = useState(segment),
    [seek, setSeek] = useState<{ time: number; nonce: number }>();
  // Keep edits and playback alive when a tab unmounts.
  const claimDraft = useClaimDraft();
  const tools = useMemoryTools();
  const jump = (time: number) => setSeek({ time, nonce: Date.now() });
  const [duration, setDuration] = useState<number>();
  const [activeId, setActiveId] = useState<string>();
  const [editVoice, setEditVoice] = useState<string>();
  const assignments = useMemo(
    () => (c ? voiceMap(c) : new Map<string, string>()),
    [c],
  );
  const source =
    c && sourceId ? lib.index.segments(c).get(sourceId) : undefined;
  if (!c)
    return (
      <Screen back>
        <Copy>No se encuentra el recuerdo.</Copy>
      </Screen>
    );
  const playable = !c.demo && !lib.recording && c.audioAvailable !== false;
  const { audio } = memoryStatus(c, lib.uploadingIds);
  function change(next: MemorySection) {
    if (tab === next) return;
    tools.setDeleting(false);
    tools.setCorrecting(false);
    setTab(next);
  }
  function showSource(id: string) {
    setSourceId(id);
    change("transcript");
  }
  return (
    <Screen back title="Un recuerdo" scroll={false}>
      <View
        style={{
          flex: 1,
          gap: 10,
          paddingBottom: Math.max(0, insets.bottom - 16),
        }}
      >
        <MemorySections value={tab} change={change} />
        <ScrollView
          key={tab}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ gap: 18, paddingVertical: 8 }}
        >
          {tab === "summary" && (
            <MemorySummary
              c={c}
              audioDuration={duration}
              playable={playable}
              jump={jump}
              openTools={() => change("tools")}
            />
          )}
          {tab === "people" && <MemoryPeople c={c} />}
          {tab === "facts" && (
            <MemoryFacts
              c={c}
              assignments={assignments}
              draft={claimDraft}
              showSource={showSource}
              jump={jump}
            />
          )}
          {tab === "transcript" && (
            <MemoryTranscript
              c={c}
              playable={playable}
              activeId={activeId}
              source={source}
              sourceId={sourceId}
              assignments={assignments}
              jump={jump}
              editVoice={editVoice}
              setEditVoice={setEditVoice}
              clearSource={() => setSourceId(undefined)}
              correct={() => {
                change("tools");
                tools.setCorrecting(true);
              }}
            />
          )}
          {tab === "tools" && (
            <MemoryTools c={c} draft={tools} source={source} />
          )}
        </ScrollView>
        {audio ? (
          <Copy kind="small">{audio}</Copy>
        ) : lib.recording ? (
          <Copy kind="small">
            Podrás escuchar el audio cuando termine la grabación.
          </Copy>
        ) : (
          <AudioPlayer
            key={c.id}
            compact
            conversation={c}
            seek={seek}
            onSegment={setActiveId}
            onDuration={setDuration}
          />
        )}
      </View>
    </Screen>
  );
}

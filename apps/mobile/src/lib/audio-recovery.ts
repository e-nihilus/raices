import type { InterviewPlan } from "./interview-plan";
import { recordingNotesSchema, type Conversation } from "@raices/shared";
import { Platform } from "react-native";
import { recoverySource } from "./audio-files";
import { audioRef } from "./vault-format";
import { takeKey } from "./local-cleanup";
import { readPrivate } from "./private-store";
import { cleanup } from "./cleanup-device";

export type AudioItem = Conversation & { mimeType: string };
export type PendingTake = {
  user: string;
  id: string;
  item: AudioItem;
  subject?: string;
  guide?: InterviewPlan;
  source: string;
  planned?: string;
  discarding: boolean;
  clips: { uri: string }[];
};

export function checkMetadata(item: Conversation, saved: Conversation) {
  if (
    !Number.isFinite(item.duration) ||
    item.duration <= 0 ||
    !Array.isArray(item.bookmarks) ||
    item.bookmarks.some(
      (at) => !Number.isFinite(at) || at < 0 || at > item.duration + 1,
    ) ||
    (item.recordingNotes !== undefined &&
      (!recordingNotesSchema.safeParse(item.recordingNotes).success ||
        item.recordingNotes.some((note) => note.at > item.duration + 1))) ||
    JSON.stringify(saved.recordingNotes) !==
      JSON.stringify(item.recordingNotes) ||
    !Array.isArray(item.participantIds) ||
    item.participantIds.some((id) => typeof id !== "string" || !id) ||
    saved.id !== item.id ||
    saved.duration !== item.duration ||
    JSON.stringify(saved.bookmarks) !== JSON.stringify(item.bookmarks) ||
    JSON.stringify(saved.participantIds) !==
      JSON.stringify(item.participantIds) ||
    JSON.stringify(saved.assistantRanges) !==
      JSON.stringify(item.assistantRanges)
  )
    throw Error("No coinciden los datos de la grabación.");
}

export async function rememberTake(
  user: string,
  item: AudioItem,
  uri: string,
  subject?: string,
  planned?: string,
  discarding = false,
  guide?: InterviewPlan,
) {
  const source = recoverySource(uri);
  const data: PendingTake = {
    user,
    id: item.id,
    item,
    subject,
    guide,
    source,
    planned,
    discarding,
    clips: [source, planned]
      .filter((path): path is string => !!path)
      .map((uri) => ({ uri })),
  };
  await cleanup.write(user, takeKey(user), JSON.stringify(data));
}

export async function readTake(user: string) {
  const raw = await readPrivate(takeKey(user));
  if (!raw) return;
  const data: PendingTake = JSON.parse(raw);
  if (
    data.user !== user ||
    !data.id ||
    data.item.id !== data.id ||
    data.item.status !== "local" ||
    (data.planned &&
      (Platform.OS === "web"
        ? data.planned !== "idb:" + data.id
        : audioRef(data.planned)?.user !== user))
  )
    throw Error("No se pudo comprobar la cuenta de la grabación.");
  return { ...data, source: recoverySource(data.source) };
}

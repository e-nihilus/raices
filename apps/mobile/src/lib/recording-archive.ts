import type { Library, Piece } from "@raices/shared";
import { answerQuestions } from "./archive-answer";
import { roles, words } from "./archive-intent";

const relative = new RegExp(
  `\\b(?:mi|mis) (?:${roles}|mama|papa|bisabuel[oa]|niet[oa]|conyuge)s?\\b`,
);

// A shared microphone does not tell us who typed "mi". The account's
// reference person may not be the person asking at the table.
export function recordingAnswers(
  library: Library,
  question: string,
  picked: Record<number, string> = {},
): ReturnType<typeof answerQuestions> {
  if (!question.trim()) return [];
  if (relative.test(words(question))) {
    return [
      {
        text: "¿De quién hablamos? Escribe el nombre de la persona, por ejemplo «¿Quién es el abuelo de Carmen?».",
        sources: [],
      },
    ];
  }
  // Filter before retrieval so excluded evidence cannot influence the answer.
  const available = (item: Piece) =>
    item.status === "ready" && item.media?.policy !== "exclude";
  return answerQuestions(
    {
      ...library,
      conversations: library.conversations.filter(available),
      documents: library.documents?.filter(available),
    },
    question,
    picked,
  );
}

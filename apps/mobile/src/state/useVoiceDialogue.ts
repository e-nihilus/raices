import { type VoiceDraft, type VoiceTurn } from "@raices/shared";
import { useAudioPlayer } from "expo-audio";
import { useEffect, useRef, useState } from "react";
import { apiUrl } from "../lib/api";

import { postVoice, type VoiceRun } from "../lib/voice-request";

export function useVoiceDialogue(
  speaker: string,
  run: VoiceRun,
  setConfirmUndo: (show: boolean) => void,
) {
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<VoiceDraft | null>(null);
  const [history, setHistory] = useState<VoiceTurn[]>([]);
  const [pendingDraft, setPendingDraft] = useState<VoiceDraft | null>(null);
  const [answer, setAnswer] = useState("");
  const question = pendingDraft?.question;
  const input = question ? answer : text;
  const updateInput = question ? setAnswer : setText;
  const limit = question ? 2000 : 12000;
  const player = useAudioPlayer(null);
  const [speechUrl, setSpeechUrl] = useState("");
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const resetDialogue = () => {
    player.pause();
    setPendingDraft(null);
    setHistory([]);
    setAnswer("");
    setSpeechUrl("");
  };
  const submit = (reply: string, dictation = text) =>
    run(
      question ? "Revisando tu respuesta…" : "Interpretando parentescos…",
      async () => {
        player.pause();
        const turns = question
          ? [...history, { question, answer: reply.trim() }]
          : history;
        const result = await postVoice<VoiceDraft>("preview", {
          speaker,
          text: dictation,
          history: turns,
        });
        setHistory(turns);
        setAnswer("");
        setSpeechUrl("");
        setConfirmUndo(false);
        setPendingDraft(result.question ? result : null);
        if (!result.question) setDraft(result);
      },
    );
  const listen = () =>
    run("Preparando lectura…", async () => {
      if (!pendingDraft?.speech || !question) return;
      const url =
        speechUrl ||
        (
          await postVoice<{ speechUrl: string }>("speech", {
            question,
            ...pendingDraft.speech,
          })
        ).speechUrl;
      if (!mounted.current) return;
      setSpeechUrl(url);
      player.replace(apiUrl + url);
      player.play();
    });

  function reviewClearLinks() {
    player.pause();
    setDraft(pendingDraft);
  }
  function returnToDictation() {
    player.pause();
    setPendingDraft(null);
    setAnswer("");
    setSpeechUrl("");
  }
  function correctTurn(i: number) {
    const turn = history[i];
    player.pause();
    setHistory(history.slice(0, i));
    setAnswer(turn.answer);
    setPendingDraft({
      question: turn.question,
      links: [],
      people: [],
      warnings: [],
    });
    setSpeechUrl("");
  }
  function clearDraft() {
    setDraft(null);
    resetDialogue();
    setText("");
  }
  return {
    text,
    setText,
    draft,
    setDraft,
    history,
    pendingDraft,
    question,
    input,
    updateInput,
    limit,
    player,
    resetDialogue,
    submit,
    listen,
    reviewClearLinks,
    returnToDictation,
    correctTurn,
    clearDraft,
  };
}

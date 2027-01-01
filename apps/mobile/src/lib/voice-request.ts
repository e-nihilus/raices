import { request } from "./api";

export const postVoice = <T>(path: string, body: unknown) =>
  request<T>("/family/voice/" + path, {
    method: "POST",
    body: JSON.stringify(body),
  });
export type VoiceRun = (
  label: string,
  work: () => Promise<void>,
) => Promise<void>;

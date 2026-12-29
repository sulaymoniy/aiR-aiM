export const EMOTIONS = ["neutral", "happy", "curious", "surprised", "bored", "annoyed"] as const;
export type Emotion = (typeof EMOTIONS)[number];
export const CHARACTERS = ["morty", "rick"] as const;
export type Character = (typeof CHARACTERS)[number];
export type Grade = "4" | "7";
export type Correction = { original: string; corrected: string; reason: string };
export type ChatMessage = { role: "user" | "assistant"; content: string };
export type Turn = {
  reply: string;
  emotion: Emotion;
  correction: Correction | null;
  /** Signed pieces of the reply. The browser swaps each one for audio. */
  speech: string[];
};

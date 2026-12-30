export const EMOTIONS = ["neutral", "happy", "curious", "surprised", "bored", "annoyed"] as const;
export type Emotion = (typeof EMOTIONS)[number];
export const CHARACTERS = ["morty", "rick"] as const;
export type Character = (typeof CHARACTERS)[number];
export type Grade = "4" | "7";
/** "fight" is Fight To Talk, the debate for good speakers. */
export type Level = Grade | "fight";
/** One round is one answer from the child. */
export const DEBATE_ROUNDS = 5;
/** 1 to 5 points each. */
export type Score = { reasons: number; examples: number; answers: number; best: string; next: string };
export type Correction = { original: string; corrected: string; reason: string };
export type ChatMessage = { role: "user" | "assistant"; content: string };
export type Turn = {
  reply: string;
  emotion: Emotion;
  correction: Correction | null;
  /** Only at the end of a debate. */
  score: Score | null;
  /** Signed pieces of the reply. The browser swaps each one for audio. */
  speech: string[];
};

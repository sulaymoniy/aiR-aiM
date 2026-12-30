import type { Correction, Emotion, Score } from "../shared/types.ts";

export type Draft = { reply: string; emotion: Emotion; correction: Correction | null; score?: Score | null };

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();

const sentences = (s: string) => s.match(/[^.!?]+(?:[.!?]+["'”’]?|$)/g) ?? [s];

/** Drops a longer sentence that was already said in the same turn. */
function withoutRepeats(reply: string): string {
  const seen = new Set<string>();
  return sentences(reply).filter((s) => {
    const key = plain(s);
    if (key.split(" ").length < 3) return true; // "Ha! Ha!" is fine
    return !seen.has(key) && Boolean(seen.add(key));
  }).map((s) => s.trim()).join(" ");
}

// "Lots of people mix that up", "everybody does it", "it's normal", and so on.
const REASSURANCE = /\b(?:(?:lots|tons|plenty|loads) of (?:people|kids|folks)|(?:many|most|so many) (?:people|kids)|every(?:body|one)|(?:common|normal|easy) (?:mix-?up|mistake|one)|(?:it'?s|that'?s|is) (?:\w+ )?(?:normal|common))\b/i;
export const hasReassurance = (text: string) => REASSURANCE.test(text);

/** Keeps a correction but drops the "everybody does it" part, once it has been said in this chat. */
export function withoutReassurance(spoken: string): string {
  const kept = sentences(spoken).filter((s) => !hasReassurance(s)).map((s) => s.trim()).join(" ");
  return kept || spoken;
}

/** Leaves out the questions, unless nothing else would be left to say. */
export function withoutQuestions(text: string): string {
  const kept = sentences(text).filter((s) => !/\?["'”’]?\s*$/.test(s)).map((s) => s.trim()).join(" ");
  return kept || text;
}

/** The first sentences only, so a correction stays short. */
export const firstSentences = (text: string, count: number) => sentences(text).slice(0, count).map((s) => s.trim()).join(" ");

/** The model sometimes says "a afternoon", and the child copies what they hear. */
const fixArticles = (text: string) => text.replace(/\ba (?=[aeio])(?!eu|ewe|one\b|once\b)/g, "an ");

/** True when a correction is about something the child said now, not about an earlier message. */
export function isAboutLatest(c: Correction, latest: string): boolean {
  const words = (s: string) => plain(s).split(" ").filter(Boolean);
  const said = new Set(words(latest));
  const right = new Set(words(c.corrected));
  const original = words(c.original);
  const wrong = original.filter((w) => !right.has(w));
  if (wrong.length) return wrong.some((w) => said.has(w));
  // Only a missing word or the order was wrong, so compare the whole sentence.
  return !` ${plain(latest)} `.includes(` ${plain(c.corrected)} `) && original.filter((w) => said.has(w)).length >= original.length * 0.7;
}

/** Removes anything that should not be spoken, and enforces the correction rules. */
export function tidy(draft: Draft): Draft {
  const reply = withoutRepeats(fixArticles(draft.reply)
    .replace(/\*[^*]*\*|\[[^\]]*\]|\([^)]*\)|<[^>]*>/g, " ")
    .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, "")
    .replace(/\s+/g, " ").trim().slice(0, 600));
  // A "correction" that only changes punctuation or capitals is not a real one.
  const c = draft.correction;
  const correction = c && plain(c.original) && plain(c.corrected) && plain(c.original) !== plain(c.corrected) ? c : null;
  const emotion = correction && (draft.emotion === "annoyed" || draft.emotion === "bored") ? "curious" : draft.emotion;
  return { reply, emotion, correction, score: draft.score ?? null };
}

/** Turns a big feeling into a small one, for the answers between the big ones. */
export const soften = (emotion: Emotion): Emotion =>
  emotion === "surprised" ? "happy" : emotion === "bored" || emotion === "annoyed" ? "neutral" : emotion;

/** Splits a reply so the first sentence can start playing while the rest loads. */
export function splitSpeech(reply: string): string[] {
  const parts: string[] = [];
  for (const s of sentences(reply)) {
    const last = parts.at(-1);
    if (last !== undefined && (last.length < 30 || parts.length === 3)) parts[parts.length - 1] = `${last} ${s.trim()}`;
    else if (s.trim()) parts.push(s.trim());
  }
  return parts;
}

const VOICE_TAGS: Partial<Record<Emotion, string>> = { happy: "[happy]", curious: "[curious]", surprised: "[excited]" };
export const withVoice = (text: string, emotion: Emotion) => [VOICE_TAGS[emotion], text].filter(Boolean).join(" ");

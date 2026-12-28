// Picks a hand movement for each reply. No browser code here, so it is easy to test.
import type { Emotion } from "../shared/types.ts";

export type Gesture = "wave" | "raise" | "scratch";

/** Neutral (also used for serious moments) and annoyed keep his hands still. */
const FITS: Record<Emotion, Gesture[]> = {
  neutral: [], annoyed: [], happy: ["raise", "wave"], surprised: ["raise", "wave"], curious: ["scratch", "raise"], bored: ["scratch"],
};
const STILL_SHARE = 0.3; // about 1 reply in 3 has no gesture

export function createGestures(random: () => number = Math.random) {
  let last: Gesture | null = null;
  return {
    pick(reply: { emotion: Emotion; opener: boolean; correcting: boolean }): Gesture | null {
      const fits: Gesture[] = reply.emotion === "neutral" ? [] : reply.opener ? ["wave"] : reply.correcting ? ["raise", "scratch"] : FITS[reply.emotion];
      const options = fits.filter((g) => g !== last);
      if (!options.length || (!reply.opener && random() < STILL_SHARE)) return null;
      last = options[Math.floor(random() * options.length)]!;
      return last;
    },
  };
}

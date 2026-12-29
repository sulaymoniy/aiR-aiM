// Picks a hand movement for each reply. No browser code here, so it is easy to test.
import type { Emotion } from "../shared/types.ts";

/** The signature move is different for each character: Morty scratches his head, Rick points a finger up. */
export type Gesture = "wave" | "raise" | "signature";
/** Played while waiting for the reply, never while talking. Only Rick has one: he rubs his nose. */
export type AnyGesture = Gesture | "think";

/** Neutral (also used for serious moments, which never have a correction) and annoyed keep the hands still. */
const FITS: Record<Emotion, Gesture[]> = {
  neutral: [], annoyed: [], happy: ["raise", "wave"], surprised: ["raise", "wave"], curious: ["signature", "raise"], bored: ["signature"],
};
const STILL_SHARE = 0.25; // with the neutral replies, about 1 reply in 3 has no gesture

const CALM_STILL_SHARE = 0.75;

/** Calm characters (Rick) move their hands in only about 1 reply in 4. */
export function createGestures(random: () => number = Math.random, calm = false) {
  let last: Gesture | null = null;
  let rested = false;
  return {
    pick(reply: { emotion: Emotion; opener: boolean; correcting: boolean }): Gesture | null {
      const fits: Gesture[] = reply.opener ? ["wave"] : reply.correcting ? ["raise", "signature"] : FITS[reply.emotion];
      const options = fits.filter((g) => g !== last);
      if (!options.length || (!reply.opener && (calm || !rested) && random() < (calm ? CALM_STILL_SHARE : STILL_SHARE))) { rested = true; return null; }
      rested = false;
      last = options[Math.floor(random() * options.length)]!;
      return last;
    },
  };
}

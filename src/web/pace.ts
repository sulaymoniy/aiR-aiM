// Decides how often something may happen in a chat. No browser code here, so it is easy to test.
import type { Emotion } from "../shared/types.ts";

/** Allows a correction in at most 1 answer in 5. The first one can come at the third answer. */
export function createCorrectionPace() {
  let since = 2; // plain answers since the last correction
  return {
    allowed: () => since >= 4,
    answered(corrected: boolean) { since = corrected ? 0 : since + 1; },
  };
}

/** Rick rubs his nose while thinking about once in 8 answers, never twice within 5. */
export function createNosePace(random: () => number = Math.random) {
  let since = 1;
  return () => {
    if (++since > 5 && random() < 0.3) { since = 0; return true; }
    return false;
  };
}

const BIG: Emotion[] = ["surprised", "bored", "annoyed"];
/** Allows a big feeling, in the face and the voice, in at most 1 answer in 4. */
export function createFeelingPace() {
  let since = 1; // calm answers since the last big feeling
  return {
    allowed: () => since >= 3,
    answered(emotion: Emotion) { since = BIG.includes(emotion) ? 0 : since + 1; },
  };
}

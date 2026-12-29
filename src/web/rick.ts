import type { Emotion } from "../shared/types.ts";
import type { Pose, Puppet } from "./puppet.ts";

/*
 * WHERE THE ARTWORK LIVES IN rick_complete.riv. If you add something in the Rive editor, change the numbers here.
 *
 *  0  breathing, a 1 s loop played slowly. It does not move the arm.
 *  1  rubs his nose (finger on the nose from 0.62 s to 0.77 s). It covers the mouth, so it is
 *     only used while he thinks.
 *  2  raises a hand and points a finger up (pointing from 0.46 s)
 *  3  waves: hand up at 0.38 s and 0.56 s, out at 0.46 s. Its first moment puts the arm down.
 *  4  half-closed eyes (bored)                 5  lowered brow (only for a joking "annoyed", which the server never allows with a correction)
 *  6  raised brow (surprised)                  7  narrow eyes, one brow up (skeptical)
 *  8  narrow eyes looking to the side; the only one that moves the pupils, and
 *     nothing in the file moves them back, so the app undoes it by applying it in reverse
 *  9-14 single mouths, already in strip 15, so not used
 * 15  strip of mouths: smile 0.13, wide 0.52, tongue 0.85, big 1.17, half 1.5, teeth 1.82, o 2.15,
 *     frown 2.47, green drool 2.86. The artwork itself rests on the drool, so always set a mouth.
 * 16  three full blinks (the middle one runs from 1.9 s to 2.4 s); does not touch the pupils
 */
const mouth = (time: number): Pose => ({ animation: 15, time });
const SMILE = mouth(0.13);
const FROWN = mouth(2.47);
const BROW_UP: Pose = { animation: 6, time: 0 };
const BROW_DOWN: Pose = { animation: 5, time: 0 };
const EYES_OPEN: Pose = { animation: 16, time: 0 };
const SIDE_EYE: Pose = { animation: 8, time: 0 };
const FACES: Partial<Record<Emotion, Pose>> = {
  curious: { animation: 7, time: 0 }, surprised: { animation: 6, time: 0 }, bored: { animation: 4, time: 0 },
  annoyed: { animation: 4, time: 0 },
};
/** The narrower the eyes already are, the less of the blink is needed. */
const BLINK: Record<Emotion, [number, number]> = {
  neutral: [1.9, 2.4], happy: [1.9, 2.4], surprised: [1.9, 2.4], curious: [2.03, 2.24], bored: [1.98, 2.27], annoyed: [1.98, 2.27],
};

/** Rests a finger on his nose with a small, slow rub until the reply is ready; the app lowers the hand then. */
const RUBS = Array.from({ length: 20 }, (_, i): [number, number] => [0.7 + i * 0.9, i % 2 ? 0.7 : 0.66]);

export function createRick(): Puppet {
  let nextBlink = 3;
  let blink = -1;
  /** Where the pupils are: 0 straight ahead, above 0 to one side, below 0 to the other. */
  let gaze = 0;
  let side = 0;
  let browUp = false;
  let nextPop = 0;
  let stale = false;
  let lookFor = 1.5;
  return {
    url: "/rick_complete.riv", artboard: "Artboard - 2", used: [0, 1, 2, 3, 4, 5, 6, 7, 8, 15, 16],
    breath: (idle) => ({ animation: 0, time: (idle * 0.4) % 1 }),
    armDown: () => ({ animation: 3, time: 0 }),
    face(apply, { emotion, blend, dt, idle, shape, calm }) {
      // Now and then a quick look to either side, then back at the child. Never on the
      // neutral face, which is also the one for serious moments.
      lookFor -= dt;
      if (lookFor <= 0) {
        const size = (shape === null ? 0.35 : 0.22) + Math.random() * 0.1;
        side = side || calm || emotion === "neutral" ? 0 : Math.random() < 0.5 ? size : -size * 0.7;
        lookFor = side ? 0.5 + Math.random() * 0.5 : (shape === null ? 2 : 3) + Math.random() * 3;
      }
      // Pupils stay where they were put, so move them only by the difference. This also
      // changes the lids, which is why the open eyes and the face come after it.
      const before = gaze;
      gaze += (side - gaze) * (1 - Math.exp(-dt / 0.07));
      if (Math.abs(side - gaze) < 0.002) gaze = side;
      if (gaze !== before) apply(SIDE_EYE, (gaze - before) / (1 - before));
      apply(EYES_OPEN);
      const face = FACES[emotion];
      if (face) apply(face, blend);
      if (emotion === "annoyed") apply(BROW_DOWN, blend);
      // When he is happy, the brow pops up on some words. The file has fixed brow drawings
      // and none of its animations bring the flat one back, so afterwards he asks for fresh
      // artwork, but only while his pupils are in the middle.
      if (emotion === "happy") {
        nextPop -= dt;
        if (browUp && nextPop <= 0 && gaze === 0 && side === 0) { browUp = false; stale = true; nextPop = 4 + Math.random() * 4; }
        else if (!browUp && nextPop <= 0 && shape !== null && !calm) { browUp = true; nextPop = 0.35 + Math.random() * 0.3; }
        if (browUp) apply(BROW_UP);
      }
      if (calm) return;
      const [from, to] = BLINK[emotion];
      if (blink < 0 && idle > nextBlink && side === 0 && gaze === 0) blink = 0;
      if (blink >= 0) {
        blink += dt;
        if (from + blink >= to) { blink = -1; nextBlink = idle + 2 + Math.random() * 4; }
        else apply({ animation: 16, time: from + blink });
      }
    },
    reset() { blink = -1; gaze = side = 0; browUp = stale = false; nextPop = 1 + Math.random() * 3; lookFor = 0.8 + Math.random(); }, // the fresh artwork looks straight ahead
    needsFresh() { const was = stale; stale = false; return was; },
    gaze: () => gaze,
    mouths: { closed: SMILE, o: mouth(2.15), teeth: mouth(1.82), mid: mouth(0.85), wide: mouth(0.52) },
    rest: { neutral: SMILE, happy: SMILE, curious: SMILE, surprised: SMILE, bored: FROWN, annoyed: FROWN },
    hands: {
      think: { animation: 1, steps: [[0, 0.5], ...RUBS, [18.5, 0.5]] },
      signature: { animation: 2, steps: [[0, 0.31], [0.4, 0.47], [1.6, 0.9], [1.601, 0.47], [2, 0.31]] }, // points a finger up
      wave: { animation: 3, steps: [[0, 0.31], [0.35, 0.385], [0.65, 0.43], [0.95, 0.385], [1.25, 0.43], [1.55, 0.385], [1.85, 0.4]] },
      raise: { animation: 3, steps: [[0, 0.31], [0.4, 0.385], [1.3, 0.39], [1.7, 0.31]] },
    },
    frame: { minX: 372, minY: 45, maxX: 672, maxY: 465 },
    handFrame: { minX: 405, minY: 45, maxX: 815, maxY: 619 },
  };
}

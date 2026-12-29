import type { Emotion } from "../shared/types.ts";
import type { Pose, Puppet } from "./puppet.ts";

/*
 * WHERE THE ARTWORK LIVES IN morty_complete.riv. If you add something in the Rive editor, change the numbers here.
 *
 *  0  breathing, 1.83 s out and then back. It also lowers the arm: the artwork itself
 *     rests with a hand on the head, so this one must be applied first in every frame.
 *  1  three full blinks, which also lower the arm (the middle one runs from 1.37 s to 1.75 s)
 *  2  raises a hand and scratches the head (hand visible from 0.5 s to 2.58 s)
 *  3  raises a hand and waves (hand visible from 0.3 s to the end at 1 s; it dips
 *     first, so the app starts at 0.7 s)
 *  4  eyes look around, then straight ahead    5  half-closed eyes (bored)
 *  6  strip of mouths, one every 0.25 s        7  angry eyes and brows
 *  8  eyes up left, one brow up                9  eyes up right, one brow up (curious)
 * 10  raised brows (surprised); also the only one that centers both pupils after 9
 * 11  plain open eyes and brows
 * 12  smaller, worried, looking around; it shrinks the whole scene, so it is not used
 * 13-19 single mouths, already in strip 6, so not used
 */
const mouth = (time: number): Pose => ({ animation: 6, time });
const CLOSED = mouth(0.08);
const SMILE = mouth(2.35);
const RESET: Pose = { animation: 4, time: 2.5 }; // plain face, eyes straight ahead
const LIDS_OPEN: Pose = { animation: 11, time: 0 };
const CENTERED: Pose = { animation: 10, time: 0 };
const FACES: Record<Emotion, Pose> = {
  neutral: RESET, happy: RESET, curious: { animation: 9, time: 0 }, surprised: CENTERED,
  bored: { animation: 5, time: 0 }, annoyed: { animation: 7, time: 0 },
};
const BREATH_SECONDS = 110 / 60;
const BLINK = { from: 1.37, to: 1.75 };
/** The part of the blink where the lids are lower than on the half-closed faces. */
const SLEEPY_BLINK = { from: 1.47, to: 1.65 };
const LOOK_LEFT: Pose = { animation: 8, time: 0 };
const GLANCE_SECONDS = 1.15; // animation 4 looks around during this part

export function createMorty(): Puppet {
  let nextBlink = 3;
  let glance = -1;
  let nextGlance = 4;
  // Only for the curious face: 0 looks at the child, 1 looks up.
  let gaze = 0;
  let lookUp = 0;
  let lookFor = 0;
  let lookLeft = false;
  // Only for the happy face: the brows pop up on some words.
  let browsUp = false;
  let nextPop = 0;
  let stale = false;
  const breath = (idle: number): Pose => {
    const t = idle % (BREATH_SECONDS * 2);
    return { animation: 0, time: Math.min(t, BREATH_SECONDS * 2 - t) };
  };
  return {
    url: "/morty_complete.riv", artboard: "Artboard 2", used: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    breath, armDown: breath,
    face(apply, { emotion, blend, dt, idle, shape, calm }) {
      if (emotion === "bored" || emotion === "annoyed") {
        apply(FACES[emotion], blend);
        if (calm || idle <= nextBlink) return;
        const lids = SLEEPY_BLINK.from + idle - nextBlink;
        if (lids >= SLEEPY_BLINK.to) nextBlink = idle + 2.5 + Math.random() * 4;
        else apply({ animation: 1, time: lids });
        return;
      }
      apply(LIDS_OPEN);
      apply(RESET); // clears what the last glance left behind
      if (emotion === "curious") {
        // Look up to think, then back at the child. The eyebrow stays curious.
        lookFor -= dt;
        if (lookFor <= 0) {
          if (!lookUp && gaze < 0.05) lookLeft = Math.random() < 0.5;
          lookUp = lookUp || calm ? 0 : 0.5 + Math.random() * 0.5;
          lookFor = lookUp ? 0.5 + Math.random() * 0.5 : (shape === null ? 1.2 : 2.2) + Math.random() * 2;
        }
        gaze += (lookUp - gaze) * (1 - Math.exp(-dt / 0.07));
        apply(CENTERED);
        apply(lookLeft ? LOOK_LEFT : FACES.curious, gaze);
      } else {
        apply(FACES[emotion], emotion === "surprised" ? blend : 1);
        if (!calm && glance < 0 && idle > nextGlance) glance = 0;
        if (glance >= 0) {
          glance += dt;
          if (glance >= GLANCE_SECONDS) { glance = -1; nextGlance = idle + 3 + Math.random() * 5; }
          else apply({ animation: 4, time: glance }, shape === null ? 0.7 : 0.4); // smaller while he talks
        }
      }
      if (emotion === "happy") {
        // No animation brings the plain brows back, so afterwards he asks for fresh artwork.
        nextPop -= dt;
        if (browsUp && nextPop <= 0) { browsUp = false; stale = true; nextPop = 4 + Math.random() * 4; }
        else if (!browsUp && nextPop <= 0 && shape !== null && !calm && glance < 0) { browsUp = true; nextPop = 0.35 + Math.random() * 0.3; }
        if (browsUp) apply(CENTERED);
      }
      let lids = BLINK.from;
      if (!calm && idle > nextBlink) {
        lids += idle - nextBlink;
        if (lids >= BLINK.to) { lids = BLINK.from; nextBlink = idle + 2 + Math.random() * 4; }
      }
      apply({ animation: 1, time: lids });
    },
    reset() { gaze = lookUp = lookFor = 0; glance = -1; browsUp = stale = false; nextPop = 1 + Math.random() * 3; },
    needsFresh() { const was = stale; stale = false; return was; },
    gaze: () => gaze,
    mouths: { closed: CLOSED, o: mouth(0.35), teeth: mouth(0.62), mid: mouth(1.37), wide: mouth(1.62) },
    rest: { neutral: CLOSED, happy: SMILE, curious: CLOSED, surprised: SMILE, bored: CLOSED, annoyed: CLOSED },
    hands: {
      signature: { animation: 2, steps: [[0, 0.62], [1.84, 2.46]] }, // scratches his head
      wave: { animation: 3, steps: [[0, 0.7], [0.4, 0.86], [0.65, 1], [0.95, 0.8], [1.25, 1], [1.55, 0.8], [1.85, 0.95]] },
      raise: { animation: 3, steps: [[0, 0.7], [0.45, 0.85], [1.3, 0.88], [1.75, 0.7]] },
    },
    // He stands left of the middle of the artboard, so frame the part around him.
    frame: { minX: 0, minY: 0, maxX: 1050, maxY: 1468 },
    handFrame: { minX: 90, minY: 0, maxX: 1296, maxY: 1468 },
  };
}

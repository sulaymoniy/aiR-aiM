import RiveFactory from "@rive-app/canvas-advanced";
import type { Emotion } from "../shared/types.ts";
import type { Gesture } from "./gesture.ts";
import type { Shape } from "./mouth.ts";

/*
 * WHERE THE ARTWORK LIVES IN morty_complete.riv (the animations have no names, only numbers).
 * If you add something in the Rive editor, change the numbers here.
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
const ARTBOARD = "Artboard 2";
const USED = [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11];
type Pose = { animation: number; time: number };
const mouth = (time: number): Pose => ({ animation: 6, time });
const SMILE = mouth(2.35);
const MOUTHS: Record<Shape, Pose> = { closed: mouth(0.08), o: mouth(0.35), teeth: mouth(0.62), mid: mouth(1.37), wide: mouth(1.62) };
const RESET: Pose = { animation: 4, time: 2.5 }; // plain face, eyes straight ahead
const LIDS_OPEN: Pose = { animation: 11, time: 0 };
const FACES: Record<Emotion, { face: Pose; rest: Pose }> = {
  neutral: { face: RESET, rest: MOUTHS.closed },
  happy: { face: RESET, rest: SMILE },
  curious: { face: { animation: 9, time: 0 }, rest: MOUTHS.closed },
  surprised: { face: { animation: 10, time: 0 }, rest: SMILE },
  bored: { face: { animation: 5, time: 0 }, rest: MOUTHS.closed },
  annoyed: { face: { animation: 7, time: 0 }, rest: MOUTHS.closed },
};
const BREATH = { animation: 0, seconds: 110 / 60 };
const BLINK = { animation: 1, from: 1.37, to: 1.75 };
/** Steps of [seconds since the hand appeared, time inside the animation]. */
const HANDS: Record<Gesture, { animation: number; steps: [number, number][] }> = {
  scratch: { animation: 2, steps: [[0, 0.62], [1.84, 2.46]] },
  wave: { animation: 3, steps: [[0, 0.7], [0.4, 0.86], [0.65, 1], [0.95, 0.8], [1.25, 1], [1.55, 0.8], [1.85, 0.95]] },
  raise: { animation: 3, steps: [[0, 0.7], [0.45, 0.85], [1.3, 0.88], [1.75, 0.7]] },
};
const GLANCE_SECONDS = 1.15; // animation 4 looks around during this part
const BLEND_SECONDS = 0.18;
/** The raised arm is a separate drawing that swaps in at once, so it is cross-faded. */
const ARM_FADE_SECONDS = 0.16;
/** The view starts to widen this long before the hand appears. */
const HAND_DELAY = 0.45;
/** The character stands left of the middle of the artboard, so frame the part around him. */
const FRAME = { minX: 0, minY: 0, maxX: 1050, maxY: 1468 };
/** Slightly wider, so a raised hand is not cut off. */
const HAND_FRAME = { minX: 90, maxX: 1296 };

const smooth = (x: number) => x * x * (3 - 2 * x);
function handTime(steps: [number, number][], t: number): number {
  const i = steps.findIndex(([at]) => at > t);
  if (i < 0) return steps.at(-1)![1];
  if (i === 0) return steps[0]![1];
  const [[t0, a], [t1, b]] = [steps[i - 1]!, steps[i]!];
  const x = (t - t0) / (t1 - t0);
  return a + (b - a) * (steps.length > 2 ? smooth(x) : x); // the scratch already has its own easing
}

export type Rig = {
  setEmotion(e: Emotion): void;
  /** Plays one hand movement, or lowers the hand early when given null. */
  gesture(g: Gesture | null): void;
  /** Called every frame for the mouth. Return null to rest (closed or smiling). */
  onMouth(read: (dt: number) => Shape | null): void;
  state(): { emotion: Emotion; shape: Shape | null; gesture: Gesture | null; gaze: number };
};

export async function createRig(canvas: HTMLCanvasElement): Promise<Rig> {
  const [rive, response] = await Promise.all([RiveFactory({ locateFile: () => "/rive.wasm" }), fetch("/morty_complete.riv")]);
  if (!response.ok) throw new Error("Could not load the character");
  const file = await rive.load(new Uint8Array(await response.arrayBuffer()));
  const renderer = rive.makeRenderer(canvas);
  // A second picture without the raised hand, only drawn while the arms cross-fade.
  const under = document.createElement("canvas");
  const underRenderer = rive.makeRenderer(under);
  // No animation in the file puts the eyebrows fully back, so every new emotion
  // starts from a clean copy of the artboard. The file itself loads only once.
  function freshStage() {
    const artboard = file.artboardByName(ARTBOARD);
    if (!artboard) throw new Error(`No artboard called ${ARTBOARD}`);
    const clips = new Map(USED.map((i) => [i, new rive.LinearAnimationInstance(artboard.animationByIndex(i), artboard)]));
    return { artboard, clips, delete() { clips.forEach((c) => c.delete()); artboard.delete(); } };
  }
  let stage = freshStage();
  const apply = ({ animation, time }: Pose, mix = 1) => {
    const clip = stage.clips.get(animation)!;
    clip.time = time;
    clip.apply(mix);
  };

  let emotion: Emotion = "neutral";
  let blend = 1;
  let hand: { gesture: Gesture; at: number; end: number } | null = null;
  let reach = 0; // 0: normal view, 1: widened for the hand
  let readMouth: (dt: number) => Shape | null = () => null;
  let shape: Shape | null = null;
  let last = performance.now();
  let idle = 0;
  let nextBlink = 3;
  let glance = -1;
  let nextGlance = 4;
  // Only for the curious face: 0 looks at the child, 1 looks up.
  let gaze = 0;
  let lookUp = 0;
  let lookFor = 0;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  function frame(now: number) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    idle += dt;
    blend = Math.min(1, blend + dt / BLEND_SECONDS);
    shape = readMouth(dt);

    let handShown = 0;
    if (hand) {
      hand.at += dt;
      handShown = Math.max(0, Math.min(1, hand.at / ARM_FADE_SECONDS, (hand.end - hand.at) / ARM_FADE_SECONDS));
      if (hand.at >= hand.end) hand = null;
    }
    reach = Math.max(0, Math.min(1, reach + (hand && hand.end - hand.at > ARM_FADE_SECONDS ? dt : -dt) / 0.5));

    // Later layers win: breathing, face, hand, mouth. The hand must come after the
    // blink, because the blink animation also holds the arm down.
    const breath = idle % (BREATH.seconds * 2);
    const breathe = () => apply({ animation: BREATH.animation, time: Math.min(breath, BREATH.seconds * 2 - breath) });
    breathe();

    const look = FACES[emotion];
    if (emotion === "bored" || emotion === "annoyed") apply(look.face, blend);
    else {
      apply(LIDS_OPEN);
      apply(RESET); // clears what the last glance left behind
      if (emotion === "curious") {
        // Look up to think, then back at the child. The eyebrow stays curious.
        lookFor -= dt;
        if (lookFor <= 0) {
          lookUp = lookUp || calm.matches ? 0 : 0.5 + Math.random() * 0.5;
          lookFor = lookUp ? 0.5 + Math.random() * 0.5 : (shape === null ? 1.2 : 2.2) + Math.random() * 2;
        }
        gaze += (lookUp - gaze) * (1 - Math.exp(-dt / 0.07));
        apply(FACES.surprised.face);
        apply(look.face, gaze);
      } else {
        apply(look.face, emotion === "surprised" ? blend : 1);
        if (!calm.matches && glance < 0 && idle > nextGlance) glance = 0;
        if (glance >= 0) {
          glance += dt;
          if (glance >= GLANCE_SECONDS) { glance = -1; nextGlance = idle + 3 + Math.random() * 5; }
          else apply({ animation: 4, time: glance }, shape === null ? 0.7 : 0.4); // smaller while he talks
        }
      }
      let lids = BLINK.from;
      if (!calm.matches && idle > nextBlink) {
        lids += idle - nextBlink;
        if (lids >= BLINK.to) { lids = BLINK.from; nextBlink = idle + 2 + Math.random() * 4; }
      }
      apply({ animation: BLINK.animation, time: lids });
    }
    if (hand && handShown > 0) apply({ animation: HANDS[hand.gesture].animation, time: handTime(HANDS[hand.gesture].steps, hand.at) });
    apply(shape === null ? look.rest : MOUTHS[shape]);
    stage.artboard.advance(dt);

    const scale = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * scale);
    const h = Math.round(canvas.clientHeight * scale);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const wide = smooth(reach);
    const view = { ...FRAME, minX: FRAME.minX + (HAND_FRAME.minX - FRAME.minX) * wide, maxX: FRAME.maxX + (HAND_FRAME.maxX - FRAME.maxX) * wide };
    const draw = (to: typeof renderer) => {
      to.clear();
      to.save();
      to.align(rive.Fit.cover, rive.Alignment.topCenter, { minX: 0, minY: 0, maxX: w, maxY: h }, view);
      stage.artboard.draw(to);
      to.restore();
      to.flush();
    };
    draw(renderer);
    const fading = handShown > 0 && handShown < 1;
    if (fading) {
      if (under.width !== w || under.height !== h) [under.width, under.height] = [w, h];
      breathe(); // lowers the arm again and leaves the face and mouth alone
      apply(shape === null ? look.rest : MOUTHS[shape]);
      stage.artboard.advance(0);
      draw(underRenderer);
    }
    rive.resolveAnimationFrame();
    if (fading) {
      const pen = canvas.getContext("2d")!;
      pen.globalAlpha = 1 - handShown;
      pen.drawImage(under, 0, 0);
      pen.globalAlpha = 1;
    }
  }
  requestAnimationFrame(frame);

  return {
    setEmotion(e) { if (e === emotion) return; emotion = e; blend = 0; gaze = lookUp = lookFor = 0; glance = -1; stage.delete(); stage = freshStage(); },
    gesture(g) {
      if (g && !calm.matches) hand = { gesture: g, at: -HAND_DELAY, end: HANDS[g].steps.at(-1)![0] };
      else if (hand) hand.end = Math.min(hand.end, hand.at + ARM_FADE_SECONDS * Math.max(0, Math.min(1, hand.at / ARM_FADE_SECONDS)));
    },
    onMouth(read) { readMouth = read; },
    state: () => ({ emotion, shape, gesture: hand && hand.gesture, gaze }),
  };
}

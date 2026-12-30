import RiveFactory from "@rive-app/canvas-advanced";
import type { Character, Emotion } from "../shared/types.ts";
import type { AnyGesture } from "./gesture.ts";
import type { Shape } from "./mouth.ts";
import { createMorty } from "./morty.ts";
import type { Box, Pose, Puppet } from "./puppet.ts";
import { createRick } from "./rick.ts";

// The engine that moves a character. Everything about one character's artwork is in morty.ts or rick.ts.
const PUPPETS: Record<Character, () => Puppet> = { morty: createMorty, rick: createRick };

const BLEND_SECONDS = 0.18;
/** The raised arm is a separate drawing that swaps in at once, so it is cross-faded. */
const ARM_FADE_SECONDS = 0.16;
/** The view starts to widen this long before the hand appears. */
const HAND_DELAY = 0.45;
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
  /** Shows this character. Each file is downloaded once. */
  load(who: Character): Promise<void>;
  setEmotion(e: Emotion): void;
  /** Plays one hand movement, or lowers the hand early when given null. */
  gesture(g: AnyGesture | null): void;
  /** Called every frame for the mouth. Return null to rest (closed or smiling). */
  onMouth(read: (dt: number) => Shape | null): void;
  state(): { emotion: Emotion; shape: Shape | null; gesture: AnyGesture | null; gaze: number };
};

export async function createRig(canvas: HTMLCanvasElement): Promise<Rig> {
  const rive = await RiveFactory({ locateFile: () => "/rive.wasm" });
  const renderer = rive.makeRenderer(canvas);
  // A second picture without the raised hand, only drawn while the arms cross-fade.
  const under = document.createElement("canvas");
  const underRenderer = rive.makeRenderer(under);
  async function open(who: Character) {
    const puppet = PUPPETS[who]();
    const response = await fetch(puppet.url);
    if (!response.ok) throw new Error("Could not load the character");
    const file = await rive.load(new Uint8Array(await response.arrayBuffer()));
    // Not every pose can be undone, so every new emotion starts from a clean copy of
    // the artboard. The file itself loads only once.
    return { puppet, freshStage() {
      const artboard = file.artboardByName(puppet.artboard);
      if (!artboard) throw new Error(`No artboard called ${puppet.artboard}`);
      const clips = new Map(puppet.used.map((i) => [i, new rive.LinearAnimationInstance(artboard.animationByIndex(i), artboard)]));
      return { artboard, clips, delete() { clips.forEach((c) => c.delete()); artboard.delete(); } };
    } };
  }
  type Cast = Awaited<ReturnType<typeof open>>;
  const casts = new Map<Character, Promise<Cast>>();
  let wanted: Character | null = null;
  let puppet: Puppet;
  let freshStage: Cast["freshStage"];
  let stage: ReturnType<Cast["freshStage"]> | null = null;
  const apply = ({ animation, time }: Pose, mix = 1) => {
    const clip = stage!.clips.get(animation)!;
    clip.time = time;
    clip.apply(mix);
  };

  let emotion: Emotion = "neutral";
  let blend = 1;
  let hand: { gesture: AnyGesture; at: number; end: number } | null = null;
  let reach = 0; // 0: normal view, 1: widened for the hand
  let readMouth: (dt: number) => Shape | null = () => null;
  let shape: Shape | null = null;
  let last = performance.now();
  let idle = 0;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  function frame(now: number) {
    requestAnimationFrame(frame);
    if (!stage) return;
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

    if (puppet.needsFresh?.()) { stage.delete(); stage = freshStage(); }
    // Later layers win: breathing, arm down, face, hand, mouth. The hand must come after
    // the face, because Morty's blink animation also holds the arm down.
    apply(puppet.breath(idle));
    apply(puppet.armDown(idle));
    puppet.face(apply, { emotion, blend, dt, idle, shape, calm: calm.matches });
    const moving = hand && handShown > 0 && puppet.hands[hand.gesture];
    if (hand && moving) apply({ animation: moving.animation, time: handTime(moving.steps, hand.at) });
    apply(shape === null ? puppet.rest[emotion] : puppet.mouths[shape]);
    stage.artboard.advance(dt);

    const scale = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * scale);
    const h = Math.round(canvas.clientHeight * scale);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    const wide = smooth(reach);
    const between = (side: keyof Box) => puppet.frame[side] + (puppet.handFrame[side] - puppet.frame[side]) * wide;
    const view: Box = { minX: between("minX"), minY: between("minY"), maxX: between("maxX"), maxY: between("maxY") };
    // On a wide screen, zoom out until the face, or the raised hand, fits from top to bottom.
    // The page paints the character's own background color in the space at the sides.
    const tall = (view.maxY - view.minY) * (0.72 + 0.04 * wide);
    const extra = (tall * w) / h - (view.maxX - view.minX);
    if (extra > 0) { view.minX -= extra / 2; view.maxX += extra / 2; view.maxY = view.minY + tall; }
    const draw = (to: typeof renderer) => {
      to.clear();
      to.save();
      to.align(rive.Fit.cover, rive.Alignment.topCenter, { minX: 0, minY: 0, maxX: w, maxY: h }, view);
      stage!.artboard.draw(to);
      to.restore();
      to.flush();
    };
    draw(renderer);
    const fading = handShown > 0 && handShown < 1;
    if (fading) {
      if (under.width !== w || under.height !== h) [under.width, under.height] = [w, h];
      apply(puppet.armDown(idle)); // leaves the face alone
      apply(shape === null ? puppet.rest[emotion] : puppet.mouths[shape]);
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
  function restart() {
    if (!freshStage) return;
    blend = 0;
    stage?.delete();
    stage = freshStage();
    puppet.reset(apply);
  }

  return {
    async load(who) {
      wanted = who;
      let cast = casts.get(who);
      if (!cast) { cast = open(who); casts.set(who, cast); cast.catch(() => casts.delete(who)); }
      const next = await cast;
      if (wanted !== who) return; // someone else was picked while this one loaded
      ({ puppet, freshStage } = next);
      hand = null;
      restart();
    },
    setEmotion(e) { if (e === emotion) return; emotion = e; restart(); },
    gesture(g) {
      const next = g && puppet.hands[g];
      if (g && !next) return; // this character has no such movement
      if (g && next && !calm.matches) hand = { gesture: g, at: -HAND_DELAY, end: next.steps.at(-1)![0] };
      else if (hand) hand.end = Math.min(hand.end, hand.at + ARM_FADE_SECONDS * Math.max(0, Math.min(1, hand.at / ARM_FADE_SECONDS)));
    },
    onMouth(read) { readMouth = read; },
    state: () => ({ emotion, shape, gesture: hand && hand.gesture, gaze: puppet ? puppet.gaze() : 0 }),
  };
}

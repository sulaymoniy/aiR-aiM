// What the animation engine (rig.ts) needs to know about a character.
import type { Emotion } from "../shared/types.ts";
import type { Gesture } from "./gesture.ts";
import type { Shape } from "./mouth.ts";

/** One moment of one animation. The animations in the files have no names, only numbers. */
export type Pose = { animation: number; time: number };
export type Apply = (pose: Pose, mix?: number) => void;
export type Box = { minX: number; minY: number; maxX: number; maxY: number };
export type Look = { emotion: Emotion; blend: number; dt: number; idle: number; shape: Shape | null; calm: boolean };

export type Hand = { animation: number; steps: [number, number][] };

export type Puppet = {
  url: string;
  artboard: string;
  /** Every animation number used below. */
  used: number[];
  breath(idle: number): Pose;
  /** Puts the arm down. Applied in every frame, before any hand movement. */
  armDown(idle: number): Pose;
  /** Eyes, lids and brows. Called in every frame. */
  face(apply: Apply, look: Look): void;
  /** Called when the emotion changes and the artwork starts fresh. */
  reset(apply: Apply): void;
  /** True once when the next frame should start from clean artwork, without a new emotion. */
  needsFresh?(): boolean;
  /** 0: looks at the child, 1: looks away. For testing. */
  gaze(): number;
  mouths: Record<Shape, Pose>;
  /** The mouth when silent. */
  rest: Record<Emotion, Pose>;
  /** Steps of [seconds since the hand appeared, time inside the animation]. */
  hands: Record<Gesture, Hand> & { think?: Hand };
  /** The part of the artboard to show, normally and while a hand is up. */
  frame: Box;
  handFrame: Box;
};

export const smooth = (x: number) => x * x * (3 - 2 * x);
/** Where a movement is after t seconds. */
export function handTime(steps: [number, number][], t: number): number {
  const i = steps.findIndex(([at]) => at > t);
  if (i < 0) return steps.at(-1)![1];
  if (i === 0) return steps[0]![1];
  const [[t0, a], [t1, b]] = [steps[i - 1]!, steps[i]!];
  const x = (t - t0) / (t1 - t0);
  return a + (b - a) * (steps.length > 2 ? smooth(x) : x); // the scratch already has its own easing
}

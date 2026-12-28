import RiveFactory from "@rive-app/canvas-advanced";
import type { Emotion } from "../shared/types.ts";
import type { Shape } from "./mouth.ts";

/*
 * WHERE THE ARTWORK LIVES IN morty.riv (the animations have no names, only numbers).
 * If you add something in the Rive editor, change the numbers here.
 *
 * Animation 2 is a strip of mouths, one every 0.25 s, that leaves the eyes alone.
 */
const ARTBOARD = "Artboard 2";
type Pose = { animation: number; time: number };
const mouth = (time: number): Pose => ({ animation: 2, time });
const SMILE = mouth(2.35);
const MOUTHS: Record<Shape, Pose> = { closed: mouth(0.08), o: mouth(0.35), teeth: mouth(0.62), mid: mouth(1.37), wide: mouth(1.62) };
const RESET: Pose = { animation: 0, time: 2.5 }; // plain face, eyes straight ahead
const LIDS_OPEN: Pose = { animation: 7, time: 0 }; // undoes HALF_BLINK
const HALF_BLINK: Pose = { animation: 1, time: 0 };
const FACES: Record<Emotion, { face: Pose; rest: Pose }> = {
  neutral: { face: RESET, rest: MOUTHS.closed },
  happy: { face: RESET, rest: SMILE },
  curious: { face: { animation: 5, time: 0 }, rest: MOUTHS.closed },
  surprised: { face: { animation: 6, time: 0 }, rest: SMILE },
  bored: { face: { animation: 1, time: 0 }, rest: MOUTHS.closed },
  annoyed: { face: { animation: 3, time: 0 }, rest: MOUTHS.closed },
};
const GLANCE_SECONDS = 1.15; // animation 0 looks around during this part
const BLEND_SECONDS = 0.18;
/** The character stands left of the middle of the artboard, so frame the part around him. */
const FRAME = { minX: 0, minY: 0, maxX: 1050, maxY: 1468 };

export type Rig = {
  setEmotion(e: Emotion): void;
  /** Called every frame for the mouth. Return null to rest (closed or smiling). */
  onMouth(read: (dt: number) => Shape | null): void;
  state(): { emotion: Emotion; shape: Shape | null };
};

export async function createRig(canvas: HTMLCanvasElement): Promise<Rig> {
  const [rive, response] = await Promise.all([RiveFactory({ locateFile: () => "/rive.wasm" }), fetch("/morty.riv")]);
  if (!response.ok) throw new Error("Could not load the character");
  const file = await rive.load(new Uint8Array(await response.arrayBuffer()));
  const renderer = rive.makeRenderer(canvas);
  // No animation in the file puts the eyebrows fully back, so every new emotion
  // starts from a clean copy of the artboard. The file itself loads only once.
  function freshStage() {
    const artboard = file.artboardByName(ARTBOARD);
    if (!artboard) throw new Error(`No artboard called ${ARTBOARD}`);
    const clips = new Map([0, 1, 2, 3, 5, 6, 7].map((i) => [i, new rive.LinearAnimationInstance(artboard.animationByIndex(i), artboard)]));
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
  let readMouth: (dt: number) => Shape | null = () => null;
  let shape: Shape | null = null;
  let last = performance.now();
  let idle = 0;
  let nextBlink = 3;
  let glance = -1;
  let nextGlance = 7;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  function frame(now: number) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    idle += dt;
    blend = Math.min(1, blend + dt / BLEND_SECONDS);
    shape = readMouth(dt);

    const look = FACES[emotion];
    const open = emotion === "neutral" || emotion === "happy";
    if (open) { apply(LIDS_OPEN); apply(RESET); }
    if (!open) apply(look.face, blend);
    else if (blend === 1 && !calm.matches) {
      if (shape === null && glance < 0 && idle > nextGlance) glance = 0;
      if (glance >= 0) {
        glance += dt;
        if (glance >= GLANCE_SECONDS || shape !== null) { glance = -1; nextGlance = idle + 6 + Math.random() * 6; }
        else apply({ animation: 0, time: glance });
      }
      if (idle > nextBlink) {
        apply(HALF_BLINK);
        if (idle > nextBlink + 0.13) nextBlink = idle + 2.5 + Math.random() * 3.5;
      }
    }
    apply(shape === null ? look.rest : MOUTHS[shape]);
    stage.artboard.advance(dt);

    const scale = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * scale);
    const h = Math.round(canvas.clientHeight * scale);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    renderer.clear();
    renderer.save();
    renderer.align(rive.Fit.cover, rive.Alignment.topCenter, { minX: 0, minY: 0, maxX: w, maxY: h }, FRAME);
    stage.artboard.draw(renderer);
    renderer.restore();
    renderer.flush();
    rive.resolveAnimationFrame();
  }
  requestAnimationFrame(frame);

  return {
    setEmotion(e) { if (e === emotion) return; emotion = e; blend = 0; stage.delete(); stage = freshStage(); },
    onMouth(read) { readMouth = read; },
    state: () => ({ emotion, shape }),
  };
}

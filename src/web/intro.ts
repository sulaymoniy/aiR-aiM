import RiveFactory, { type FileAsset } from "@rive-app/canvas-advanced";
import { setSession } from "./voice.ts";

// The opening: START, then intro.riv, then the app. A tap during the intro skips it.

/** The file shows the Rive logo, plays the intro once and then repeats. This is just before the repeat (5.6). */
const LENGTH = 5.45;
/** The intro and its sound begin together, right after the Rive logo. */
const SOUND_AT = 2.28;
/** The part of the 500 x 500 artboard that is always in view. The logo is in its middle. */
const VIEW = { minX: 155, minY: 195, maxX: 345, maxY: 305 };
const MAX_SCALE = 4;
const MAX_WAIT = 8000; // on slow internet, go on without the intro

async function open(canvas: HTMLCanvasElement) {
  const [rive, bytes] = await Promise.all([
    RiveFactory({ locateFile: () => "/rive.wasm" }),
    fetch("/intro.riv").then((r) => { if (!r.ok) throw new Error("No intro"); return r.arrayBuffer(); }),
  ]);
  // Rive mixes sound on the same thread that draws, so it starts late and skips.
  // Take the sound out of the file and let the browser play it instead.
  let sound: Promise<AudioBuffer | null> = Promise.resolve(null);
  const loader = new rive.CustomFileAssetLoader({
    loadContents(asset: FileAsset, data: Uint8Array) {
      if (!asset.isAudio) return false;
      sound = new OfflineAudioContext(2, 48_000, 48_000).decodeAudioData(new Uint8Array(data).buffer).catch(() => null);
      return true;
    },
  });
  const file = await rive.load(new Uint8Array(bytes), loader);
  const music = await sound;
  const renderer = rive.makeRenderer(canvas);
  return (ctx: AudioContext | null, done: () => void) => {
    const volume = ctx?.createGain();
    let started = false;
    /** Starts the sound at its moment, or in the middle if the browser woke up late. */
    const playSound = (time: number) => {
      if (started || !ctx || !volume || !music || ctx.state !== "running") return;
      started = true;
      const source = ctx.createBufferSource();
      source.buffer = music;
      source.connect(volume).connect(ctx.destination);
      const wait = SOUND_AT - time - (ctx.outputLatency || 0);
      source.start(ctx.currentTime + Math.max(0, wait), Math.max(0, -wait));
    };
    const artboard = file.artboardByIndex(0);
    const machine = new rive.StateMachineInstance(artboard.stateMachineByIndex(0), artboard);
    const start = performance.now();
    let last = start;
    let over = false;
    const stop = () => {
      if (over) return;
      over = true; // the last picture stays, so it can fade out
      volume?.gain.setTargetAtTime(0, ctx!.currentTime, 0.03); // no click when it is skipped
      machine.delete();
      artboard.delete();
    };
    const frame = () => {
      if (over) return;
      const now = performance.now();
      if ((now - start) / 1000 >= LENGTH) { stop(); done(); return; }
      playSound((now - start) / 1000);
      machine.advanceAndApply((now - last) / 1000);
      last = now;
      // Drawn at the full sharpness of the screen.
      const dpr = Math.min(devicePixelRatio || 1, 3);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const scale = Math.min(w / (VIEW.maxX - VIEW.minX), h / (VIEW.maxY - VIEW.minY), MAX_SCALE * dpr);
      const x = (VIEW.minX + VIEW.maxX) / 2, y = (VIEW.minY + VIEW.maxY) / 2;
      renderer.clear();
      renderer.save();
      renderer.align(rive.Fit.fill, rive.Alignment.center, { minX: 0, minY: 0, maxX: w, maxY: h },
        { minX: x - w / 2 / scale, minY: y - h / 2 / scale, maxX: x + w / 2 / scale, maxY: y + h / 2 / scale });
      artboard.draw(renderer);
      renderer.restore();
      renderer.flush();
      rive.resolveAnimationFrame();
      requestAnimationFrame(frame);
    };
    frame();
    return stop;
  };
}

export function setUpIntro() {
  const intro = document.getElementById("intro")!;
  const main = document.querySelector("main")!;
  const ready = open(document.getElementById("movie") as HTMLCanvasElement);
  ready.catch(() => {}); // handled after START
  let stop = () => {};
  let ctx: AudioContext | null = null;
  const playing = () => document.body.dataset.intro === "play";
  const finish = () => {
    if (!playing()) return;
    document.body.dataset.intro = "done";
    stop();
    main.inert = false;
    setTimeout(() => { void ctx?.close().catch(() => {}); }, 500);
  };
  document.getElementById("begin")!.addEventListener("click", async (e) => {
    e.stopPropagation(); // this tap must not count as a skip
    document.body.dataset.intro = "play";
    // Phones only allow sound that is switched on inside the tap itself.
    try { setSession("playback"); ctx = new AudioContext(); void ctx.resume().catch(() => {}); } catch { /* no sound, still an intro */ }
    const slow = setTimeout(finish, MAX_WAIT);
    try {
      const play = await ready;
      clearTimeout(slow);
      if (playing()) stop = play(ctx, finish);
    } catch { finish(); } // never leave anyone stuck here
  });
  intro.addEventListener("click", finish);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") finish(); });
}

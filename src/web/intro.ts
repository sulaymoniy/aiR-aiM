import RiveFactory from "@rive-app/canvas-advanced";

// The opening: START, then intro.riv, then the app. A tap during the intro skips it.

/** The file shows the Rive logo, plays the intro once and then repeats. This is just before the repeat (5.6). */
const LENGTH = 5.45;
/** The part of the 500 x 500 artboard that is always in view. The logo is in its middle. */
const VIEW = { minX: 110, minY: 170, maxX: 390, maxY: 330 };
const MAX_SCALE = 4;
const MAX_WAIT = 8000; // on slow internet, go on without the intro

async function open(canvas: HTMLCanvasElement) {
  const [rive, bytes] = await Promise.all([
    RiveFactory({ locateFile: () => "/rive.wasm" }),
    fetch("/intro.riv").then((r) => { if (!r.ok) throw new Error("No intro"); return r.arrayBuffer(); }),
  ]);
  const file = await rive.load(new Uint8Array(bytes));
  const renderer = rive.makeRenderer(canvas);
  return (done: () => void) => {
    const artboard = file.artboardByIndex(0);
    const machine = new rive.StateMachineInstance(artboard.stateMachineByIndex(0), artboard);
    const start = performance.now();
    let last = start;
    let over = false;
    const stop = () => {
      if (over) return;
      over = true; // the last picture stays, so it can fade out
      artboard.volume = 0;
      machine.delete();
      artboard.delete();
    };
    const frame = () => {
      if (over) return;
      const now = performance.now();
      if ((now - start) / 1000 >= LENGTH) { stop(); done(); return; }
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
  const playing = () => document.body.dataset.intro === "play";
  const finish = () => {
    if (!playing()) return;
    document.body.dataset.intro = "done";
    stop();
    main.inert = false;
  };
  document.getElementById("begin")!.addEventListener("click", async (e) => {
    e.stopPropagation(); // this tap must not count as a skip
    document.body.dataset.intro = "play";
    const slow = setTimeout(finish, MAX_WAIT);
    try {
      const play = await ready;
      clearTimeout(slow);
      if (playing()) stop = play(finish);
    } catch { finish(); } // never leave anyone stuck here
  });
  intro.addEventListener("click", finish);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") finish(); });
}

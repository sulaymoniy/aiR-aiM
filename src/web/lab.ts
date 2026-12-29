// Local-only page for inspecting the .riv files. It is not served in production.
// Add ?rick to the address for Rick.
import RiveFactory from "@rive-app/canvas-advanced";

const rive = await RiveFactory({ locateFile: () => "/rive.wasm" });
const bytes = new Uint8Array(await (await fetch(location.search === "?rick" ? "/rick_complete.riv" : "/morty_complete.riv")).arrayBuffer());
const file = await rive.load(bytes);
const artboard = file.artboardByIndex(0).name;
const count = file.artboardByIndex(0).animationCount();

/** The runtime has these on the animation itself, but its type file does not list them. */
type Timing = { name: string; duration: number; fps: number; loopValue: number; speed: number; workStart: number; workEnd: number };
const timing = (animation: unknown) => animation as Timing;

/** Draws one still: each layer is [animation index, time in seconds, mix]. */
function still(layers: [number, number, number][], w = 173, h = 196, canvas?: HTMLCanvasElement) {
  const c = canvas ?? Object.assign(document.createElement("canvas"), { width: w, height: h });
  const renderer = rive.makeRenderer(c);
  const ab = file.artboardByName(artboard)!;
  for (const [i, t, mix] of layers) {
    const inst = new rive.LinearAnimationInstance(ab.animationByIndex(i), ab);
    inst.time = t;
    inst.apply(mix);
    inst.delete();
  }
  ab.advance(0);
  renderer.clear();
  renderer.save();
  renderer.align(rive.Fit.contain, rive.Alignment.center, { minX: 0, minY: 0, maxX: c.width, maxY: c.height }, ab.bounds);
  ab.draw(renderer);
  renderer.restore();
  renderer.flush();
  rive.resolveAnimationFrame();
  ab.delete();
  return c;
}

const info: unknown[] = [];
for (let a = 0; a < file.artboardCount(); a++) {
  const ab = file.artboardByIndex(a);
  const anims = [];
  for (let i = 0; i < ab.animationCount(); i++) {
    const n = timing(ab.animationByIndex(i));
    anims.push({ i, name: n.name, frames: n.duration, fps: n.fps, loop: n.loopValue, speed: n.speed, ws: n.workStart, we: n.workEnd });
  }
  const sms = [];
  for (let i = 0; i < ab.stateMachineCount(); i++) {
    const s = new rive.StateMachineInstance(ab.stateMachineByIndex(i), ab);
    sms.push({ name: s.name, inputs: s.inputCount() });
  }
  info.push({ artboard: ab.name, bounds: ab.bounds, anims, sms });
}
document.querySelector("#info")!.textContent = JSON.stringify(info, null, 1);

const main = document.querySelector<HTMLCanvasElement>("#main")!;
let playing = 0;
function play(i: number) {
  const id = ++playing;
  const start = performance.now();
  const probe = file.artboardByName(artboard)!;
  const n = timing(probe.animationByIndex(i));
  const len = Math.max(n.duration / n.fps, 0.001);
  const tick = (now: number) => {
    if (id !== playing) return;
    still([[i, ((now - start) / 1000) % len, 1]], 0, 0, main);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
for (let i = 0; i < count; i++) {
  const b = document.createElement("button");
  b.textContent = `Animation ${i}`;
  b.onclick = () => play(i);
  document.querySelector("#buttons")!.append(b);
}

function grid(cells: { label: string; layers: [number, number, number][] }[], w = 173, h = 196) {
  const g = document.querySelector("#grid")!;
  g.replaceChildren(...cells.map(({ label, layers }) => {
    const f = document.createElement("figure");
    const cap = document.createElement("figcaption");
    cap.textContent = label;
    f.append(still(layers, w, h), cap);
    return f;
  }));
}
Object.assign(window, { lab: { still, grid, play, info, file, rive } });
grid(Array.from({ length: count }, (_, i) => ({ label: String(i), layers: [[i, 0, 1]] })));

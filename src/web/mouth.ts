// Turns loudness into mouth shapes. No browser code here, so it is easy to test.
export type Shape = "closed" | "o" | "teeth" | "mid" | "wide";

const HOLD = 0.075; // seconds a shape stays before it may change, to avoid flicker
const SILENCE = 0.012;

export function createMouth() {
  let level = 0;
  let peak = 0.08;
  let shape: Shape = "closed";
  let since = 1;
  return {
    /** loudness: RMS of the sound playing now. bright: 0..1 share of hissy, high sound. */
    update(loudness: number, bright: number, dt: number): Shape {
      // Open quickly, close a little more slowly, like a real jaw.
      level += (loudness - level) * (1 - Math.exp(-dt / (loudness > level ? 0.02 : 0.05)));
      peak = Math.max(0.08, level, peak * Math.exp(-dt / 4)); // adapts to quiet and loud voices
      since += dt;
      const r = level / peak;
      const next: Shape = level < SILENCE || r < 0.1 ? "closed"
        : bright > 0.45 ? "teeth"
        : r < 0.32 ? "o"
        : r < 0.5 ? "teeth"
        : r < 0.74 ? "mid" : "wide";
      if (next !== shape && since >= HOLD) { shape = next; since = 0; }
      return shape;
    },
    stop() { level = 0; since = 1; shape = "closed"; },
  };
}

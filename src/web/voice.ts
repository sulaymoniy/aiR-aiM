import { createMouth, type Shape } from "./mouth.ts";

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };
/** On iPhone this keeps sound on with the silent switch, and allows the mic when needed. */
export const setSession = (type: "playback" | "play-and-record") => {
  const session = (navigator as AudioSessionNavigator).audioSession;
  if (session) session.type = type;
};

/** Plays Morty's speech and reports the mouth shape for the sound playing right now. */
export function createSpeaker() {
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0;
  analyser.connect(ctx.destination);
  const wave = new Float32Array(analyser.fftSize);
  const spectrum = new Float32Array(analyser.frequencyBinCount);
  const mouth = createMouth();
  let source: AudioBufferSourceNode | null = null;

  function stop() {
    const s = source;
    source = null;
    mouth.stop();
    s?.stop();
  }
  return {
    context: ctx,
    /** Must be called from a tap, or browsers keep the sound blocked. */
    unlock() {
      setSession("playback");
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, 22050);
      s.connect(ctx.destination);
      s.start();
      return ctx.resume();
    },
    decode: (data: ArrayBuffer) => ctx.decodeAudioData(data),
    stop,
    async play(buffer: AudioBuffer): Promise<void> {
      stop();
      setSession("playback");
      if (ctx.state !== "running") await ctx.resume();
      await new Promise<void>((resolve) => {
        const s = ctx.createBufferSource();
        s.buffer = buffer;
        s.connect(analyser);
        s.onended = () => { if (source === s) { source = null; mouth.stop(); } resolve(); };
        source = s;
        s.start();
      });
    },
    mouth(dt: number): Shape | null {
      if (!source || ctx.state !== "running") return null;
      analyser.getFloatTimeDomainData(wave);
      let sum = 0;
      for (const x of wave) sum += x * x;
      analyser.getFloatFrequencyData(spectrum);
      const split = Math.round(3500 / (ctx.sampleRate / analyser.fftSize));
      let low = 0, high = 0;
      for (let i = 1; i < spectrum.length; i++) {
        const power = 10 ** (spectrum[i]! / 10);
        if (i < split) low += power; else high += power;
      }
      return mouth.update(Math.sqrt(sum / wave.length), high / (low + high || 1), dt);
    },
  };
}
export type Speaker = ReturnType<typeof createSpeaker>;

export type Recording = { finish(): void; cancel(): void; result: Promise<Blob | null> };
const PAUSE_SECONDS = 2.2; // children pause to think, so wait a while before stopping
const NOTHING_SECONDS = 9;
const MAX_SECONDS = 30;

/**
 * Records one turn. Gives null if nobody spoke. The mic is released afterwards.
 * Uses the audio context unlocked by the first tap: phones keep a new one asleep
 * when no tap is involved, and then nobody would ever be heard.
 */
export async function record(ctx: AudioContext, onLevel: (level: number) => void): Promise<Recording> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new DOMException("No mic support", "NotSupportedError");
  setSession("play-and-record");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 48_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

  if (ctx.state !== "running") await ctx.resume().catch(() => {});
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  const input = ctx.createMediaStreamSource(stream);
  input.connect(analyser); // never connected to the speakers
  const wave = new Float32Array(analyser.fftSize);
  let time = 0, spoken = 0, quiet = 0, noise = 0.01, cancelled = false, last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;
    time += dt;
    analyser.getFloatTimeDomainData(wave);
    let sum = 0;
    for (const x of wave) sum += x * x;
    const rms = Math.sqrt(sum / wave.length);
    // Learn the room's background noise, then count anything clearly above it as speech.
    noise = Math.min(0.03, rms < noise ? rms * 0.3 + noise * 0.7 : noise * (1 + 0.1 * dt));
    const talking = rms > Math.max(0.012, noise * 2.5);
    if (talking) { spoken += dt; quiet = 0; } else quiet += dt;
    onLevel(Math.min(1, rms * 9));
    if ((spoken > 0.25 && quiet > PAUSE_SECONDS) || (spoken <= 0.25 && time > NOTHING_SECONDS) || time > MAX_SECONDS) finish();
  }, 50);
  const finish = () => { if (recorder.state !== "inactive") recorder.stop(); };

  const result = new Promise<Blob | null>((resolve) => {
    recorder.onstop = () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      input.disconnect();
      onLevel(0);
      setSession("playback");
      resolve(cancelled || spoken <= 0.25 || !chunks.length ? null : new Blob(chunks, { type: recorder.mimeType || type || "audio/webm" }));
    };
  });
  stream.getAudioTracks()[0]?.addEventListener("ended", finish); // mic unplugged
  recorder.start(250);
  return { finish, cancel() { cancelled = true; finish(); }, result };
}

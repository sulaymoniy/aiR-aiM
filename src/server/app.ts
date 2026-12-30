import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { CHARACTERS, DEBATE_ROUNDS, type Turn } from "../shared/types.ts";
import { createClaude, type Think } from "./claude.ts";
import type { Config } from "./config.ts";
import { createFish } from "./fish.ts";
import { mockThink } from "./mock.ts";
import { splitSpeech, tidy, withVoice, soften } from "./reply.ts";
import { createDailyLimit, createSigner, sameText } from "./security.ts";

const ChatBody = z.object({
  who: z.enum(CHARACTERS).default("morty"),
  grade: z.enum(["4", "7", "fight"]),
  /** The browser allows a correction in at most 1 answer in 5. */
  mayCorrect: z.boolean().default(true),
  /** The browser allows a big feeling in at most 1 answer in 4. */
  mayFeelBig: z.boolean().default(true),
  recentOpeners: z.array(z.string().max(600)).max(8).default([]),
  // Alternates character, child, character, child. Empty means "please start".
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(600) })).max(24)
    .refine((m) => m.every((x, i) => x.role === (i % 2 ? "user" : "assistant")) && m.length % 2 === 0),
});
const MAX_WORDS = { "4": 400, "7": 400, fight: 600 }; // letters in one answer; debaters talk longer
const SpeechBody = z.object({ token: z.string().max(3000), slow: z.boolean().default(false) });

const root = fileURLToPath(new URL("../..", import.meta.url));

export function createApp(config: Config, overrides: { think?: Think } = {}) {
  const app = express();
  const signer = createSigner(config);
  const fish = config.fishKey && config.fishVoiceId ? createFish(config) : null;
  const think = overrides.think ?? (config.anthropicKey ? createClaude(config) : mockThink);
  const takeDaily = createDailyLimit(config.dailyTurns);
  // One turn can use up to 4 speech pieces, plus replays at the slower speed.
  const takeDailySpeech = createDailyLimit(config.dailyTurns * 8);
  const takeDailyListen = createDailyLimit(config.dailyTurns * 2);

  app.disable("x-powered-by");
  app.set("trust proxy", config.production ? 1 : false); // Railway puts one proxy in front
  app.use((_req, res, next) => {
    res.set({
      "Content-Security-Policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      "Permissions-Policy": "microphone=(self), camera=(), geolocation=()",
      "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex",
    });
    next();
  });
  app.get("/health", (_req, res) => { res.json({ ok: true }); });

  const limit = (max: number, minutes: number) => rateLimit({
    windowMs: minutes * 60_000, limit: max, standardHeaders: true, legacyHeaders: false,
    message: { error: "slow_down" },
  });
  const cookie = (header = "") => header.split(/;\s*/).find((c) => c.startsWith("family="))?.slice(7);
  const allowed = (header?: string) => !config.accessCode || signer.isSession(cookie(header));
  const family: RequestHandler = (req, res, next) => {
    if (allowed(req.headers.cookie)) next();
    else res.status(401).json({ error: "locked" });
  };
  const json = express.json({ limit: "40kb" });
  const hasRick = !fish || Boolean(config.rickVoiceId);
  const noStore: RequestHandler = (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); };
  app.use("/api", noStore);

  app.get("/api/session", (req, res) => {
    const open = allowed(req.headers.cookie);
    res.json({ open, ...(open && { rick: hasRick, mockChat: think === mockThink, mockVoice: !fish }) });
  });
  app.post("/api/login", limit(10, 15), json, (req, res) => {
    const code: unknown = req.body?.code;
    if (!config.accessCode || typeof code !== "string" || !sameText(code.trim(), config.accessCode)) {
      res.status(401).json({ error: "wrong_code" });
      return;
    }
    res.cookie("family", signer.session(), { httpOnly: true, sameSite: "strict", secure: config.production, maxAge: 30 * 86_400_000, path: "/" });
    res.json({ ok: true });
  });

  app.post("/api/chat", family, limit(20, 1), json, async (req, res) => {
    const body = ChatBody.safeParse(req.body);
    if (!body.success) { res.status(400).json({ error: "bad_message" }); return; }
    const { who, grade, messages } = body.data;
    if (messages.some((m) => m.role === "user" && m.content.length > MAX_WORDS[grade])) { res.status(400).json({ error: "bad_message" }); return; }
    if (grade === "fight" && messages.length > DEBATE_ROUNDS * 2) { res.status(400).json({ error: "bad_message" }); return; }
    if (who === "rick" && !hasRick) { res.status(400).json({ error: "bad_message" }); return; }
    if (!takeDaily()) { res.status(429).json({ error: "daily_limit" }); return; }
    const draft = tidy(await think(body.data));
    const { mayFeelBig } = body.data;
    if (!mayFeelBig) draft.emotion = soften(draft.emotion);
    if (!draft.reply) throw new Error("Empty reply");
    const turn: Turn = { ...draft, score: draft.score ?? null, speech: splitSpeech(draft.reply).map((t) => signer.speech(`${who}:${withVoice(t, mayFeelBig ? draft.emotion : "neutral")}`)) };
    res.json(turn);
  });

  // Only speaks text this server wrote, so nobody can use it as a free voice generator.
  app.post("/api/speech", family, limit(90, 1), json, async (req, res) => {
    const body = SpeechBody.safeParse(req.body);
    // The signed text starts with who says it.
    const [, who, text] = (body.success && signer.readSpeech(body.data.token)?.match(/^(morty|rick):([^]+)$/)) || [];
    if (!body.success || !text) { res.status(400).json({ error: "bad_speech" }); return; }
    if (!fish) { res.type("audio/wav").send(await readFile(`${root}/assets/sample.wav`)); return; }
    if (!takeDailySpeech()) { res.status(429).json({ error: "daily_limit" }); return; }
    const audio = await fish.speak(text, body.data.slow, who === "rick" ? "rick" : "morty");
    if (!audio.body) throw new Error("Fish Audio sent no audio");
    res.type("audio/mpeg");
    await pipeline(Readable.fromWeb(audio.body as import("node:stream/web").ReadableStream), res);
  });

  app.post("/api/listen", family, limit(20, 1), express.raw({ type: "audio/*", limit: "3mb" }), async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length < 1000) { res.status(400).json({ error: "no_audio" }); return; }
    if (!fish) { res.json({ text: "Yesterday I goed to park", mock: true }); return; }
    if (!takeDailyListen()) { res.status(429).json({ error: "daily_limit" }); return; }
    res.json({ text: (await fish.transcribe(req.body, req.headers["content-type"] ?? "audio/webm")).slice(0, 600) });
  });
  app.use("/api", (_req, res) => { res.status(404).json({ error: "not_found" }); });

  for (const file of ["morty_complete.riv", "rick_complete.riv"])
    app.get(`/${file}`, family, (_req, res) => { res.set("Cache-Control", "private, max-age=3600").type("application/octet-stream").sendFile(`${root}/dist/${file}`); });
  app.use(express.static(`${root}/dist/public`, { maxAge: 0 }));

  const onError: ErrorRequestHandler = (err, req, res, _next) => {
    // Only errors about the browser's own request (too big, broken JSON) keep their status.
    const status = err?.expose === true && typeof err.status === "number" ? err.status : 502;
    // Log the kind of failure only, never what the child said.
    if (status >= 500) console.error(`${req.path}: ${err?.name ?? "Error"} ${err?.status ?? (String(err?.message).startsWith("Fish") || String(err?.message).startsWith("Claude") ? err.message : "")}`);
    if (res.headersSent) { res.destroy(); return; }
    res.status(status).json({ error: status === 413 ? "too_long" : status < 500 ? "bad_message" : "upstream" });
  };
  app.use(onError);
  return app;
}

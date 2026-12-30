import { DEBATE_ROUNDS, type Character, type ChatMessage, type Level, type Score, type Turn } from "../shared/types.ts";
import { createGestures, type Gesture } from "./gesture.ts";
import { createCorrectionPace, createFeelingPace, createNosePace } from "./pace.ts";
import { setUpIntro } from "./intro.ts";
import { createRig, type Rig } from "./rig.ts";
import { setRollingText, setUpRolling } from "./roll.ts";
import { createSpeaker, record, type Recording, type Speaker } from "./voice.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = {
  canvas: $<HTMLCanvasElement>("stage"), status: $("status"), code: $<HTMLInputElement>("code"), codeNote: $("code-note"),
  talk: $<HTMLButtonElement>("talk"), startNote: $("start-note"), caption: $("caption"), heard: $("heard"), note: $("note"),
  fix: $("fix"), fixOld: $("fix-old"), fixNew: $("fix-new"), fixWhy: $("fix-why"), replay: $<HTMLButtonElement>("replay"),
  slow: $<HTMLButtonElement>("slow"), mic: $<HTMLButtonElement>("mic"), micText: $("mic-text"), typed: $<HTMLInputElement>("typed"),
  mock: $("mock"), who: $("who"), round: $("round"), score: $("score"), levels: $("levels"), levelHint: $("level-hint"),
};

type State = "idle" | "listening" | "thinking" | "speaking";
const STATUS: Record<State, string> = { idle: "Tap Talk to chat", listening: "Your turn", thinking: "Thinking", speaking: "Talking" };
const MESSAGES: Record<string, string> = {
  slow_down: "Whoa, that was fast! Wait a few seconds and try again.",
  daily_limit: "NAME is all talked out for today. Come back tomorrow!",
  too_long: "That was a long one! Try saying a shorter part.",
  offline: "I can't reach the ship. Check the internet and try again.",
  no_sound: "I didn't hear anything. Tap Talk when you're ready, or type.",
  mic_blocked: "The microphone is blocked. Ask a grown-up to allow it in the browser settings, or type below.",
  mic_missing: "I can't find a microphone here. You can type below.",
  no_voice: "NAME lost his voice for a second. You can read his words and keep going.",
  locked: "The ship locked itself. Reload the page and type the family code.",
};
const NAMES: Record<Character, string> = { morty: "Morty", rick: "Rick" };
const SORRY = "Something went wrong on the ship. Please try again.";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
let rig: Rig;
let speaker: Speaker | null = null;
let state: State = "idle";
let grade: Level = "4";
/** The debate has had its last round. Talk starts a new one. */
let over = false;
let who: Character = "morty";
let messages: ChatMessage[] = [];
let recording: Recording | null = null;
let gestures = createGestures();
/** The hand movement waiting for the newest reply to start playing. */
let move: Gesture | null = null;
/** True while Rick rubs his nose, waiting for the reply. */
let pondering = false;
let wantsNose = createNosePace();
let corrections = createCorrectionPace();
let feelings = createFeelingPace();
/** True from Talk until End: the character and the child take turns without more taps. */
let live = false;
/** Turns in a row when nobody spoke. After a few, the chat pauses itself. */
let silences = 0;
const MAX_SILENCES = 3;
let last: { tokens: string[]; audio: Map<string, Promise<AudioBuffer>> } | null = null;
/** Goes up whenever something new starts, so old replies cannot interrupt it. */
let run = 0;
let abort = new AbortController();

class AppError extends Error { constructor(readonly code: string) { super(code); } }

function setState(next: State) {
  if (pondering && next !== "thinking") { pondering = false; rig.gesture(null); }
  state = next;
  document.body.dataset.state = next;
  el.status.textContent = document.body.dataset.screen !== "chat" ? "" : over && next === "idle" ? "Tap Talk to go again" : STATUS[next];
  document.body.dataset.live = String(live);
  const word = live ? "End" : "Talk";
  if (el.micText.dataset.word !== word) { el.micText.dataset.word = word; setRollingText(el.micText, word); }
  el.mic.setAttribute("aria-label", live ? "End the chat" : "Talk");
  el.mic.disabled = !live && next === "thinking";
  el.replay.disabled = next === "thinking" || !last;
}
const show = (screen: "locked" | "start" | "chat") => { document.body.dataset.screen = screen; setState("idle"); };
const say = (code: string) => { el.note.textContent = code ? (MESSAGES[code] ?? SORRY).replace("NAME", NAMES[who]) : ""; };

async function api(path: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try { res = await fetch(path, init); }
  catch (e) { if ((e as Error).name === "AbortError") throw e; throw new AppError("offline"); }
  if (!res.ok) throw new AppError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "upstream");
  return res;
}
const post = (path: string, body: object, signal?: AbortSignal) =>
  api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });

/** The child just said something and the reply is not ready yet. */
function ponder() {
  if (who !== "rick" || pondering) return;
  if (wantsNose()) { pondering = true; rig.gesture("think"); }
}

/** Stops everything in progress and returns a check for "is this still the newest action?" */
function begin(): () => boolean {
  const mine = ++run;
  abort.abort();
  abort = new AbortController();
  speaker?.stop();
  pondering = false;
  rig.gesture(null);
  recording?.cancel();
  recording = null;
  return () => mine === run;
}

const openersKey = () => (who === "morty" ? "openers" : `openers-${who}`) + (grade === "fight" ? "-fight" : "");
function readOpeners(): string[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(openersKey()) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(-8) : []; }
  catch { return []; }
}
function saveOpener(text: string) {
  try { localStorage.setItem(openersKey(), JSON.stringify([...readOpeners(), text].slice(-8))); } catch { /* private mode */ }
}

function loadAudio(token: string, slow: boolean, signal: AbortSignal): Promise<AudioBuffer> {
  const cache = last!.audio;
  const key = `${slow}:${token}`;
  let audio = cache.get(key);
  if (!audio) {
    audio = post("/api/speech", { token, slow }, signal).then((r) => r.arrayBuffer()).then((b) => speaker!.decode(b));
    audio.catch(() => cache.delete(key));
    cache.set(key, audio);
  }
  return audio;
}

async function speak(current: () => boolean) {
  const slow = el.slow.getAttribute("aria-pressed") === "true";
  const signal = abort.signal;
  const pieces = last!.tokens.map((t) => loadAudio(t, slow, signal)); // all at once, so later parts are ready in time
  pieces.forEach((p) => p.catch(() => {}));
  try {
    for (const piece of pieces) {
      const buffer = await piece;
      if (!current()) return;
      setState("speaking");
      if (move) { rig.gesture(move); move = null; } // once, so not on replay
      await speaker!.play(buffer);
      if (!current()) return;
    }
  } catch (e) {
    if (!current()) return;
    const stop = e instanceof AppError && ["offline", "daily_limit", "slow_down", "locked"].includes(e.code);
    say(stop ? e.code : "no_voice");
    if (stop) live = false;
  }
  if (!live) { setState("idle"); return; }
  await new Promise((r) => setTimeout(r, 250)); // let the last echo of his voice fade
  if (current()) void listen();
}

function showFix(turn: Turn | null) {
  const c = turn?.correction;
  el.fix.hidden = !c;
  if (c) { el.fixOld.textContent = c.original; el.fixNew.textContent = c.corrected; el.fixWhy.textContent = c.reason; }
}

/** Which round the child is in, or the score after the last one. */
function showDebate(answers: number, score: Score | null = null) {
  el.round.hidden = grade !== "fight";
  el.round.textContent = over ? "Fight over" : `Round ${Math.min(answers + 1, DEBATE_ROUNDS)} of ${DEBATE_ROUNDS}`;
  el.score.hidden = !score;
  if (!score) return;
  $("total").textContent = String(score.reasons + score.examples + score.answers);
  for (const part of ["reasons", "examples", "answers"] as const) {
    const cell = $(`s-${part}`);
    cell.textContent = `${"●".repeat(score[part])}${"○".repeat(5 - score[part])}`;
    cell.setAttribute("aria-label", `${score[part]} out of 5`);
  }
  $("s-best").textContent = score.best;
  $("s-next").textContent = score.next;
}

async function takeTurn(text: string | null, current: () => boolean) {
  say("");
  showFix(null);
  setState("thinking");
  rig.setEmotion(pondering ? "curious" : "neutral"); // no thinking face every time
  el.heard.textContent = text ? `You: ${text}` : "";
  const next: ChatMessage[] = text ? [...messages, { role: "user", content: text }] : [];
  if (!text) { over = false; showDebate(0); }
  try {
    // An even number of recent messages, so the list always starts with the character.
    const turn = (await (await post("/api/chat", { who, grade, mayCorrect: grade !== "fight" && corrections.allowed(), mayFeelBig: feelings.allowed(), messages: next.slice(-20), recentOpeners: readOpeners() }, abort.signal)).json()) as Turn;
    if (!current()) return;
    messages = [...next, { role: "assistant", content: turn.reply }];
    feelings.answered(turn.emotion);
    if (text) corrections.answered(Boolean(turn.correction)); else saveOpener(turn.reply);
    last = { tokens: turn.speech, audio: new Map() };
    el.caption.textContent = turn.reply;
    if (!calm.matches) el.caption.animate([{ opacity: 0 }, { opacity: 1 }], 300);
    showFix(turn);
    const answers = messages.filter((m) => m.role === "user").length;
    if (grade === "fight" && answers >= DEBATE_ROUNDS) { over = true; live = false; }
    showDebate(answers, turn.score);
    rig.setEmotion(turn.emotion);
    // One hand movement per turn is enough.
    move = pondering ? null : gestures.pick({ emotion: turn.emotion, opener: !text, correcting: Boolean(turn.correction) });
    await speak(current);
  } catch (e) {
    if (!current()) return;
    live = false;
    rig.setEmotion("neutral");
    say(e instanceof AppError ? e.code : "");
    if (!(e instanceof AppError)) el.note.textContent = SORRY;
    if (text) el.typed.value = text; // nothing is lost: press Send to try again
    setState("idle");
  }
}

async function listen() {
  const current = begin();
  const pause = (code: string) => { live = false; rig.setEmotion("neutral"); setState("idle"); say(code); };
  let mine: Recording;
  try { mine = await record(speaker!.context, (level) => document.body.style.setProperty("--level", level.toFixed(2))); }
  catch (e) {
    if (!current()) return;
    const name = (e as Error).name;
    pause(name === "NotAllowedError" || name === "SecurityError" ? "mic_blocked" : "mic_missing");
    return;
  }
  if (!current()) { mine.cancel(); return; }
  recording = mine;
  setState("listening");
  const audio = await mine.result;
  if (!current()) return;
  recording = null;
  // Nobody spoke: keep listening for a while, then pause so the mic is not left on.
  const quiet = () => { if (++silences >= MAX_SILENCES) pause("no_sound"); else void listen(); };
  if (!audio) { quiet(); return; }
  setState("thinking");
  rig.setEmotion(pondering ? "curious" : "neutral"); // no thinking face every time
  try {
    const res = await api("/api/listen", { method: "POST", headers: { "Content-Type": audio.type }, body: audio, signal: abort.signal });
    const text = ((await res.json()) as { text: string }).text.slice(0, grade === "fight" ? 600 : 400);
    if (!current()) return;
    if (!/[\p{L}\p{N}]/u.test(text)) { quiet(); return; }
    silences = 0;
    ponder();
    await takeTurn(text, current);
  } catch (e) {
    if (!current()) return;
    pause(e instanceof AppError ? (e.code === "no_audio" ? "no_sound" : e.code) : "upstream");
  }
}

function end() {
  live = false;
  begin();
  rig.setEmotion("happy");
  setState("idle");
}
el.mic.onclick = () => {
  if (live) { end(); return; }
  live = true;
  silences = 0;
  say("");
  void speaker!.unlock().catch(() => {});
  // If the opener failed there is no chat yet, so the character starts again. A finished debate starts over too.
  if (over) { messages = []; last = null; feelings = createFeelingPace(); }
  if (messages.length) void listen(); else void takeTurn(null, begin());
};
el.replay.onclick = () => { if (last) { const current = begin(); say(""); void speak(current); } };
el.slow.onclick = () => {
  el.slow.setAttribute("aria-pressed", String(el.slow.getAttribute("aria-pressed") !== "true"));
  if (last && state !== "thinking") { const current = begin(); say(""); void speak(current); }
};
$("type-form").onsubmit = (e) => {
  e.preventDefault();
  const text = el.typed.value.trim();
  if (!text || state === "thinking" || !messages.length || over) return;
  el.typed.value = "";
  silences = 0;
  const current = begin();
  ponder();
  void takeTurn(text, current);
};
el.talk.onclick = () => {
  speaker ??= createSpeaker();
  const unlocked = speaker.unlock(); // must happen inside the tap
  rig.onMouth((dt) => speaker!.mouth(dt));
  grade = document.querySelector<HTMLInputElement>("input[name=grade]:checked")!.value as Level;
  const current = begin();
  live = true; // this tap is the only one needed
  silences = 0;
  messages = [];
  over = false;
  last = null;
  gestures = createGestures(Math.random, who === "rick");
  wantsNose = createNosePace();
  corrections = createCorrectionPace();
  feelings = createFeelingPace();
  el.caption.textContent = "";
  show("chat");
  void unlocked.catch(() => {}).then(() => takeTurn(null, current));
};
$("leave").onclick = () => { end(); showFix(null); say(""); el.heard.textContent = ""; show("start"); };
$("code-form").onsubmit = async (e) => {
  e.preventDefault();
  el.codeNote.textContent = "";
  try { await post("/api/login", { code: el.code.value }); el.code.value = ""; await enter(); }
  catch (err) {
    const code = err instanceof AppError ? err.code : "";
    el.codeNote.textContent = code === "wrong_code" ? "That code didn't work. Try again." : code === "slow_down" ? "Too many tries. Wait 15 minutes." : MESSAGES[code] ?? SORRY;
  }
};
// Never leave the mic on in a tab nobody is looking at.
document.addEventListener("visibilitychange", () => { if (document.hidden && live) end(); });

async function enter() {
  const session = (await (await api("/api/session")).json()) as { open: boolean; rick?: boolean; mockChat?: boolean; mockVoice?: boolean };
  if (!session.open) { show("locked"); return; }
  const parts = [session.mockChat && "practice replies", session.mockVoice && "a sample voice"].filter(Boolean);
  el.mock.hidden = !parts.length;
  el.mock.textContent = `Test mode: using ${parts.join(" and ")}`;
  show("start");
  el.who.hidden = !session.rick;
  await wake("morty");
}
/** Brings a character on screen, behind the start screen. */
async function wake(next: Character) {
  who = next;
  document.body.dataset.who = next; // colors the big button
  document.querySelector<HTMLInputElement>(`input[name=who][value=${next}]`)!.checked = true;
  el.talk.disabled = true;
  // The TV shows its warming-up screen until the character is ready, and long enough to be seen.
  document.body.dataset.changing = "true";
  const from = performance.now();
  el.talk.setAttribute("aria-label", `Waking ${NAMES[next]} up`); // the button itself only shows a microphone
  el.startNote.textContent = "";
  try {
    rig ??= await createRig(el.canvas);
    await rig.load(next);
    if (who !== next) return; // someone else was picked meanwhile
    rig.setEmotion("happy");
    el.canvas.setAttribute("aria-label", NAMES[next]);
    el.talk.disabled = false;
    el.talk.setAttribute("aria-label", `Talk to ${NAMES[next]}`);
  } catch { if (who === next) el.startNote.textContent = `${NAMES[next]} couldn't load. Please reload the page.`; }
  setTimeout(() => { if (who === next) document.body.dataset.changing = "false"; }, Math.max(0, 1000 - (performance.now() - from)));
}
el.levels.onchange = (e) => {
  el.levelHint.textContent = (e.target as HTMLInputElement).value === "fight" ? `Debate me for ${DEBATE_ROUNDS} rounds, then get a score` : "Pick your level";
};
el.who.onchange = (e) => { void wake((e.target as HTMLInputElement).value as Character); };
setUpRolling(document);
setUpIntro();
enter().catch(() => { show("start"); el.startNote.textContent = MESSAGES.offline!; });
if (new URLSearchParams(location.search).has("debug")) Object.assign(window, { rig: () => rig, chat: () => ({ who, ...rig.state(), state, live, turns: messages.length }) });

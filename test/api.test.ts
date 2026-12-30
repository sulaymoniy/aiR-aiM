import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { createApp } from "../src/server/app.ts";
import { loadConfig } from "../src/server/config.ts";
import type { Turn } from "../src/shared/types.ts";

const servers: { close(): void }[] = [];
after(() => servers.forEach((s) => s.close()));
async function start(env: Record<string, string> = {}, overrides = {}) {
  const server = createApp(loadConfig({ FAMILY_ACCESS_CODE: "testing1", ...env }), overrides).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  servers.push(server);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  let cookie = "";
  const post = (path: string, body: unknown) => fetch(url + path, { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(body) });
  const login = async (code = "testing1") => { const r = await post("/api/login", { code }); cookie = r.headers.get("set-cookie")?.split(";")[0] ?? ""; return r; };
  return { url, post, login, cookie: () => cookie };
}
const said = (content: string) => ({ grade: "4", messages: [{ role: "assistant", content: "Hi! What did you do?" }, { role: "user", content }] });

test("strangers are locked out of everything that costs money", async () => {
  const s = await start();
  assert.equal((await fetch(`${s.url}/health`)).status, 200);
  for (const path of ["/api/chat", "/api/speech", "/api/listen"]) assert.equal((await s.post(path, {})).status, 401, path);
  assert.equal((await fetch(`${s.url}/morty_complete.riv`)).status, 401);
  assert.equal((await s.login("nope")).status, 401);
});
test("without a code, anyone with the link can chat, within the daily limit", async () => {
  const s = await start({ FAMILY_ACCESS_CODE: "", NODE_ENV: "production", DAILY_TURN_LIMIT: "1" });
  assert.equal(((await (await fetch(`${s.url}/api/session`)).json()) as { open: boolean }).open, true);
  assert.equal((await fetch(`${s.url}/morty_complete.riv`)).status, 200);
  assert.equal((await s.post("/api/chat", said("hello"))).status, 200);
  assert.equal((await s.post("/api/chat", said("hello"))).status, 429);
});
test("a mistake gets a correction, a correct sentence does not (mock)", async () => {
  const s = await start();
  await s.login();
  const wrong = (await (await s.post("/api/chat", said("Yesterday I goed to park"))).json()) as Turn;
  assert.equal(wrong.correction?.corrected, "Yesterday I went to the park");
  const right = (await (await s.post("/api/chat", said("Yesterday I went to the park"))).json()) as Turn;
  assert.equal(right.correction, null);
  const audio = await s.post("/api/speech", { token: right.speech[0] });
  assert.equal(audio.headers.get("content-type"), "audio/wav");
  assert.equal((await s.post("/api/speech", { token: "made.up" })).status, 400);
});
test("no correction when the browser says it is too soon", async () => {
  const s = await start();
  await s.login();
  const turn = (await (await s.post("/api/chat", { ...said("Yesterday I goed to park"), mayCorrect: false })).json()) as Turn;
  assert.equal(turn.correction, null);
  assert.doesNotMatch(turn.reply, /goed/);
});
test("a big feeling is softened when it is too soon for one", async () => {
  const think = async () => ({ reply: "Homework again.", emotion: "annoyed" as const, correction: null });
  const s = await start({}, { think });
  await s.login();
  const feel = async (mayFeelBig: boolean) => ((await (await s.post("/api/chat", { ...said("I have homework"), mayFeelBig })).json()) as Turn).emotion;
  assert.deepEqual([await feel(true), await feel(false)], ["annoyed", "neutral"]);
});
test("each character speaks with their own voice", async () => {
  const voices: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (!String(url).startsWith("https://api.fish.audio")) return realFetch(url, init);
    const body = JSON.parse(String(init!.body)) as { reference_id: string; text: string };
    assert.doesNotMatch(body.text, /^(morty|rick):/);
    voices.push(body.reference_id);
    return new Response("sound");
  }) as typeof fetch;
  try {
    const keys = { FAMILY_ACCESS_CODE: "", FISH_AUDIO_API_KEY: "k", FISH_AUDIO_VOICE_ID: "morty-voice" };
    const s = await start({ ...keys, FISH_AUDIO_RICK_VOICE_ID: "rick-voice" });
    for (const who of ["morty", "rick"]) {
      const turn = (await (await s.post("/api/chat", { ...said("hello"), who })).json()) as Turn;
      assert.equal((await s.post("/api/speech", { token: turn.speech[0] })).status, 200);
    }
    assert.deepEqual(voices, ["morty-voice", "rick-voice"]);
    const noRick = await start(keys);
    const offers = async (url: string) => ((await (await realFetch(`${url}/api/session`)).json()) as { rick: boolean }).rick;
    assert.deepEqual([await offers(s.url), await offers(noRick.url)], [true, false]);
    assert.equal((await noRick.post("/api/chat", { ...said("hello"), who: "rick" })).status, 400);
  } finally { globalThis.fetch = realFetch; }
});
test("bad input is refused", async () => {
  const s = await start();
  await s.login();
  assert.equal((await s.post("/api/chat", said("x".repeat(401)))).status, 400);
  assert.equal((await s.post("/api/chat", { grade: "9", messages: [] })).status, 400);
  assert.equal((await s.post("/api/chat", said("x".repeat(60_000)))).status, 413);
});
test("limits work", async () => {
  const s = await start({ DAILY_TURN_LIMIT: "1" });
  await s.login();
  assert.equal((await s.post("/api/chat", said("hello"))).status, 200);
  assert.deepEqual(await (await s.post("/api/chat", said("hello"))).json(), { error: "daily_limit" });
  for (let i = 0; i < 9; i++) await s.login("nope");
  assert.equal((await s.login("nope")).status, 429);
});
test("an error status from the AI service is reported as our problem, and logged", async () => {
  const logs: string[] = [];
  const original = console.error;
  console.error = (...a) => { logs.push(a.join(" ")); };
  try {
    const s = await start({}, { think: async () => { throw Object.assign(new Error("x"), { status: 401, type: "authentication_error" }); } });
    await s.login();
    assert.equal((await s.post("/api/chat", said("hi"))).status, 502);
    assert.match(logs.join(), /401/);
  } finally { console.error = original; }
});
test("a failed AI call gives a safe error and logs nothing private", async () => {
  const logs: string[] = [];
  const original = console.error;
  console.error = (...a) => { logs.push(a.join(" ")); };
  try {
    const s = await start({}, { think: async () => { throw new Error("secret-ish: child said banana"); } });
    await s.login();
    const r = await s.post("/api/chat", said("banana"));
    assert.equal(r.status, 502);
    assert.deepEqual(await r.json(), { error: "upstream" });
    assert.ok(!logs.join().includes("banana"));
  } finally { console.error = original; }
});
test("Fight To Talk: five rounds without corrections, and a score only at the end", async () => {
  const s = await start({ FAMILY_ACCESS_CODE: "" });
  const messages: { role: string; content: string }[] = [];
  for (let round = 0; round <= 5; round++) {
    const turn = (await (await s.post("/api/chat", { grade: "fight", messages })).json()) as Turn;
    assert.equal(turn.correction, null);
    assert.equal(Boolean(turn.score), round === 5, `round ${round}`);
    messages.push({ role: "assistant", content: turn.reply }, { role: "user", content: "I goed to school and it was too much. " + "x".repeat(500) });
  }
  assert.equal((await s.post("/api/chat", { grade: "fight", messages })).status, 400); // no sixth round
});

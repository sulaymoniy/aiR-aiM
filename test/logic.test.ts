import { cleanScore, debatePrompt } from "../src/server/debate.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { hasReassurance, isAboutLatest, splitSpeech, tidy, withoutReassurance, firstSentences, withoutQuestions } from "../src/server/reply.ts";
import { createDailyLimit, createSigner } from "../src/server/security.ts";
import { loadConfig } from "../src/server/config.ts";
import { createGestures } from "../src/web/gesture.ts";
import { createCorrectionPace, createFeelingPace, createNosePace } from "../src/web/pace.ts";
import { createMouth } from "../src/web/mouth.ts";

test("mouth opens for sound, is closed for silence, and closes on stop", () => {
  const m = createMouth();
  const run = (level: number, seconds: number) => { let s = ""; for (let t = 0; t < seconds; t += 1 / 60) s = m.update(level, 0.1, 1 / 60); return s; };
  assert.equal(run(0, 0.5), "closed");
  assert.equal(run(0.2, 0.3), "wide");
  assert.equal(run(0, 0.4), "closed");
  run(0.2, 0.3); m.stop();
  assert.equal(m.update(0, 0, 1 / 60), "closed");
});
test("mouth does not flicker", () => {
  const m = createMouth();
  let changes = 0, prev = "closed";
  for (let i = 0; i < 60; i++) { const s = m.update(i % 2 ? 0.2 : 0.02, 0.1, 1 / 60); if (s !== prev) changes++; prev = s; }
  assert.ok(changes <= 14, `${changes} changes in a second`);
});
test("punctuation-only corrections are dropped, real ones kept without an angry face", () => {
  const base = { reply: "Hi *waves* there 😀 [laughs]!", emotion: "annoyed" as const };
  assert.equal(tidy({ ...base, correction: { original: "i like dogs", corrected: "I like dogs.", reason: "" } }).correction, null);
  const real = tidy({ ...base, correction: { original: "I goed", corrected: "I went", reason: "past" } });
  assert.equal(real.emotion, "curious");
  assert.equal(real.correction?.corrected, "I went");
  assert.equal(real.reply, "Hi there !");
});
test("a sentence repeated in one turn is said once", () => {
  const say = (reply: string) => tidy({ reply, emotion: "happy", correction: null }).reply;
  assert.equal(say("Fun! Did you play on the swings? Did you play on the swings?"), "Fun! Did you play on the swings?");
  assert.equal(say("Ha! Ha! We say \"I went\", not \"I goed\". Cool."), "Ha! Ha! We say \"I went\", not \"I goed\". Cool.");
});
test("the 'everybody does it' line can be removed without losing the correction", () => {
  assert.equal(withoutReassurance('We say "I went", not "I goed". Lots of people mix that up!'), 'We say "I went", not "I goed".');
  for (const s of ["Tons of people do that.", "Everybody does that.", "It's totally normal.", "That's a common mistake."]) assert.ok(hasReassurance(s), s);
  for (const s of ["We say she doesn't, not she don't.", "What do you like most?", "People were at the park?"]) assert.ok(!hasReassurance(s), s);
});
test("gestures fit, never repeat in a row, and never stay still twice in a row by chance", () => {
  const g = createGestures();
  assert.equal(g.pick({ emotion: "happy", opener: true, correcting: false }), "wave");
  let last: string | null = "wave", still = 0, inARow = 0;
  for (let i = 0; i < 3000; i++) {
    const got = g.pick({ emotion: i % 2 ? "happy" : "curious", opener: false, correcting: i % 4 === 0 });
    if (got) { assert.notEqual(got, last); last = got; inARow = 0; } else { still++; assert.ok(++inARow < 2); }
  }
  assert.ok(still > 450 && still < 750, String(still));
  assert.equal(g.pick({ emotion: "neutral", opener: false, correcting: false }), null);
});
test("Rick moves his hands in only about 1 reply in 4, but still waves hello", () => {
  const g = createGestures(Math.random, true);
  assert.equal(g.pick({ emotion: "happy", opener: true, correcting: false }), "wave");
  let moves = 0;
  for (let i = 0; i < 4000; i++) if (g.pick({ emotion: i % 2 ? "happy" : "curious", opener: false, correcting: false })) moves++;
  assert.ok(moves > 850 && moves < 1150, String(moves));
});
test("at most 1 answer in 5 is corrected, even if every answer has a mistake", () => {
  const pace = createCorrectionPace();
  const corrected: number[] = [];
  for (let i = 1; i <= 30; i++) { const now = pace.allowed(); if (now) corrected.push(i); pace.answered(now); }
  assert.deepEqual(corrected, [3, 8, 13, 18, 23, 28]);
});
test("big feelings come in at most 1 answer in 4", () => {
  const pace = createFeelingPace();
  const big: number[] = [];
  for (let i = 1; i <= 12; i++) { const now = pace.allowed(); if (now) big.push(i); pace.answered(now ? "surprised" : "happy"); }
  assert.deepEqual(big, [3, 7, 11]);
});
test("Rick rubs his nose only now and then", () => {
  const nose = createNosePace();
  let times = 0, last = -99;
  for (let i = 0; i < 8000; i++) if (nose()) { assert.ok(i - last > 5); last = i; times++; }
  assert.ok(times > 800 && times < 1100, String(times));
});
test("some turns have no question, and the character's own English is right", () => {
  assert.equal(withoutQuestions("Aliens! I can't sit still. Did you tell anyone?"), "Aliens! I can't sit still.");
  assert.equal(withoutQuestions("Really?"), "Really?");
  assert.equal(firstSentences("We say went, not goed. Easy one. And more.", 2), "We say went, not goed. Easy one.");
  const say = (reply: string) => tidy({ reply, emotion: "happy", correction: null }).reply;
  assert.equal(say("What a afternoon, a apple and a idea!"), "What an afternoon, an apple and an idea!");
  assert.equal(say("Grade A is a one time thing in a European game."), "Grade A is a one time thing in a European game.");
});
test("only the child's newest mistake is corrected", () => {
  const c = (original: string, corrected: string) => ({ original, corrected, reason: "" });
  const goed = c("I goed to park", "I went to the park");
  assert.ok(isAboutLatest(goed, "Yesterday I goed to park"));
  assert.ok(!isAboutLatest(goed, "We played football there"));
  assert.ok(!isAboutLatest(goed, "I went to the park with my friend"));
  assert.ok(isAboutLatest(goed, "Then I goed home")); // the same mistake again
  assert.ok(isAboutLatest(c("I go park", "I go to the park"), "Every day I go park."));
  assert.ok(!isAboutLatest(c("I go park", "I go to the park"), "I go to the park now"));
  assert.ok(!isAboutLatest(c("I go park", "I go to the park"), "My cat is funny"));
});
test("speech pieces keep every word", () => {
  const text = "Whoa! You went to the zoo? Quick thing: we say \"I went\", not \"I goed\". Tons of people mix that up. So, what animal was the coolest?";
  const parts = splitSpeech(text);
  assert.equal(parts.join(" "), text);
  assert.ok(parts.length <= 3);
  assert.deepEqual(splitSpeech("no punctuation"), ["no punctuation"]);
});
test("signed tokens reject tampering and the wrong kind", () => {
  const s = createSigner(loadConfig({ FAMILY_ACCESS_CODE: "testing1" }));
  assert.equal(s.readSpeech(s.speech("héllo")), "héllo");
  assert.equal(s.readSpeech(s.session()), null);
  assert.equal(s.isSession(s.speech("x")), false);
  assert.equal(s.isSession(`${s.session()}x`), false);
  assert.equal(s.isSession("junk"), false);
});
test("settings: placeholders count as missing, the code is optional but not short", () => {
  assert.equal(loadConfig({ ANTHROPIC_API_KEY: "your_key_here" }).anthropicKey, undefined);
  assert.equal(loadConfig({ NODE_ENV: "production" }).dailyTurns, 100);
  assert.equal(loadConfig({ NODE_ENV: "production", FAMILY_ACCESS_CODE: "testing1" }).dailyTurns, 300);
  assert.throws(() => loadConfig({ NODE_ENV: "production", FAMILY_ACCESS_CODE: "abc" }), /FAMILY_ACCESS_CODE/);
  assert.throws(() => loadConfig({ FISH_AUDIO_TTS_MODEL: "s3-porr" }), /FISH_AUDIO_TTS_MODEL/);
});
test("daily limit resets the next day", () => {
  let now = new Date("2026-01-01T10:00:00Z");
  const take = createDailyLimit(1, () => now);
  assert.equal(take(), true); assert.equal(take(), false);
  now = new Date("2026-01-02T10:00:00Z");
  assert.equal(take(), true);
});
test("debate points stay between 1 and 5, and only the last round asks for a score", () => {
  const score = cleanScore({ reasons: 9, examples: 0, answers: 3.4, best: " Good. ", next: "More." });
  assert.deepEqual(score, { reasons: 5, examples: 1, answers: 3, best: "Good.", next: "More." });
  assert.equal(cleanScore(null), null);
  assert.match(debatePrompt("morty", 4), /Set score to null\./);
  assert.match(debatePrompt("rick", 5), /Score the child/);
});

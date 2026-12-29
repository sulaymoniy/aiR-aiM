import type { Think } from "./claude.ts";
import type { Draft } from "./reply.ts";

// Canned replies so the app can be tested without an Anthropic key.
const OPENERS: Draft[] = [
  { reply: "Oh, hey, you're here! I just put ketchup on a banana, and I have regrets. What's the weirdest food you ever tried?", emotion: "surprised", correction: null },
  { reply: "Hi! Okay, so, big question. If your pet could talk for one day, what would it say first?", emotion: "curious", correction: null },
  { reply: "Hey, good timing! I keep losing the same game over and over. What game are you really good at?", emotion: "happy", correction: null },
  { reply: "Oh, hi! I was thinking about robots. If a robot did one job for you, what would you pick?", emotion: "curious", correction: null },
];
const REPLIES: Draft[] = [
  { reply: "Whoa, really? That sounds way better than my day. What was the best part?", emotion: "surprised", correction: null },
  { reply: "Ha, I like that! I would probably trip and drop everything. Do you do that alone or with friends?", emotion: "happy", correction: null },
  { reply: "Hmm, that makes me think. Would you rather do it on a boat or on the moon?", emotion: "curious", correction: null },
  { reply: "Oh man, waiting in line is the most boring thing ever. What do you do when you're bored?", emotion: "bored", correction: null },
  { reply: "Okay, that's pretty cool. So what would you do next?", emotion: "neutral", correction: null },
];
const MISTAKES: [RegExp, string, string][] = [
  [/\bgoed to (park|zoo)\b/i, "went to the $1", "The past of 'go' is 'went'."],
  [/\bgoed\b/i, "went", "The past of 'go' is 'went'."],
  [/\b(he|she|it) don't\b/i, "$1 doesn't", "Use 'doesn't' with he, she and it."],
  [/\beated\b/i, "ate", "The past of 'eat' is 'ate'."],
];

export const mockThink: Think = async ({ messages, recentOpeners, mayCorrect }) => {
  await new Promise((r) => setTimeout(r, 500));
  if (!messages.length) {
    const fresh = OPENERS.filter((o) => !recentOpeners.includes(o.reply));
    const pool = fresh.length ? fresh : OPENERS;
    return pool[Math.floor(Math.random() * pool.length)]!;
  }
  const said = messages.at(-1)!.content;
  for (const [pattern, fix, reason] of mayCorrect ? MISTAKES : []) {
    const wrong = said.match(pattern)?.[0];
    if (!wrong) continue;
    const right = wrong.replace(pattern, fix);
    return { reply: `Oh, nice, tell me more! Quick thing: we say "${right}", not "${wrong}". Tons of people mix that up. So, what happened next?`, emotion: "happy", correction: { original: said, corrected: said.replace(pattern, fix), reason } };
  }
  return REPLIES[Math.floor(messages.length / 2) % REPLIES.length]!;
};

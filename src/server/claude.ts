import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { EMOTIONS, type Character, type ChatMessage, type Level, DEBATE_ROUNDS } from "../shared/types.ts";
import type { Config } from "./config.ts";
import { cleanScore, debateOpener, DebateOutput, debatePrompt, pickDebate } from "./debate.ts";
import { openerRequest, pickTopic, systemPrompt } from "./prompt.ts";
import { firstSentences, hasReassurance, isAboutLatest, withoutQuestions, withoutReassurance, type Draft } from "./reply.ts";

const Output = z.object({
  correction: z.object({
    original: z.string(), corrected: z.string(), reason: z.string(),
    spoken: z.string().describe('What you say to teach it: the right words next to the wrong words, spoken clearly.'),
  }).nullable(),
  emotion: z.enum(EMOTIONS),
  reaction: z.string().describe("Your spoken reaction to what the child meant. One short statement, never a question. No grammar talk."),
  next: z.string().describe("What you say to continue the chat: one short question, or one short thought of your own when your rules say this turn has no question. No grammar talk."),
});

export type Think = (input: { who: Character; grade: Level; messages: ChatMessage[]; recentOpeners: string[]; mayCorrect: boolean }) => Promise<Draft>;

export function createClaude(config: Config): Think {
  const client = new Anthropic({ apiKey: config.anthropicKey, authToken: null, baseURL: "https://api.anthropic.com", timeout: 20_000, maxRetries: 1 });

  async function debate(who: Character, messages: ChatMessage[], recentOpeners: string[]): Promise<Draft> {
    const round = messages.length / 2;
    const response = await client.messages.parse({
      model: config.anthropicModel,
      max_tokens: 2000,
      system: debatePrompt(who, Math.max(1, round)),
      messages: messages.length
        ? [{ role: "user", content: "[The debate is starting. Speak first.]" }, ...messages]
        : [{ role: "user", content: debateOpener(pickDebate(), recentOpeners) }],
      output_config: { effort: "low", format: zodOutputFormat(DebateOutput) },
    });
    if (response.stop_reason === "refusal") return { reply: "Let's leave that one alone and get back to our debate. What's your best reason?", emotion: "neutral", correction: null };
    if (response.stop_reason !== "end_turn" || !response.parsed_output) throw new Error(`Claude stopped early: ${response.stop_reason}`);
    const { reply, emotion, score } = response.parsed_output;
    return { reply, emotion, correction: null, score: round >= DEBATE_ROUNDS ? cleanScore(score) : null };
  }

  return async ({ who, grade, messages, recentOpeners, mayCorrect }) => {
    if (grade === "fight") return debate(who, messages, recentOpeners);
    const reassured = messages.some((m) => m.role === "assistant" && hasReassurance(m.content));
    // Left alone, he ends every turn with a question, which feels like an interview.
    const recent = messages.filter((m) => m.role === "assistant").slice(-2);
    // A child who says only a word or two still needs an easy question.
    const talking = (messages.at(-1)?.content.split(/\s+/).length ?? 0) > 3;
    const noQuestion = talking && recent.length === 2 && recent.every((m) => m.content.includes("?"));
    const response = await client.messages.parse({
      model: config.anthropicModel,
      max_tokens: 2000,
      system: systemPrompt(who, grade, reassured, mayCorrect, noQuestion),
      // The API needs a user turn first, and the character is the one who opens the chat.
      messages: messages.length
        ? [{ role: "user", content: "[The chat is starting. Speak first.]" }, ...messages]
        : [{ role: "user", content: openerRequest(pickTopic(), recentOpeners) }],
      output_config: { effort: "low", format: zodOutputFormat(Output) },
    });
    if (response.stop_reason === "refusal") {
      return { reply: who === "rick" ? "Nope, wrong turn. New topic, a much better one. What made you laugh this week?" : "Uh, my brain just did a weird little flip there. Let's talk about something else! What made you laugh this week?", emotion: "curious", correction: null };
    }
    if (response.stop_reason !== "end_turn" || !response.parsed_output) {
      throw new Error(`Claude stopped early: ${response.stop_reason}`);
    }
    // The spoken correction has its own slot, so it cannot get lost inside the chatting.
    const { emotion, reaction, next } = response.parsed_output;
    // He sees the earlier chat, so make sure he does not teach an old mistake again.
    const found = response.parsed_output.correction;
    const correction = mayCorrect && found && isAboutLatest(found, messages.at(-1)?.content ?? "") ? found : null;
    const taught = correction && firstSentences(reassured ? withoutReassurance(correction.spoken) : correction.spoken, 2);
    const said = [reaction, taught, next].filter(Boolean).join(" ");
    // Neutral is the face for serious moments, when asking "are you safe?" matters.
    return { reply: noQuestion && emotion !== "neutral" ? withoutQuestions(said) : said, emotion, correction: correction && { original: correction.original, corrected: correction.corrected, reason: correction.reason } };
  };
}

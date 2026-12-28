import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { EMOTIONS, type ChatMessage, type Grade } from "../shared/types.ts";
import type { Config } from "./config.ts";
import { openerRequest, pickTopic, systemPrompt } from "./prompt.ts";
import type { Draft } from "./reply.ts";

const Output = z.object({
  correction: z.object({
    original: z.string(), corrected: z.string(), reason: z.string(),
    spoken: z.string().describe('What Morty says to teach it: the right words, the wrong words, and that it is a common mix-up.'),
  }).nullable(),
  emotion: z.enum(EMOTIONS),
  reaction: z.string().describe("Morty's spoken reaction to what the child meant. One short statement, never a question. No grammar talk."),
  next: z.string().describe("What Morty says to continue the chat: usually just one short question. No grammar talk."),
});

export type Think = (input: { grade: Grade; messages: ChatMessage[]; recentOpeners: string[] }) => Promise<Draft>;

export function createClaude(config: Config): Think {
  const client = new Anthropic({ apiKey: config.anthropicKey, authToken: null, baseURL: "https://api.anthropic.com", timeout: 20_000, maxRetries: 1 });
  return async ({ grade, messages, recentOpeners }) => {
    const response = await client.messages.parse({
      model: config.anthropicModel,
      max_tokens: 2000,
      system: systemPrompt(grade),
      // The API needs a user turn first, and Morty is the one who opens the chat.
      messages: messages.length
        ? [{ role: "user", content: "[The chat is starting. Speak first.]" }, ...messages]
        : [{ role: "user", content: openerRequest(pickTopic(), recentOpeners) }],
      output_config: { effort: "low", format: zodOutputFormat(Output) },
    });
    if (response.stop_reason === "refusal") {
      return { reply: "Uh, my brain just did a weird little flip there. Let's talk about something else! What made you laugh this week?", emotion: "curious", correction: null };
    }
    if (response.stop_reason !== "end_turn" || !response.parsed_output) {
      throw new Error(`Claude stopped early: ${response.stop_reason}`);
    }
    // The spoken correction has its own slot, so it cannot get lost inside the chatting.
    const { correction, emotion, reaction, next } = response.parsed_output;
    return { reply: [reaction, correction?.spoken, next].filter(Boolean).join(" "), emotion, correction: correction && { original: correction.original, corrected: correction.corrected, reason: correction.reason } };
  };
}

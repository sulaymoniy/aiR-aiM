import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { EMOTIONS, type ChatMessage, type Grade } from "../shared/types.ts";
import type { Config } from "./config.ts";
import { openerRequest, pickTopic, systemPrompt } from "./prompt.ts";
import type { Draft } from "./reply.ts";

const Output = z.object({
  correction: z.object({ original: z.string(), corrected: z.string(), reason: z.string() }).nullable(),
  emotion: z.enum(EMOTIONS),
  reply: z.string(),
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
    return response.parsed_output;
  };
}

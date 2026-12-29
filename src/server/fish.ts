import type { Character } from "../shared/types.ts";
import type { Config } from "./config.ts";

const API = "https://api.fish.audio/v1";

async function check(res: Response, what: string): Promise<Response> {
  // Keep the status only: error bodies can echo what the child said.
  if (!res.ok) { await res.body?.cancel(); throw new Error(`Fish Audio ${what} failed with status ${res.status}`); }
  return res;
}

export function createFish(config: Config) {
  const auth = { Authorization: `Bearer ${config.fishKey}` };
  return {
    async speak(text: string, slow: boolean, who: Character = "morty"): Promise<Response> {
      return check(await fetch(`${API}/tts`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json", model: config.fishTtsModel },
        body: JSON.stringify({ text, reference_id: who === "rick" ? config.rickVoiceId : config.fishVoiceId, format: "mp3", mp3_bitrate: 64, latency: "balanced", prosody: { speed: slow ? 0.8 : 1 } }),
        signal: AbortSignal.timeout(25_000),
      }), "speech");
    },
    async transcribe(audio: Buffer, type: string): Promise<string> {
      const form = new FormData();
      form.set("audio", new Blob([new Uint8Array(audio)], { type }), "speech");
      form.set("language", "en");
      form.set("verbatim", "true"); // keep stumbles instead of cleaning them up
      form.set("diarize", "false");
      form.set("tag_audio_events", "false");
      const res = await check(await fetch(`${API}/asr`, {
        method: "POST", headers: { ...auth, model: "transcribe-2-pro" }, body: form, signal: AbortSignal.timeout(25_000),
      }), "transcription");
      const { text } = (await res.json()) as { text?: unknown };
      return typeof text === "string" ? text.trim() : "";
    },
  };
}

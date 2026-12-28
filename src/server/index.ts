import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";

// "npm run dev" uses --local: settings come from .env and nowhere else, so a key saved
// in Windows for another project is never used by accident. Railway uses real variables.
const local = process.argv.includes("--local");
const config = loadConfig(local ? (existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {}) : process.env);
// Without an access code, only this computer can connect.
const host = config.accessCode ? "0.0.0.0" : "127.0.0.1";
const server = createApp(config).listen(config.port, host, () => {
  console.log(`Ready on http://localhost:${config.port}`);
  console.log(`Chat: ${config.anthropicKey ? config.anthropicModel : "MOCK (no ANTHROPIC_API_KEY)"}`);
  console.log(`Voice: ${config.fishKey && config.fishVoiceId ? config.fishTtsModel : "MOCK (needs FISH_AUDIO_API_KEY and FISH_AUDIO_VOICE_ID)"}`);
  if (!config.accessCode) console.log("No FAMILY_ACCESS_CODE set, so only this computer can connect.");
});
process.on("SIGTERM", () => server.close(() => process.exit(0)));

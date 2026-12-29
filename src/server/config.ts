/** Reads settings from environment variables only. Values are never logged. */
function read(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name]?.trim();
  // Unedited placeholders from .env.example count as "not set".
  return !value || /^your_.*_here$/i.test(value) ? undefined : value;
}

function positive(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const accessCode = read(env, "FAMILY_ACCESS_CODE");
  const config = {
    port: positive(env.PORT, 3000),
    production: env.NODE_ENV === "production" || Boolean(env.RAILWAY_ENVIRONMENT_NAME),
    anthropicKey: read(env, "ANTHROPIC_API_KEY"),
    anthropicModel: read(env, "ANTHROPIC_MODEL") ?? "claude-haiku-5-5",
    fishKey: read(env, "FISH_AUDIO_API_KEY"),
    fishVoiceId: read(env, "FISH_AUDIO_VOICE_ID"),
    rickVoiceId: read(env, "FISH_AUDIO_RICK_VOICE_ID"),
    fishTtsModel: read(env, "FISH_AUDIO_TTS_MODEL") ?? "s3-pro",
    accessCode,
    // Without a code anyone with the link can chat, so the shared allowance is smaller.
    dailyTurns: positive(read(env, "DAILY_TURN_LIMIT"), accessCode ? 300 : 100),
  };
  // Fish silently bills a different model when this header has a typo.
  const known = ["s3-pro", "s3-pro-free", "s2.1-pro", "s2.1-pro-free", "s2-pro"];
  if (!known.includes(config.fishTtsModel)) {
    throw new Error(`FISH_AUDIO_TTS_MODEL must be one of: ${known.join(", ")}`);
  }
  if (config.production && accessCode && accessCode.length < 6) {
    throw new Error("FAMILY_ACCESS_CODE needs 6 or more characters. Remove it to let anyone with the link in.");
  }
  return config;
}
export type Config = ReturnType<typeof loadConfig>;

# [aiR aiM]

An interactive AI voice tutor for practicing spoken English with the cartoon characters Rick and Morty.

**Make as many mistakes as you can. That's how the fear goes away.**

**Try it:** https://air-aim.up.railway.app

## Why I built it

Before I read James Clear's article about the Spotlight Effect, I struggled with speaking English. I shied away from speaking in front of my classmates, because even a small mistake, like "he do" instead of "he does", felt ridiculous. It took me 2 years to realize that people notice my mistakes much less than I think.

I saw the same fear in my sister and four cousins, so I decided to build [aiR aiM].

## What makes it different

- **It speaks first.** Many chatbots wait for you. [aiR aiM] opens with a random question to get you talking.
- **The characters feel alive.** I animated their lip sync and emotions in Rive. I also made the intro there, with sound through Rive's Audio Events.
- **It was shaped by real users.** My 7 beta testers helped me adjust the user interface.

## What I tried first

To avoid hosting costs, I first planned to run everything on my laptop and share it with [jprq](https://github.com/azimjohn/jprq), a tool that makes a local service public. It wasn't a good idea, for two reasons:

1. My laptop can't run 24/7.
2. The plan needed a local AI model through Ollama, but my RTX 3050 has only 4 GB of VRAM, so I was limited to small models like `llama3.2:3b`. When I made a text-to-text agent with it in Python, each reply took about 11 seconds on average. Nobody wants to talk to someone who pauses that long.

## What I use now

| Part | Tool | My cost |
|---|---|---|
| Hosting | Railway | Free trial month with $5 of credit |
| Replies | Claude API, instead of Ollama | About $5 a month |
| Listening and the characters' voices | Fish Audio API | $0.90 for 62 minutes of conversation |
| Animation | Rive | |
| Writing the website's code | Claude Code | |

One Node.js service serves the page and the API. Nothing the users say is saved on that server.

## Run it on your computer

1. Install [Node.js](https://nodejs.org) 22 or newer.
2. Open a terminal in this folder and run `npm install`.
3. Copy `.env.example` to `.env`, open `.env` in a text editor and fill in your values. Never share or commit this file.
4. Run `npm run dev` and open http://localhost:3000.

Missing keys are fine: the app uses practice replies and a sample voice and says "Test mode" on screen.
`npm run dev` reads keys only from `.env`, never from Windows settings.

| Setting | What it is |
|---|---|
| `ANTHROPIC_API_KEY` | Claude key, writes the replies |
| `FISH_AUDIO_API_KEY` | Fish Audio key, used for both listening and speaking |
| `FISH_AUDIO_VOICE_ID` | Morty's Fish Audio voice |
| `FISH_AUDIO_RICK_VOICE_ID` | Optional. Rick's Fish Audio voice. Without it the page only offers Morty |
| `FAMILY_ACCESS_CODE` | Optional. A code people type once per device, 6 or more characters. Without it, **anyone with the link can use the app and spend your credits** |
| `DAILY_TURN_LIMIT` | Optional. Most chat turns per day for everyone together (100, or 300 with a family code) |
| `ANTHROPIC_MODEL` | Optional. Defaults to `claude-haiku-5-5` |
| `FISH_AUDIO_TTS_MODEL` | Optional. Defaults to `s3-pro`. `s3-pro-free` is free for testing, under Fish Audio's fair-use limits |

**Fight To Talk** is the third choice next to Grade 4 and Grade 7, for good speakers. The character opens with a claim, the child picks a side, and the character argues the other one. After 5 answers the child gets up to 15 points for reasons, examples and answering back. Nothing is corrected. The rules are in `src/server/debate.ts`. One debate uses 6 of the daily turns.

Phones only allow the microphone on `https://` pages, so test phones on the Railway address.

## Put it on Railway

1. Push this folder to a GitHub repository. Check that `.env` and the Fish Audio `.txt` files are not in it.
2. On [railway.com](https://railway.com), create a project, choose to deploy from GitHub, and pick the repository.
3. Open the service's **Variables** and add the first three settings above, plus `FAMILY_ACCESS_CODE` if you want one. Railway sets `PORT` itself.
4. Open **Settings > Networking > Public Networking** and choose **Generate Domain**.
5. Open the address and talk. `/health` should show `{"ok":true}`.

`railway.json` already holds the build, start and health check settings. Keep one replica, because the limits are counted in memory and reset on restart. Also set a spending limit in the Anthropic Console and in Fish Audio.

## Commands

| Command | Use |
|---|---|
| `npm run dev` | Build and run locally |
| `npm test` | Run the tests. No paid calls |
| `npm run typecheck` | Check the TypeScript |
| `npm run lab` | Rive test page at http://localhost:4100 |
| `npm run build`, `npm start` | What Railway runs |

## The Rive files

The 20 animations in `morty_complete.riv` have no names, so the app uses their numbers, all listed at the top of `src/web/morty.ts`.
Animation 0 is breathing and always runs, 1 is blinking, 2 scratches the head and 3 waves. Animation 6 is a strip of mouths, 0.25 seconds each, and includes the smile. If you add or move artwork, change the numbers there.

The 17 animations in `rick_v2.riv` work the same way and are listed in `src/web/rick.ts`. His resting mouth is the smile, because the artwork itself rests on a drooling one.

The browser chooses hand movements by itself in `src/web/gesture.ts`, so they cost nothing: at most one per reply, never the same one twice in a row, and none in about 1 reply in 3. Rick is calmer: he moves his hands in about 1 reply in 4, and rubs his nose while thinking about once in 8 answers. Corrections come in at most 1 answer in 5 (`src/web/pace.ts`). Devices set to reduce motion show no hand movements.

## Privacy

Audio goes to Fish Audio to become text. The text goes to Anthropic for a reply, and the reply goes to Fish Audio to become speech. Those companies have their own data policies. The conversation lives only in the open browser tab. The browser also remembers Morty's last 8 opening lines, so he doesn't repeat them.

## If something is wrong

- **Microphone blocked:** allow it for the site in the browser settings, then reload.
- **No sound on iPhone:** turn the volume up and turn silent mode off.
- **"Something went wrong on the ship":** check the Railway logs. They show the kind of error, never the conversation.

## Credits

Rick and Morty are characters from the TV show *Rick and Morty*. This is a non-commercial fan project, not connected to the show.

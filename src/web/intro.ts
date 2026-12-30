// The opening: START, then the intro, then the app. A tap during the intro skips it.
// The pictures are moved by style.css. The sound comes from the intro video.

/** The recording plays the intro four times. The third time starts here. */
const SOUND_FROM = 10.45;
const LENGTH_MS = 3300;

export function setUpIntro() {
  const intro = document.getElementById("intro")!;
  const movie = document.getElementById("movie") as HTMLVideoElement;
  const main = document.querySelector("main")!;
  const playing = () => document.body.dataset.intro === "play";
  const cue = () => { if (Math.abs(movie.currentTime - SOUND_FROM) > 0.01) movie.currentTime = SOUND_FROM; };
  if (movie.readyState > 0) cue(); else movie.addEventListener("loadedmetadata", cue, { once: true });

  const finish = () => {
    if (!playing()) return;
    document.body.dataset.intro = "done";
    movie.pause();
    main.inert = false;
  };
  document.getElementById("begin")!.addEventListener("click", (e) => {
    e.stopPropagation(); // this tap must not count as a skip
    document.body.dataset.intro = "play";
    if (movie.readyState > 0) cue();
    movie.play().catch(() => {}); // without sound the intro still plays
    setTimeout(finish, LENGTH_MS);
  });
  intro.addEventListener("click", finish);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") finish(); });
}

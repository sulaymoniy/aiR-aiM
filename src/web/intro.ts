// The opening: START, then the intro video, then the app. A tap during the video skips it.

/** The recording repeats the intro four times. This is the third time, where no mouse pointer is in the picture. */
const FROM = 10.45;
const TO = 13.6;

export function setUpIntro() {
  const intro = document.getElementById("intro")!;
  const movie = document.getElementById("movie") as HTMLVideoElement;
  const main = document.querySelector("main")!;
  const cue = () => { if (Math.abs(movie.currentTime - FROM) > 0.01) movie.currentTime = FROM; };
  if (movie.readyState > 0) cue(); else movie.addEventListener("loadedmetadata", cue, { once: true });
  const finish = () => {
    if (document.body.dataset.intro === "done") return;
    document.body.dataset.intro = "done";
    movie.pause();
    main.inert = false;
  };
  document.getElementById("begin")!.addEventListener("click", (e) => {
    e.stopPropagation(); // this tap must not count as a skip
    document.body.dataset.intro = "play";
    if (movie.readyState > 0) cue();
    movie.play().catch(finish); // never leave anyone stuck here
  });
  intro.addEventListener("click", () => { if (document.body.dataset.intro === "play") finish(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.body.dataset.intro === "play") finish(); });
  // Stop on the logo, before the next repeat begins. "timeupdate" alone comes too rarely.
  const watch = () => {
    if (document.body.dataset.intro !== "play") return;
    if (movie.currentTime >= TO) finish(); else setTimeout(watch, 25);
  };
  movie.addEventListener("playing", watch);
  movie.addEventListener("timeupdate", () => { if (document.body.dataset.intro === "play" && movie.currentTime >= TO) finish(); });
  movie.addEventListener("ended", finish);
  movie.addEventListener("error", () => { if (document.body.dataset.intro === "play") finish(); });
}

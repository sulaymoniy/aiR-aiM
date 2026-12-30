// The opening: START, then the intro video, then the app. A tap during the video skips it.

/** The recording repeats the intro four times. The last time starts here and runs to the end of the file. */
const LAST_REPEAT = 13.85;

export function setUpIntro() {
  const intro = document.getElementById("intro")!;
  const movie = document.getElementById("movie") as HTMLVideoElement;
  const main = document.querySelector("main")!;
  const cue = () => { if (movie.currentTime < LAST_REPEAT) movie.currentTime = LAST_REPEAT; };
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
  movie.addEventListener("ended", finish);
  movie.addEventListener("error", () => { if (document.body.dataset.intro === "play") finish(); });
}

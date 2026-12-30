// The opening: START, then the intro video, then the app. A tap during the video skips it.
export function setUpIntro() {
  const intro = document.getElementById("intro")!;
  const movie = document.getElementById("movie") as HTMLVideoElement;
  const main = document.querySelector("main")!;
  const finish = () => {
    if (document.body.dataset.intro === "done") return;
    document.body.dataset.intro = "done";
    movie.pause();
    main.inert = false;
  };
  document.getElementById("begin")!.addEventListener("click", (e) => {
    e.stopPropagation(); // this tap must not count as a skip
    document.body.dataset.intro = "play";
    movie.play().catch(finish); // never leave anyone stuck here
  });
  intro.addEventListener("click", () => { if (document.body.dataset.intro === "play") finish(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.body.dataset.intro === "play") finish(); });
  movie.addEventListener("ended", finish);
  movie.addEventListener("error", () => { if (document.body.dataset.intro === "play") finish(); });
}

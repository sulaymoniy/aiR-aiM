// Bundles the server and the browser code into dist/.
import { build } from "esbuild";
import { cp, mkdir, rm } from "node:fs/promises";

await rm("dist", { recursive: true, force: true });
await mkdir("dist/public", { recursive: true });
await mkdir("dist/lab", { recursive: true });

const web = { bundle: true, format: "esm", target: ["es2020", "safari15"], minify: true };
await Promise.all([
  build({ ...web, entryPoints: ["src/web/app.ts"], outdir: "dist/public" }),
  build({ ...web, target: "es2022", entryPoints: ["src/web/lab.ts"], outdir: "dist/lab" }),
  build({ entryPoints: ["src/server/index.ts"], outdir: "dist/server", bundle: true, platform: "node", format: "esm", target: "node22", packages: "external" }),
  cp("src/web/index.html", "dist/public/index.html"),
  cp("src/web/style.css", "dist/public/style.css"),
  cp("src/web/nebula.webp", "dist/public/nebula.webp"),
  cp("src/web/intro.mp4", "dist/public/intro.mp4"), // only its sound is used
  ...["raspberry", "brackets", "name", "logo"].map((n) => cp(`src/web/intro-${n}.webp`, `dist/public/intro-${n}.webp`)), // the pictures inside intro.riv
  cp("src/web/face-morty.png", "dist/public/face-morty.png"), // cropped from the .riv files
  cp("src/web/face-rick.png", "dist/public/face-rick.png"),
  cp("src/web/lab.html", "dist/lab/lab.html"),
  cp("node_modules/@rive-app/canvas-advanced/rive.wasm", "dist/public/rive.wasm"),
  cp("node_modules/@rive-app/canvas-advanced/rive_fallback.wasm", "dist/public/rive_fallback.wasm"),
  cp("morty_complete.riv", "dist/morty_complete.riv"),
  cp("rick_complete.riv", "dist/rick_complete.riv"),
]);
console.log("Build finished.");

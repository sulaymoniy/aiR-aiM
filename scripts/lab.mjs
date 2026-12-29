// Local-only server for the Rive test page: npm run lab, then http://localhost:4100
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const files = {
  "/": ["dist/lab/lab.html", "text/html"], "/lab.js": ["dist/lab/lab.js", "text/javascript"],
  "/rive.wasm": ["dist/public/rive.wasm", "application/wasm"], "/rive_fallback.wasm": ["dist/public/rive_fallback.wasm", "application/wasm"],
  "/morty_complete.riv": ["morty_complete.riv", "application/octet-stream"], "/rick_complete.riv": ["rick_complete.riv", "application/octet-stream"],
};
createServer(async (req, res) => {
  const f = files[req.url.split("?")[0]];
  if (!f) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": f[1], "Cache-Control": "no-store" }).end(await readFile(f[0]));
}).listen(4100, "127.0.0.1", () => console.log("Rive lab: http://localhost:4100"));

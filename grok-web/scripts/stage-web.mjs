import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(ROOT, "upstream", "dist", "renderer");
const DIST = path.join(ROOT, "dist");

const CSP = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "worker-src 'self' blob:",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob:",
  "connect-src 'self' ws: wss: http: https:",
].join("; ");

const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />
    <meta http-equiv="Cache-Control" content="no-store" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#121411" />
    <link rel="icon" href="./assets/app-icon-C7NKj2u7.png" />
    <title>Grok Bot</title>
    <link rel="stylesheet" href="./assets/index-lCyB53CO.css" />
    <link rel="stylesheet" href="./web-host.css" />
    <script type="module" src="./web-preload.js"></script>
    <script type="module" crossorigin src="./assets/index-lA9cgT4O.js"></script>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
`;

await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });
await cp(SOURCE, DIST, { recursive: true });
await writeFile(path.join(DIST, "index.html"), html);
await writeFile(path.join(DIST, "web-host.css"), await readFile(path.join(ROOT, "frontend", "src", "web", "web.css"), "utf8"));
console.log(`Staged original renderer into ${DIST}`);

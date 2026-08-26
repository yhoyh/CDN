import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

import { loadConfig } from "./config.mjs";
import { createCoordinatorSession } from "./coordinator.mjs";
import {
  readBoxRuntime,
  routerSnapshot,
  writeBoxRuntime,
  writeProvider,
} from "./router.mjs";
import { createStore, DATA_FILE } from "./store.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const DIST = join(ROOT, "dist");
const MIME = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

export function startServer(options = {}) {
  const config = options.config ?? loadConfig();
  const store = options.store ?? createStore(options.dataFile ?? DATA_FILE);
  const sockets = new Set();
  const broadcast = (frame) => {
    const encoded = JSON.stringify(frame);
    for (const socket of sockets) {
      if (socket.readyState === 1) socket.send(encoded);
    }
  };
  const session = createCoordinatorSession({ store, config, broadcast });

  const server = createServer(async (req, res) => {
    try {
      await handleHttp(req, res, store);
    } catch (error) {
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: error instanceof Error ? error.message : "error" }));
      }
    }
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname !== "/ws/coordinator") {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
  });
  wss.on("connection", (ws) => attachCoordinatorSocket(ws, session, sockets));

  const listen = () => new Promise((resolve) => {
    server.listen(config.port, config.host, () => resolve(server.address()));
  });

  return { server, wss, store, session, config, listen, close: () => new Promise((resolve, reject) => {
    wss.close();
    server.close((error) => error ? reject(error) : resolve());
  }) };
}

function attachCoordinatorSocket(ws, session, sockets) {
  sockets.add(ws);
  let serving = false;
  ws.on("message", async (raw) => {
    let frame;
    try { frame = JSON.parse(String(raw)); } catch {
      ws.close();
      return;
    }
    if (frame?.kind === "lifecycle" && frame.phase === "hello") {
      serving = true;
      ws.send(JSON.stringify({ kind: "lifecycle", phase: "ready", protocolVersion: 1 }));
      return;
    }
    if (frame?.kind === "lifecycle" && frame.phase === "shutdown") {
      ws.close();
      return;
    }
    if (!serving || frame?.kind !== "request" || typeof frame.requestId !== "string") return;
    try {
      const value = await session.handle(frame.method, frame.args ?? {});
      ws.send(JSON.stringify({ kind: "reply", requestId: frame.requestId, outcome: { status: "ok", value } }));
    } catch (error) {
      ws.send(JSON.stringify({
        kind: "reply",
        requestId: frame.requestId,
        outcome: {
          status: "failed",
          failure: {
            code: error?.code || "failed",
            message: error instanceof Error ? error.message : String(error),
          },
        },
      }));
    }
  });
  ws.on("close", () => sockets.delete(ws));
}

function persistKey(url) {
  return url.searchParams.get("key") || [...url.searchParams.keys()][0] || "";
}

function cacheHeaders(pathname) {
  const ext = extname(pathname);
  const noStore =
    pathname === "/"
    || pathname === "/index.html"
    || pathname === "/web-preload.js"
    || ext === ".js"
    || ext === ".css"
    || ext === ".html"
    || ext === ".mjs";
  return noStore
    ? { "cache-control": "no-store" }
    : { "cache-control": "public, max-age=31536000, immutable" };
}

async function handleHttp(req, res, store) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,PUT,DELETE,OPTIONS",
      "access-control-allow-headers": "content-type",
    });
    res.end();
    return;
  }
  if (req.method === "GET" && pathname === "/api/health") {
    json(res, 200, { ok: true, product: "grok-web", locale: "zh-CN" });
    return;
  }
  if (req.method === "GET" && pathname === "/api/persist") {
    json(res, 200, { value: store.getPersist(persistKey(url)) });
    return;
  }
  if (req.method === "PUT" && pathname === "/api/persist") {
    const body = await readJson(req);
    const key = typeof body?.key === "string" ? body.key : persistKey(url);
    if (!key) {
      json(res, 400, { error: "key required" });
      return;
    }
    store.setPersist(key, typeof body?.value === "string" ? body.value : JSON.stringify(body?.value ?? null));
    json(res, 200, { ok: true });
    return;
  }
  if (req.method === "DELETE" && pathname === "/api/persist") {
    store.removePersist(persistKey(url));
    json(res, 200, { ok: true });
    return;
  }
  if (req.method === "GET" && pathname === "/api/router") {
    const config = loadConfig();
    json(res, 200, { ...routerSnapshot(store, config), box: readBoxRuntime(store) });
    return;
  }
  if (req.method === "PUT" && pathname === "/api/router") {
    const body = await readJson(req);
    const config = loadConfig();
    try {
      if (typeof body?.provider === "string") writeProvider(store, body.provider);
      if (typeof body?.boxRuntime === "string") writeBoxRuntime(store, body.boxRuntime);
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : "invalid router request" });
      return;
    }
    json(res, 200, { ...routerSnapshot(store, config), box: readBoxRuntime(store) });
    return;
  }
  if (req.method === "GET") {
    await serveStatic(url.pathname, res);
    return;
  }
  json(res, 405, { error: "method not allowed" });
}

async function serveStatic(pathname, res) {
  const relative = pathname === "/" ? "/index.html" : pathname;
  const target = resolve(DIST, `.${normalize(`/${decodeURIComponent(relative)}`)}`);
  if (!target.startsWith(DIST)) {
    json(res, 403, { error: "forbidden" });
    return;
  }
  try {
    const info = await stat(target);
    if (!info.isFile()) throw new Error("not a file");
  } catch {
    if (extname(pathname) === "") {
      const fallback = join(DIST, "index.html");
      try {
        await stat(fallback);
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", ...cacheHeaders("/") });
        createReadStream(fallback).pipe(res);
        return;
      } catch {
        json(res, 404, { error: "frontend is not built. run npm run build" });
        return;
      }
    }
    json(res, 404, { error: "not found" });
    return;
  }
  res.writeHead(200, {
    "content-type": MIME[extname(target)] || "application/octet-stream",
    ...cacheHeaders(pathname),
  });
  createReadStream(target).pipe(res);
}

function json(res, status, payload) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(`${JSON.stringify(payload)}\n`);
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = startServer();
  const address = await app.listen();
  console.log(`grok-web listening on http://${app.config.host}:${address.port}`);
}

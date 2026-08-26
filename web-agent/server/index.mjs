import { createServer as createHttpServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { loadConfig, providerReady, publicConfig } from "./config.mjs";
import { normalizeMessages, streamProvider } from "./providers.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PUBLIC_DIR = join(ROOT, "public");

const MIME = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

export function createApp(config = loadConfig()) {
  return createHttpServer(async (req, res) => {
    try {
      await handleRequest(req, res, config);
    } catch (error) {
      if (res.headersSent) {
        res.end();
        return;
      }
      sendJson(res, 500, { error: error instanceof Error ? error.message : "Internal error" });
    }
  });
}

async function handleRequest(req, res, config) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (req.method === "OPTIONS") {
    applyCors(res);
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/health") {
    applyCors(res);
    sendJson(res, 200, { ok: true, ...publicConfig(config) });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/config") {
    applyCors(res);
    sendJson(res, 200, publicConfig(config));
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/chat") {
    applyCors(res);
    if (!authorize(req, config)) {
      sendJson(res, 401, { error: "需要有效的访问令牌" });
      return;
    }
    const body = await readJson(req);
    const provider = body?.provider === "codex" ? "codex" : body?.provider === "claude" ? "claude" : null;
    if (provider == null) {
      sendJson(res, 400, { error: "provider 必须是 claude 或 codex" });
      return;
    }
    if (!providerReady(config, provider)) {
      sendJson(res, 503, {
        error:
          provider === "claude"
            ? "未配置 ANTHROPIC_API_KEY。请在服务器环境变量中写入 Anthropic 官方密钥。"
            : "未配置 OPENAI_API_KEY。请在服务器环境变量中写入 OpenAI 官方密钥。",
      });
      return;
    }

    let messages;
    try {
      messages = normalizeMessages(body.messages);
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : "invalid messages" });
      return;
    }

    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });

    const abort = new AbortController();
    req.on("close", () => abort.abort());
    try {
      for await (const event of streamProvider({
        config,
        provider,
        messages,
        signal: abort.signal,
      })) {
        if (abort.signal.aborted) break;
        writeSse(res, event.type, event);
      }
    } catch (error) {
      writeSse(res, "error", {
        type: "error",
        message: error instanceof Error ? error.message : "provider error",
      });
    }
    res.end();
    return;
  }

  if (req.method === "GET") {
    await serveStatic(url.pathname, res);
    return;
  }

  sendJson(res, 405, { error: "Method not allowed" });
}

function authorize(req, config) {
  if (!config.accessToken) return true;
  const header = req.headers.authorization || "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const custom = String(req.headers["x-access-token"] || "").trim();
  return bearer === config.accessToken || custom === config.accessToken;
}

async function serveStatic(pathname, res) {
  const relative = pathname === "/" ? "/index.html" : pathname;
  const unsafe = decodeURIComponent(relative);
  const target = resolve(PUBLIC_DIR, `.${normalize(`/${unsafe}`)}`);
  if (!target.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: "Forbidden" });
    return;
  }
  try {
    const info = await stat(target);
    if (!info.isFile()) throw new Error("not a file");
  } catch {
    sendJson(res, 404, { error: "Not found" });
    return;
  }
  const type = MIME[extname(target)] || "application/octet-stream";
  res.writeHead(200, { "content-type": type, "cache-control": "no-cache" });
  createReadStream(target).pipe(res);
}

function applyCors(res) {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type, authorization, x-access-token");
  res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(`${JSON.stringify(payload)}\n`);
}

function writeSse(res, event, payload) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("invalid JSON body");
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = loadConfig();
  const server = createApp(config);
  server.listen(config.port, config.host, () => {
    console.log(`web-agent listening on http://${config.host}:${config.port}`);
    console.log(
      `claude=${config.demoMode || config.claude.apiKey ? "ready" : "missing-key"} model=${config.claude.model}`,
    );
    console.log(
      `codex=${config.demoMode || config.codex.apiKey ? "ready" : "missing-key"} model=${config.codex.model}`,
    );
  });
}

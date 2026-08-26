import assert from "node:assert/strict";
import { after, test } from "node:test";

import { createApp } from "../server/index.mjs";
import { loadConfig } from "../server/config.mjs";

const config = loadConfig({
  DEMO_MODE: "1",
  ACCESS_TOKEN: "secret-token",
  CLAUDE_MODEL: "claude-demo",
  CODEX_MODEL: "codex-demo",
});
const server = createApp(config);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const origin = `http://127.0.0.1:${port}`;

after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));

test("health and config never leak secrets", async () => {
  const health = await fetch(`${origin}/api/health`).then((res) => res.json());
  assert.equal(health.ok, true);
  assert.equal(health.demoMode, true);
  assert.equal(health.authRequired, true);
  assert.equal(JSON.stringify(health).includes("secret-token"), false);
});

test("chat requires the access token", async () => {
  const denied = await fetch(`${origin}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: "claude", messages: [{ role: "user", content: "hi" }] }),
  });
  assert.equal(denied.status, 401);
});

test("demo chat streams Claude and Codex", async () => {
  const claude = await collectChat("claude");
  const codex = await collectChat("codex");
  assert.match(claude, /ANTHROPIC_API_KEY/);
  assert.match(codex, /OPENAI_API_KEY/);
});

test("static UI is served", async () => {
  const html = await fetch(`${origin}/`).then((res) => res.text());
  assert.match(html, /Claude · Codex 工作台/);
  const css = await fetch(`${origin}/styles.css`);
  assert.equal(css.status, 200);
});

test("unknown provider is rejected", async () => {
  const response = await fetch(`${origin}/api/chat`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer secret-token",
    },
    body: JSON.stringify({ provider: "cursor", messages: [{ role: "user", content: "hi" }] }),
  });
  assert.equal(response.status, 400);
});

async function collectChat(provider) {
  const response = await fetch(`${origin}/api/chat`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer secret-token",
    },
    body: JSON.stringify({ provider, messages: [{ role: "user", content: "hello" }] }),
  });
  assert.equal(response.status, 200);
  const text = await response.text();
  const deltas = [...text.matchAll(/^data: (.*)$/gm)]
    .map((match) => JSON.parse(match[1]))
    .filter((event) => event.type === "delta")
    .map((event) => event.text)
    .join("");
  return deltas;
}

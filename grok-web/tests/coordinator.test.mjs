import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { WebSocket } from "ws";

import { loadConfig } from "../server/config.mjs";
import { startServer } from "../server/index.mjs";

const dir = mkdtempSync(join(tmpdir(), "grok-web-"));
const app = startServer({
  config: loadConfig({ DEMO_MODE: "1", PORT: "0", HOST: "127.0.0.1", GROK_COMPOSE_DELAY_MS: "0" }),
  dataFile: join(dir, "store.json"),
});
const address = await app.listen();
const origin = `http://127.0.0.1:${address.port}`;

after(() => app.close());

test("health endpoint identifies grok-web", async () => {
  const payload = await fetch(`${origin}/api/health`).then((res) => res.json());
  assert.equal(payload.product, "grok-web");
  assert.equal(payload.locale, "zh-CN");
});

test("coordinator speaks the reconstructed protocol and streams a demo reply", async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws/coordinator`);
  const frames = collect(ws);
  await opened(ws);
  ws.send(JSON.stringify({ kind: "lifecycle", phase: "hello", protocolVersion: 1 }));
  const ready = await frames.wait((frame) => frame.kind === "lifecycle" && frame.phase === "ready");
  assert.equal(ready.kind, "lifecycle");
  assert.equal(ready.phase, "ready");

  const created = await call(ws, frames, "createAgent", { name: "Research Bot", description: "", origin: "user" });
  assert.equal(created.name, "Research Bot");
  assert.equal(created.origin, "user");
  assert.equal(created.isGroup, false);
  const listed = await call(ws, frames, "listAgents");
  assert.equal(listed.length, 1);

  const sent = await call(ws, frames, "sendPrompt", {
    agentId: created.id,
    prompt: "hello from the reconstructed shell",
    clientNonce: "nonce-1",
    directAddressedAcceptance: true,
  });
  assert.equal(sent.accepted, true);
  assert.equal(sent.clientNonce, "nonce-1");

  const user = await waitFor(frames, (frame) =>
    frame.kind === "event"
    && frame.family === "transcript"
    && frame.payload?.type === "appended"
    && frame.payload?.entry?.kind === "message"
    && frame.payload?.entry?.role === "user"
    && frame.payload?.entry?.content === "hello from the reconstructed shell"
    && frame.payload?.entry?.clientNonce === "nonce-1");
  assert.equal(user.payload.entry.id, "t0u");

  const assistant = await waitFor(frames, (frame) =>
    frame.kind === "event"
    && frame.family === "transcript"
    && frame.payload?.type === "updated"
    && frame.payload?.entry?.kind === "send-message"
    && frame.payload?.entry?.message?.type === "text"
    && frame.payload?.entry?.streaming === false
    && typeof frame.payload?.entry?.message?.content === "string"
    && frame.payload.entry.message.content.includes("Claude Code"));
  assert.match(assistant.payload.entry.message.content, /ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN/);

  const tail = await call(ws, frames, "openAgentTail", { id: created.id, limit: 200 });
  assert.equal(tail.entries.length >= 2, true);
  assert.equal(tail.entries[0].kind, "message");
  assert.equal(tail.entries[1].kind, "send-message");
  ws.close();
});

test("agent settings, reactions, and routines persist through coordinator methods", async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws/coordinator`);
  const frames = collect(ws);
  await opened(ws);
  ws.send(JSON.stringify({ kind: "lifecycle", phase: "hello", protocolVersion: 1 }));
  await frames.wait((frame) => frame.kind === "lifecycle" && frame.phase === "ready");

  const created = await call(ws, frames, "createAgent", { name: "Ops", description: "pager bot", origin: "user" });
  const renamed = await call(ws, frames, "updateAgent", {
    id: created.id,
    profile: { name: "On-call", title: "On-call", description: "pages first" },
  });
  assert.equal(renamed.name, "On-call");
  assert.equal(renamed.description, "pages first");

  await call(ws, frames, "sendPrompt", { agentId: created.id, prompt: "status", clientNonce: "n-2" });
  await waitFor(frames, (frame) =>
    frame.kind === "event"
    && frame.family === "transcript"
    && frame.payload?.type === "updated"
    && frame.payload?.entry?.kind === "send-message"
    && frame.payload?.entry?.streaming === false);

  await call(ws, frames, "reactToMessage", { agentId: created.id, entryId: "t0u", emoji: "👍" });
  const tail = await call(ws, frames, "openAgentTail", { id: created.id });
  assert.deepEqual(tail.entries[0].reactions, [{ emoji: "👍", by: "me" }]);

  const routines = await call(ws, frames, "createAgentAutomation", {
    id: created.id,
    spec: { name: "Morning brief", prompt: "summarize overnight pages", trigger: { type: "cron", schedule: "0 9 * * *" }, isEnabled: true },
  });
  assert.equal(routines.length, 1);
  assert.equal(routines[0].name, "Morning brief");
  assert.equal(routines[0].triggerDescription.includes("Cron"), true);

  const skills = await call(ws, frames, "createAgentWorkflow", {
    id: created.id,
    spec: { name: "Triage", description: "Label the page", body: "Classify severity", source: "workflow" },
  });
  assert.equal(skills[0].source, "workflow");
  assert.equal(skills[0].name, "Triage");

  const outline = await call(ws, frames, "getConversationOutline", { id: created.id });
  assert.equal(outline[0].kind, "user");
  ws.close();
});

test("settings persistence is available to the desktop bridge", async () => {
  const key = "settings.router-provider.v1";
  const value = JSON.stringify({ schemaVersion: 1, provider: "codex" });
  const saved = await fetch(`${origin}/api/persist`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key, value }),
  });
  assert.equal(saved.status, 200);
  const loaded = await fetch(`${origin}/api/persist?key=${encodeURIComponent(key)}`).then((res) => res.json());
  assert.equal(loaded.value, value);
});

test("router API matches the reconstructed Settings → Router contract", async () => {
  const reset = await fetch(`${origin}/api/router`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: "claude-code" }),
  }).then((res) => res.json());
  assert.equal(reset.provider, "claude-code");
  assert.equal(reset.box.mode, "remote");
  assert.equal(reset.local["claude-code"].installed, true);

  const updated = await fetch(`${origin}/api/router`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: "codex" }),
  }).then((res) => res.json());
  assert.equal(updated.provider, "codex");

  const docker = await fetch(`${origin}/api/router`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ boxRuntime: "local-docker" }),
  });
  assert.equal(docker.status, 400);
});

test("original renderer reply shapes pass the reconstructed validators", async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws/coordinator`);
  const frames = collect(ws);
  await opened(ws);
  ws.send(JSON.stringify({ kind: "lifecycle", phase: "hello", protocolVersion: 1 }));
  await frames.wait((frame) => frame.kind === "lifecycle" && frame.phase === "ready");

  const created = await call(ws, frames, "createAgent", { name: "Protocol", origin: "user" });
  const window = await call(ws, frames, "getAgentTranscriptWindow", { id: created.id, limit: 50 });
  assert.equal(Array.isArray(window.entries), true);
  assert.equal("threadCounts" in window && typeof window.threadCounts === "object", true);
  assert.equal(window.nextBeforeSeq, undefined);

  const acceptance = await call(ws, frames, "promptAcceptanceStatus", { clientNonce: "missing", accountSlot: "host" });
  assert.equal(typeof acceptance.outcome, "string");

  const channels = await call(ws, frames, "getAgentChannels", { id: created.id });
  assert.equal(Array.isArray(channels.manifests), true);
  assert.equal(Array.isArray(channels.connections), true);
  assert.equal(channels.manifests.some((item) => item.platform === "slack"), true);

  const secrets = await call(ws, frames, "getBoxSecretsStatus");
  assert.equal(Array.isArray(secrets.keys), true);
  assert.equal(typeof secrets.isApplied, "boolean");
  assert.equal(secrets.lastAppliedAtMs === null || typeof secrets.lastAppliedAtMs === "number", true);

  const connectUrl = await call(ws, frames, "getListenerConnectUrl", { platform: "slack" });
  assert.equal(typeof connectUrl.url, "string");

  const imported = await call(ws, frames, "importAgentWorkflowText", {
    id: created.id,
    name: "Pasted skill",
    text: "Label incoming pages.",
  });
  assert.equal(Array.isArray(imported.workflows), true);
  assert.equal(imported.workflows[0].name, "Pasted skill");

  const group = await call(ws, frames, "createGroup", { name: "Ops room", memberIds: [created.id] });
  assert.equal(group.isGroup, true);
  assert.deepEqual(group.memberIds, [created.id]);

  assert.equal(await call(ws, frames, "isAgentNetworkEnabled"), true);
  assert.equal(await call(ws, frames, "isGlobalSearchEnabled"), true);
  ws.close();
});

test("original plugins overlay chunk and persist DELETE are served", async () => {
  const chunk = await fetch(`${origin}/assets/view-Z6ralB4h.js`);
  assert.equal(chunk.status, 200);
  const html = await fetch(`${origin}/`).then((res) => res.text());
  assert.match(html, /index-lA9cgT4O\.js/);
  assert.doesNotMatch(html, /index-Dzsfzbih|CfEBmduA/);
  const deleted = await fetch(`${origin}/api/persist?eversync.client.slice.account_web.local_`, { method: "DELETE" });
  assert.equal(deleted.status, 200);
});

function opened(ws) {
  return new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
}

function collect(ws) {
  const frames = [];
  const waiters = new Set();
  ws.on("message", (raw) => {
    frames.push(JSON.parse(String(raw)));
    for (const waiter of [...waiters]) waiter();
  });
  const wait = (predicate, timeoutMs = 8000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timed out waiting for coordinator event")), timeoutMs);
    const check = () => {
      const found = frames.find(predicate);
      if (found == null) return;
      clearTimeout(timer);
      waiters.delete(check);
      resolve(found);
    };
    waiters.add(check);
    check();
  });
  return { frames, wait };
}

async function call(ws, frames, method, args = {}) {
  const requestId = `t-${crypto.randomUUID()}`;
  ws.send(JSON.stringify({ kind: "request", requestId, method, args }));
  const frame = await frames.wait((item) => item.kind === "reply" && item.requestId === requestId);
  if (frame.outcome.status !== "ok") throw new Error(frame.outcome.failure?.message || "failed");
  return frame.outcome.value;
}

async function waitFor(frames, match) {
  return frames.wait(match);
}

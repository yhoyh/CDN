import assert from "node:assert/strict";
import { test } from "node:test";

import { loadConfig, providerReady, publicConfig } from "../server/config.mjs";
import { iterateSse, normalizeMessages, parseSseChunk, streamProvider } from "../server/providers.mjs";

test("normalizeMessages keeps user/assistant turns", () => {
  const messages = normalizeMessages([
    { role: "user", content: "hello" },
    { role: "assistant", content: "hi" },
    { role: "user", content: "next" },
  ]);
  assert.equal(messages.length, 3);
  assert.equal(messages[2].role, "user");
});

test("normalizeMessages rejects empty or assistant-last payloads", () => {
  assert.throws(() => normalizeMessages([]), /at least one/);
  assert.throws(
    () => normalizeMessages([{ role: "assistant", content: "nope" }]),
    /last message must come from the user/,
  );
});

test("publicConfig hides API keys", () => {
  const config = loadConfig({
    ANTHROPIC_API_KEY: "sk-ant-secret",
    OPENAI_API_KEY: "sk-openai-secret",
    ACCESS_TOKEN: "gate",
    CLAUDE_MODEL: "claude-test",
    CODEX_MODEL: "codex-test",
  });
  const published = publicConfig(config);
  const blob = JSON.stringify(published);
  assert.equal(published.authRequired, true);
  assert.equal(published.providers.claude.configured, true);
  assert.equal(published.providers.codex.model, "codex-test");
  assert.equal(blob.includes("sk-ant-secret"), false);
  assert.equal(blob.includes("sk-openai-secret"), false);
});

test("providerReady respects demo mode and keys", () => {
  const missing = loadConfig({});
  assert.equal(providerReady(missing, "claude"), false);
  assert.equal(providerReady(loadConfig({ DEMO_MODE: "1" }), "codex"), true);
  assert.equal(providerReady(loadConfig({ OPENAI_API_KEY: "x" }), "codex"), true);
});

test("parseSseChunk reads named events", () => {
  const parsed = parseSseChunk("event: content_block_delta\ndata: {\"delta\":{\"text\":\"Hi\"}}");
  assert.equal(parsed.event, "content_block_delta");
  assert.equal(JSON.parse(parsed.data).delta.text, "Hi");
});

test("streamClaude maps Anthropic SSE into text deltas", async () => {
  const body = sseBody([
    "event: message_start\ndata: {\"message\":{\"usage\":{\"input_tokens\":9}}}",
    "event: content_block_delta\ndata: {\"delta\":{\"text\":\"Hel\"}}",
    "event: content_block_delta\ndata: {\"delta\":{\"text\":\"lo\"}}",
    "event: message_delta\ndata: {\"usage\":{\"output_tokens\":2}}",
  ]);
  const events = [];
  for await (const event of streamProvider({
    config: loadConfig({ ANTHROPIC_API_KEY: "key" }),
    provider: "claude",
    messages: [{ role: "user", content: "hi" }],
    fetchImpl: async () => new Response(body, { status: 200 }),
  })) {
    events.push(event);
  }
  assert.deepEqual(
    events.filter((event) => event.type === "delta").map((event) => event.text),
    ["Hel", "lo"],
  );
  assert.equal(events.at(-1).type, "done");
  assert.equal(events.at(-1).usage.inputTokens, 9);
  assert.equal(events.at(-1).usage.outputTokens, 2);
});

test("streamCodex maps OpenAI chat chunks into text deltas", async () => {
  const body = sseBody([
    'data: {"choices":[{"delta":{"content":"Code"}}]}',
    'data: {"choices":[{"delta":{"content":"x"}}],"usage":{"prompt_tokens":3,"completion_tokens":1}}',
    "data: [DONE]",
  ]);
  const events = [];
  for await (const event of streamProvider({
    config: loadConfig({ OPENAI_API_KEY: "key" }),
    provider: "codex",
    messages: [{ role: "user", content: "hi" }],
    fetchImpl: async (url, init) => {
      assert.match(String(url), /chat\/completions$/);
      const payload = JSON.parse(init.body);
      assert.equal(payload.model, "gpt-5.4");
      assert.equal(payload.messages[0].role, "system");
      return new Response(body, { status: 200 });
    },
  })) {
    events.push(event);
  }
  assert.deepEqual(
    events.filter((event) => event.type === "delta").map((event) => event.text),
    ["Code", "x"],
  );
  assert.equal(events.at(-1).usage.outputTokens, 1);
});

test("provider HTTP errors surface the upstream message", async () => {
  await assert.rejects(
    async () => {
      for await (const _event of streamProvider({
        config: loadConfig({ ANTHROPIC_API_KEY: "key" }),
        provider: "claude",
        messages: [{ role: "user", content: "hi" }],
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: { message: "invalid x-api-key" } }), { status: 401 }),
      })) {
        // drain
      }
    },
    /invalid x-api-key/,
  );
});

test("iterateSse splits mixed newline frames", async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("data: {\"a\":1}\n\n"));
      controller.enqueue(new TextEncoder().encode("event: ping\ndata: ok\n\n"));
      controller.close();
    },
  });
  const events = [];
  for await (const event of iterateSse(stream)) events.push(event);
  assert.equal(events.length, 2);
  assert.equal(events[1].event, "ping");
});

function sseBody(frames) {
  return `${frames.join("\n\n")}\n\n`;
}

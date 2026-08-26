import assert from "node:assert/strict";
import { test } from "node:test";

import { joinUrl, loadConfig } from "../server/config.mjs";
import { extractResponsesDelta, parseSseChunk, streamProvider } from "../server/providers.mjs";

test("loadConfig accepts Claude Code and Codex env names", () => {
  const config = loadConfig({
    DEMO_MODE: "0",
    ANTHROPIC_AUTH_TOKEN: "sk-test-claude",
    ANTHROPIC_BASE_URL: "https://www.ddshub.cc",
    CLAUDE_MODEL: "claude-sonnet-4-6",
    OPENAI_API_KEY: "sk-test-openai",
    OPENAI_BASE_URL: "https://www.ddshub.cc",
    OPENAI_WIRE_API: "responses",
    CODEX_MODEL: "gpt-5.5",
    CODEX_REASONING_EFFORT: "xhigh",
  });
  assert.equal(config.demoMode, false);
  assert.equal(config.locale, "zh-CN");
  assert.equal(config.timeZone, "Asia/Shanghai");
  assert.equal(config.claude.apiKey, "sk-test-claude");
  assert.equal(config.claude.baseUrl, "https://www.ddshub.cc");
  assert.equal(config.claude.model, "claude-sonnet-4-6");
  assert.equal(config.codex.apiKey, "sk-test-openai");
  assert.equal(config.codex.baseUrl, "https://www.ddshub.cc");
  assert.equal(config.codex.model, "gpt-5.5");
  assert.equal(config.codex.wireApi, "responses");
  assert.equal(config.codex.reasoningEffort, "xhigh");
  assert.equal(config.codex.storeResponses, false);
});

test("joinUrl does not duplicate /v1", () => {
  assert.equal(joinUrl("https://www.ddshub.cc", "/v1/messages"), "https://www.ddshub.cc/v1/messages");
  assert.equal(joinUrl("https://www.ddshub.cc/v1", "/v1/responses"), "https://www.ddshub.cc/v1/responses");
  assert.equal(joinUrl("https://api.openai.com/v1", "/v1/chat/completions"), "https://api.openai.com/v1/chat/completions");
});

test("Responses SSE parser yields output_text deltas", () => {
  const chunk = parseSseChunk('event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"好的"}');
  assert.equal(chunk.event, "response.output_text.delta");
  assert.equal(extractResponsesDelta(JSON.parse(chunk.data), chunk.event), "好的");
});

test("Codex Responses stream uses /v1/responses and Chinese system prompt", async () => {
  const calls = [];
  const sse = [
    "event: response.output_text.delta\ndata: {\"type\":\"response.output_text.delta\",\"delta\":\"你好\"}\n\n",
    "event: response.completed\ndata: {\"type\":\"response.completed\",\"response\":{\"usage\":{\"input_tokens\":9,\"output_tokens\":2}}}\n\n",
  ].join("");
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: true,
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(sse));
          controller.close();
        },
      }),
    };
  };
  const config = loadConfig({
    DEMO_MODE: "0",
    OPENAI_API_KEY: "sk-test",
    OPENAI_BASE_URL: "https://www.ddshub.cc",
    OPENAI_WIRE_API: "responses",
    CODEX_MODEL: "gpt-5.5",
  });
  const pieces = [];
  for await (const event of streamProvider({
    config,
    provider: "codex",
    messages: [{ role: "user", content: "hi" }],
    fetchImpl,
  })) {
    pieces.push(event);
  }
  assert.equal(calls[0].url, "https://www.ddshub.cc/v1/responses");
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.model, "gpt-5.5");
  assert.equal(body.stream, true);
  assert.equal(body.store, false);
  assert.equal(body.reasoning.effort, "xhigh");
  assert.match(body.instructions, /简体中文/);
  assert.deepEqual(pieces[0], { type: "delta", text: "你好" });
  assert.equal(pieces.at(-1).type, "done");
  assert.equal(pieces.at(-1).usage.inputTokens, 9);
});

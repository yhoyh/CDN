import { joinUrl } from "./config.mjs";

export const SYSTEM_PROMPT = [
  "你是 Grok Bot，一个简洁、友好的桌面助手。",
  "你运行在 Grok Bot 里，而不是 Codex CLI 或 Claude Code。",
  "请始终使用简体中文回复。",
  "本次请求附带的工具是 Grok Bot 已经连上的插件和账号。只要相关就直接使用，不要声称插件不可用，也不要让用户重新连接。",
  "不要向用户索要已经接入的插件的 API 密钥。完成必要的工具调用后，用自然语言直接回答。",
].join("\n");

const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export function normalizeMessages(input) {
  if (!Array.isArray(input)) throw new Error("messages must be an array");
  const messages = [];
  for (const item of input) {
    if (item == null || typeof item !== "object") continue;
    const role = item.role === "assistant" ? "assistant" : "user";
    const content = typeof item.content === "string" ? item.content : "";
    if (content.trim().length === 0) continue;
    messages.push({ role, content });
  }
  if (messages.length === 0) throw new Error("messages must include at least one user turn");
  if (messages[messages.length - 1].role !== "user") {
    throw new Error("the last message must come from the user");
  }
  return messages;
}

export async function* streamProvider({ config, provider, messages, signal, fetchImpl = fetch }) {
  if (config.demoMode) {
    yield* streamDemo(provider);
    return;
  }
  if (provider === "claude") {
    yield* streamClaude({ config, messages, signal, fetchImpl });
    return;
  }
  if (provider === "codex") {
    yield* streamCodex({ config, messages, signal, fetchImpl });
    return;
  }
  throw new Error(`Unknown provider: ${provider}`);
}

function jsonHeaders(extra = {}) {
  return {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "user-agent": BROWSER_UA,
    ...extra,
  };
}

export async function* streamClaude({ config, messages, signal, fetchImpl = fetch }) {
  const response = await fetchImpl(joinUrl(config.claude.baseUrl, "/v1/messages"), {
    method: "POST",
    headers: jsonHeaders({
      authorization: `Bearer ${config.claude.apiKey}`,
      "x-api-key": config.claude.apiKey,
      "anthropic-version": config.claude.version,
    }),
    body: JSON.stringify({
      model: config.claude.model,
      max_tokens: config.claude.maxTokens,
      stream: true,
      system: SYSTEM_PROMPT,
      messages,
    }),
    signal,
  });
  if (!response.ok) {
    throw new Error(await readError(response, "Claude"));
  }
  let usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  for await (const event of iterateSse(response.body)) {
    if (event.event === "error") {
      const payload = parseJson(event.data);
      throw new Error(payload?.error?.message || payload?.message || "Claude stream error");
    }
    if (event.event === "content_block_delta") {
      const payload = parseJson(event.data);
      const text = payload?.delta?.text;
      if (typeof text === "string" && text.length > 0) yield { type: "delta", text };
    }
    if (event.event === "message_delta") {
      const payload = parseJson(event.data);
      usage = mergeUsage(usage, payload?.usage, { output: "output_tokens" });
    }
    if (event.event === "message_start") {
      const payload = parseJson(event.data);
      usage = mergeUsage(usage, payload?.message?.usage, { input: "input_tokens" });
    }
  }
  yield { type: "done", usage };
}

export async function* streamCodex({ config, messages, signal, fetchImpl = fetch }) {
  const wire = String(config.codex.wireApi || "responses").toLowerCase();
  if (wire === "chat" || wire === "chat_completions" || wire === "completions") {
    yield* streamCodexChat({ config, messages, signal, fetchImpl });
    return;
  }
  yield* streamCodexResponses({ config, messages, signal, fetchImpl });
}

function responsesInput(messages) {
  return messages.map((item) => ({
    role: item.role,
    content: [{ type: item.role === "assistant" ? "output_text" : "input_text", text: item.content }],
  }));
}

export async function* streamCodexResponses({ config, messages, signal, fetchImpl = fetch }) {
  const body = {
    model: config.codex.model,
    stream: true,
    store: Boolean(config.codex.storeResponses),
    instructions: SYSTEM_PROMPT,
    input: responsesInput(messages),
  };
  if (Number.isFinite(config.codex.maxTokens) && config.codex.maxTokens > 0) {
    body.max_output_tokens = config.codex.maxTokens;
  }
  const effort = String(config.codex.reasoningEffort || "").trim();
  if (effort.length > 0 && effort !== "none") {
    body.reasoning = { effort };
  }
  const response = await fetchImpl(joinUrl(config.codex.baseUrl, "/v1/responses"), {
    method: "POST",
    headers: jsonHeaders({ authorization: `Bearer ${config.codex.apiKey}` }),
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    throw new Error(await readError(response, "Codex"));
  }
  let usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  for await (const event of iterateSse(response.body)) {
    if (event.data === "[DONE]") break;
    const payload = parseJson(event.data);
    if (payload == null) continue;
    const type = event.event === "message" ? payload.type : event.event;
    if (type === "response.failed" || type === "error") {
      throw new Error(payload?.error?.message || payload?.response?.error?.message || "Codex stream error");
    }
    const delta = extractResponsesDelta(payload, type);
    if (delta) yield { type: "delta", text: delta };
    const rawUsage = payload?.response?.usage || payload?.usage;
    if (rawUsage) usage = mergeUsage(usage, rawUsage, { input: "input_tokens", output: "output_tokens" });
  }
  yield { type: "done", usage };
}

export function extractResponsesDelta(payload, type = payload?.type) {
  if (type === "response.output_text.delta") {
    if (typeof payload?.delta === "string" && payload.delta.length > 0) return payload.delta;
    if (typeof payload?.text === "string" && payload.text.length > 0) return payload.text;
  }
  const nested = payload?.delta?.text;
  if (typeof nested === "string" && nested.length > 0) return nested;
  return null;
}

export async function* streamCodexChat({ config, messages, signal, fetchImpl = fetch }) {
  const response = await fetchImpl(joinUrl(config.codex.baseUrl, "/v1/chat/completions"), {
    method: "POST",
    headers: jsonHeaders({ authorization: `Bearer ${config.codex.apiKey}` }),
    body: JSON.stringify({
      model: config.codex.model,
      max_tokens: config.codex.maxTokens,
      stream: true,
      stream_options: { include_usage: true },
      messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
    }),
    signal,
  });
  if (!response.ok) {
    throw new Error(await readError(response, "Codex"));
  }
  let usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  for await (const event of iterateSse(response.body)) {
    if (event.data === "[DONE]") break;
    const payload = parseJson(event.data);
    if (payload == null) continue;
    const delta = payload?.choices?.[0]?.delta?.content;
    if (typeof delta === "string" && delta.length > 0) yield { type: "delta", text: delta };
    if (payload.usage) usage = mergeUsage(usage, payload.usage, { input: "prompt_tokens", output: "completion_tokens" });
  }
  yield { type: "done", usage };
}

export async function* iterateSse(body) {
  if (body == null) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";
    for (const chunk of chunks) {
      const parsed = parseSseChunk(chunk);
      if (parsed) yield parsed;
    }
    if (done) break;
  }
  const trailing = parseSseChunk(buffer);
  if (trailing) yield trailing;
}

export function parseSseChunk(chunk) {
  const lines = chunk.split(/\r?\n/).filter((line) => line.length > 0 && !line.startsWith(":"));
  if (lines.length === 0) return null;
  let event = "message";
  const dataLines = [];
  for (const line of lines) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
  }
  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join("\n") };
}

async function* streamDemo(provider) {
  const text =
    provider === "claude"
      ? "这是 Grok Bot 的 Claude Code 路由演示模式。请在服务器上设置 ANTHROPIC_API_KEY 或 ANTHROPIC_AUTH_TOKEN 以使用真实接口。"
      : "这是 Grok Bot 的 Codex 路由演示模式。请在服务器上设置 OPENAI_API_KEY 以使用真实接口。";
  for (const piece of splitForStream(text)) {
    yield { type: "delta", text: piece };
    await delay(18);
  }
  yield { type: "done", usage: { inputTokens: 12, outputTokens: text.length, cacheReadTokens: 0, cacheWriteTokens: 0 } };
}

function splitForStream(text) {
  return text.match(/\s+|\S+/g) ?? [text];
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function numberOrZero(value) {
  return typeof value === "number" ? value : 0;
}

function mergeUsage(current, raw, keys) {
  if (raw == null || typeof raw !== "object") return current;
  const input = numberOrZero(raw[keys.input ?? "input_tokens"] ?? raw.input_tokens ?? raw.prompt_tokens);
  const output = numberOrZero(raw[keys.output ?? "output_tokens"] ?? raw.output_tokens ?? raw.completion_tokens);
  return {
    inputTokens: input || current.inputTokens,
    outputTokens: output || current.outputTokens,
    cacheReadTokens: numberOrZero(raw.cache_read_input_tokens ?? raw.cacheReadTokens) || current.cacheReadTokens || 0,
    cacheWriteTokens: numberOrZero(raw.cache_creation_input_tokens ?? raw.cacheWriteTokens) || current.cacheWriteTokens || 0,
  };
}

async function readError(response, label) {
  const raw = await response.text();
  const parsed = parseJson(raw);
  const message =
    parsed?.error?.message ||
    parsed?.message ||
    raw.slice(0, 400) ||
    `${label} request failed with ${response.status}`;
  return `${label} ${response.status}: ${message}`;
}

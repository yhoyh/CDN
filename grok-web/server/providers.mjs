const SYSTEM_PROMPT = [
  "You are Grok Bot, a warm, concise desktop assistant.",
  "You are running inside Grok Bot, not inside Codex CLI or Claude Code.",
  "The tools supplied with this request are Grok Bot's already-connected plugins and accounts. Use them whenever they are relevant instead of claiming that a plugin is unavailable or asking the user to reconnect it.",
  "Never ask for an API key for an already-connected plugin. Respond directly to the user in natural language after completing any necessary tool calls.",
].join("\n");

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

export async function* streamClaude({ config, messages, signal, fetchImpl = fetch }) {
  const response = await fetchImpl(`${config.claude.baseUrl}/v1/messages`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": config.claude.apiKey,
      "anthropic-version": config.claude.version,
    },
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
  let usage = { inputTokens: 0, outputTokens: 0 };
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
      const output = payload?.usage?.output_tokens;
      if (typeof output === "number") usage = { ...usage, outputTokens: output };
    }
    if (event.event === "message_start") {
      const payload = parseJson(event.data);
      const input = payload?.message?.usage?.input_tokens;
      if (typeof input === "number") usage = { ...usage, inputTokens: input };
    }
  }
  yield { type: "done", usage };
}

export async function* streamCodex({ config, messages, signal, fetchImpl = fetch }) {
  const response = await fetchImpl(`${config.codex.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.codex.apiKey}`,
    },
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
  let usage = { inputTokens: 0, outputTokens: 0 };
  for await (const event of iterateSse(response.body)) {
    if (event.data === "[DONE]") break;
    const payload = parseJson(event.data);
    if (payload == null) continue;
    const delta = payload?.choices?.[0]?.delta?.content;
    if (typeof delta === "string" && delta.length > 0) yield { type: "delta", text: delta };
    if (payload.usage) {
      usage = {
        inputTokens: numberOrZero(payload.usage.prompt_tokens),
        outputTokens: numberOrZero(payload.usage.completion_tokens),
      };
    }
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
      ? "This is Grok Bot's Claude Code router in demo mode. Set ANTHROPIC_API_KEY on the server to use the official Anthropic Messages API."
      : "This is Grok Bot's Codex router in demo mode. Set OPENAI_API_KEY on the server to use the official OpenAI API.";
  for (const piece of splitForStream(text)) {
    yield { type: "delta", text: piece };
    await delay(18);
  }
  yield { type: "done", usage: { inputTokens: 12, outputTokens: text.length } };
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

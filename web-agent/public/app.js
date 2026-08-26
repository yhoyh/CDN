const TOKEN_KEY = "web-agent-token";
const STORE_KEY = "web-agent-threads";

const state = {
  config: null,
  provider: localStorage.getItem("web-agent-provider") || "claude",
  threads: loadThreads(),
  activeId: null,
  sending: false,
};

const els = {
  threads: document.querySelector("#threads"),
  transcript: document.querySelector("#transcript"),
  composer: document.querySelector("#composer"),
  prompt: document.querySelector("#prompt"),
  send: document.querySelector("#send"),
  hint: document.querySelector("#hint"),
  modelChip: document.querySelector("#model-chip"),
  gate: document.querySelector("#gate"),
  token: document.querySelector("#token"),
  gateForm: document.querySelector("#gate-form"),
  statusClaude: document.querySelector("#status-claude"),
  statusCodex: document.querySelector("#status-codex"),
};

document.querySelector("#new-chat").addEventListener("click", () => {
  createThread();
  render();
});

for (const button of document.querySelectorAll(".provider-switch button")) {
  button.addEventListener("click", () => {
    state.provider = button.dataset.provider;
    localStorage.setItem("web-agent-provider", state.provider);
    const thread = currentThread();
    if (thread) thread.provider = state.provider;
    saveThreads();
    render();
  });
}

els.composer.addEventListener("submit", async (event) => {
  event.preventDefault();
  await sendMessage();
});

els.prompt.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    els.composer.requestSubmit();
  }
});

els.gateForm.addEventListener("submit", () => {
  localStorage.setItem(TOKEN_KEY, els.token.value.trim());
});

boot().catch((error) => {
  els.hint.textContent = error.message;
});

async function boot() {
  if (state.threads.length === 0) createThread();
  state.activeId = state.threads[0].id;
  await refreshConfig();
  render();
}

async function refreshConfig() {
  const response = await api("/api/config");
  if (response.status === 401) {
    els.gate.showModal();
    throw new Error("需要访问令牌");
  }
  if (!response.ok) throw new Error("无法读取服务器配置");
  state.config = await response.json();
  if (state.config.authRequired && !token()) {
    els.gate.showModal();
  }
}

function createThread() {
  const thread = {
    id: crypto.randomUUID(),
    title: "新对话",
    provider: state.provider,
    messages: [],
  };
  state.threads.unshift(thread);
  state.activeId = thread.id;
  saveThreads();
  return thread;
}

function currentThread() {
  return state.threads.find((thread) => thread.id === state.activeId) || state.threads[0];
}

async function sendMessage() {
  const text = els.prompt.value.trim();
  if (!text || state.sending) return;
  const thread = currentThread();
  thread.provider = state.provider;
  if (thread.messages.length === 0) thread.title = text.slice(0, 28);
  thread.messages.push({ role: "user", content: text });
  thread.messages.push({ role: "assistant", content: "", provider: state.provider });
  els.prompt.value = "";
  state.sending = true;
  saveThreads();
  render();

  const assistant = thread.messages[thread.messages.length - 1];
  try {
    const response = await api("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: state.provider,
        messages: thread.messages.slice(0, -1),
      }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({ error: response.statusText }));
      throw new Error(payload.error || `请求失败 (${response.status})`);
    }
    await readStream(response, (delta) => {
      assistant.content += delta;
      renderTranscript();
    });
  } catch (error) {
    assistant.content = `请求失败：${error.message}`;
    assistant.error = true;
  } finally {
    state.sending = false;
    saveThreads();
    render();
    els.prompt.focus();
  }
}

async function readStream(response, onDelta) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) applySse(part, onDelta);
    if (done) break;
  }
  if (buffer.trim()) applySse(buffer, onDelta);
}

function applySse(chunk, onDelta) {
  const lines = chunk.split(/\r?\n/);
  let event = "message";
  const data = [];
  for (const line of lines) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    if (line.startsWith("data:")) data.push(line.slice(5).trim());
  }
  if (data.length === 0) return;
  const payload = JSON.parse(data.join("\n"));
  if (event === "error") throw new Error(payload.message || "stream error");
  if (event === "delta" && typeof payload.text === "string") onDelta(payload.text);
}

function render() {
  const cfg = state.config;
  const thread = currentThread();
  if (thread) state.provider = thread.provider || state.provider;

  for (const button of document.querySelectorAll(".provider-switch button")) {
    button.classList.toggle("active", button.dataset.provider === state.provider);
  }

  const provider = cfg?.providers?.[state.provider];
  els.modelChip.textContent = provider
    ? `${provider.label} · ${provider.model}${cfg.demoMode ? " · 演示" : ""}`
    : "正在读取配置";
  els.send.disabled = state.sending || (provider && !provider.configured);
  els.hint.textContent = cfg?.demoMode
    ? "当前是演示模式。配置官方 API 密钥后即可在服务器上调用真实 Claude / Codex。"
    : "密钥只保存在服务器环境变量中，浏览器拿不到。";

  paintStatus(els.statusClaude, cfg?.providers?.claude, "Claude");
  paintStatus(els.statusCodex, cfg?.providers?.codex, "Codex");

  els.threads.innerHTML = "";
  for (const item of state.threads) {
    const button = document.createElement("button");
    button.className = `thread${item.id === state.activeId ? " active" : ""}`;
    button.type = "button";
    button.innerHTML = `<strong></strong><small></small>`;
    button.querySelector("strong").textContent = item.title;
    button.querySelector("small").textContent = item.provider === "codex" ? "Codex" : "Claude";
    button.addEventListener("click", () => {
      state.activeId = item.id;
      state.provider = item.provider;
      render();
    });
    els.threads.append(button);
  }

  renderTranscript();
}

function renderTranscript() {
  const thread = currentThread();
  els.transcript.innerHTML = "";
  if (!thread || thread.messages.length === 0) {
    els.transcript.innerHTML = `
      <div class="empty">
        <h1>把 Claude 和 Codex 接到你的 Web 服务器</h1>
        <p>这是一套独立工作台，走官方 API。它不是 Grok Bot 桌面端的网页移植，也不使用本机 CLI 登录态。</p>
      </div>`;
    return;
  }
  for (const message of thread.messages) {
    const node = document.createElement("article");
    const provider = message.provider || thread.provider;
    node.className = `bubble ${message.role}${message.role === "assistant" ? ` ${provider}` : ""}${message.error ? " error" : ""}`;
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = message.role === "user" ? "你" : provider === "codex" ? "Codex" : "Claude";
    const body = document.createElement("div");
    body.innerHTML = renderMarkdown(message.content || (state.sending ? "…" : ""));
    node.append(meta, body);
    els.transcript.append(node);
  }
  els.transcript.scrollTop = els.transcript.scrollHeight;
}

function paintStatus(node, provider, label) {
  if (!provider) {
    node.textContent = `${label} · 检测中`;
    node.className = "status";
    return;
  }
  node.textContent = provider.configured ? `${label} · 已就绪` : `${label} · 未配置密钥`;
  node.className = `status ${provider.configured ? "ok" : "bad"}`;
}

function renderMarkdown(text) {
  const escaped = escapeHtml(text);
  const withCode = escaped.replace(/```([\s\S]*?)```/g, (_full, code) => `<pre><code>${code}</code></pre>`);
  return withCode.replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\n/g, "<br>");
}

function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function loadThreads() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveThreads() {
  localStorage.setItem(STORE_KEY, JSON.stringify(state.threads.slice(0, 40)));
}

function token() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const value = token();
  if (value) headers.set("authorization", `Bearer ${value}`);
  return fetch(path, { ...options, headers });
}

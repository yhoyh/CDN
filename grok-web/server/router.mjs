import { mapRouterProvider } from "./config.mjs";

export const ROUTER_KEY = "settings.router-provider.v1";
export const USAGE_KEY = "settings.inference-router-usage.v1";
export const BOX_KEY = "settings.box-runtime.v1";
export const SECRETS_KEY = "desktop.secrets.v1";
export const PROVIDERS = ["cursor", "claude-code", "codex", "openrouter"];

export function emptyUsage() {
  const empty = () => ({
    requests: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    lastUsedAt: null,
  });
  return {
    schemaVersion: 1,
    providers: {
      cursor: empty(),
      "claude-code": empty(),
      codex: empty(),
      openrouter: empty(),
    },
  };
}

export function readSecrets(store) {
  try {
    const raw = store.getPersist(SECRETS_KEY);
    const value = raw == null ? {} : JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function readProvider(store) {
  try {
    const raw = store.getPersist(ROUTER_KEY);
    const value = raw == null ? null : JSON.parse(raw);
    if (value && typeof value === "object" && PROVIDERS.includes(value.provider)) return value.provider;
    if (PROVIDERS.includes(raw)) return raw;
  } catch {
    // ignore
  }
  return "claude-code";
}

export function writeProvider(store, provider) {
  if (!PROVIDERS.includes(provider)) throw Object.assign(new Error("Unknown inference provider."), { code: "invalid-argument" });
  store.setPersist(ROUTER_KEY, JSON.stringify({ schemaVersion: 1, provider }));
  return provider;
}

export function readUsage(store) {
  try {
    const raw = store.getPersist(USAGE_KEY);
    const value = raw == null ? null : JSON.parse(raw);
    if (value?.schemaVersion !== 1 || typeof value.providers !== "object") return emptyUsage();
    const usage = emptyUsage();
    for (const provider of PROVIDERS) {
      const item = value.providers?.[provider];
      if (item && typeof item === "object") {
        usage.providers[provider] = {
          requests: Number(item.requests) || 0,
          inputTokens: Number(item.inputTokens) || 0,
          outputTokens: Number(item.outputTokens) || 0,
          cacheReadTokens: Number(item.cacheReadTokens) || 0,
          cacheWriteTokens: Number(item.cacheWriteTokens) || 0,
          lastUsedAt: typeof item.lastUsedAt === "string" ? item.lastUsedAt : null,
        };
      }
    }
    return usage;
  } catch {
    return emptyUsage();
  }
}

export function recordUsage(store, provider, delta = {}) {
  const usage = readUsage(store);
  const current = usage.providers[provider] ?? emptyUsage().providers["claude-code"];
  usage.providers[provider] = {
    requests: current.requests + 1,
    inputTokens: current.inputTokens + (Number(delta.inputTokens) || 0),
    outputTokens: current.outputTokens + (Number(delta.outputTokens) || 0),
    cacheReadTokens: current.cacheReadTokens + (Number(delta.cacheReadTokens) || 0),
    cacheWriteTokens: current.cacheWriteTokens + (Number(delta.cacheWriteTokens) || 0),
    lastUsedAt: new Date().toISOString(),
  };
  store.setPersist(USAGE_KEY, JSON.stringify(usage));
  return usage;
}

export function readBoxRuntime(store) {
  const mode = store.getPersist(BOX_KEY) === "local-docker" ? "local-docker" : "remote";
  return {
    mode,
    status: {
      detail: mode === "local-docker"
        ? "This web host does not start a local Docker VM."
        : "Shell, files and computer use run on Grok Bot's remote computer.",
    },
  };
}

export function writeBoxRuntime(store, mode) {
  if (mode === "local-docker") {
    throw Object.assign(new Error("Local Docker VM is only available in the desktop reconstruction, not this Linux web host."), { code: "unavailable" });
  }
  if (mode !== "remote") throw Object.assign(new Error("Unknown box runtime."), { code: "invalid-argument" });
  store.setPersist(BOX_KEY, mode);
  return readBoxRuntime(store);
}

export function runtimeConfig(store, config, env = process.env) {
  const secrets = readSecrets(store);
  const claudeKey = String(secrets.ANTHROPIC_API_KEY || config.claude.apiKey || "").trim();
  const openaiKey = String(secrets.OPENAI_API_KEY || config.codex.apiKey || "").trim();
  const openRouterKey = String(secrets.OPENROUTER_API_KEY || config.openrouter.apiKey || "").trim();
  const hasKey = claudeKey.length > 0 || openaiKey.length > 0 || openRouterKey.length > 0;
  const forcedOn = env.DEMO_MODE === "1" || env.DEMO_MODE === "true";
  const forcedOff = env.DEMO_MODE === "0" || env.DEMO_MODE === "false";
  return {
    ...config,
    demoMode: forcedOn || (!forcedOff && !hasKey),
    claude: { ...config.claude, apiKey: claudeKey },
    codex: { ...config.codex, apiKey: openaiKey },
    openrouter: { ...config.openrouter, apiKey: openRouterKey },
  };
}

export function localStatus(store, config) {
  const runtime = runtimeConfig(store, config);
  return {
    "claude-code": {
      installed: true,
      authenticated: runtime.claude.apiKey.length > 0 || runtime.demoMode,
      executablePath: null,
    },
    codex: {
      installed: true,
      authenticated: runtime.codex.apiKey.length > 0 || runtime.demoMode,
      executablePath: null,
    },
  };
}

export function routerSnapshot(store, config) {
  return {
    provider: readProvider(store),
    usage: readUsage(store),
    local: localStatus(store, config),
  };
}

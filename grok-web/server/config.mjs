import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DOTENV_PATH = resolve(ROOT, ".env");

export function applyDotEnv(filePath = DOTENV_PATH, env = process.env) {
  let raw = "";
  try {
    raw = readFileSync(filePath, "utf8");
  } catch {
    return env;
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (env[key] == null || String(env[key]).length === 0) env[key] = value;
  }
  return env;
}

export function trimSlash(value) {
  return String(value ?? "").replace(/\/+$/, "");
}

export function joinUrl(base, path) {
  const root = trimSlash(base || "");
  const suffix = path.startsWith("/") ? path : `/${path}`;
  if (root.endsWith("/v1") && suffix.startsWith("/v1/")) return `${root}${suffix.slice(3)}`;
  return `${root}${suffix}`;
}

function firstNonEmpty(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) return value.trim();
  }
  return "";
}

export function loadConfig(env = process.env) {
  if (env === process.env) applyDotEnv(DOTENV_PATH, env);
  const claudeKey = firstNonEmpty(env.ANTHROPIC_API_KEY, env.ANTHROPIC_AUTH_TOKEN);
  const openaiKey = firstNonEmpty(env.OPENAI_API_KEY, env.OPENAI_AUTH_TOKEN);
  const openRouterKey = firstNonEmpty(env.OPENROUTER_API_KEY);
  const hasKey = claudeKey.length > 0 || openaiKey.length > 0 || openRouterKey.length > 0;
  const demoMode = env.DEMO_MODE === "1" || env.DEMO_MODE === "true" || (env.DEMO_MODE !== "0" && !hasKey);
  const locale = firstNonEmpty(env.GROK_LOCALE) || "zh-CN";
  return {
    port: Number.parseInt(env.PORT || "8787", 10),
    host: env.HOST?.trim() || "0.0.0.0",
    demoMode,
    locale: locale.replace(/\.UTF-8$/i, ""),
    timeZone: firstNonEmpty(env.GROK_TIMEZONE, env.TZ) || "Asia/Shanghai",
    composeDelayMs: Number.parseInt(env.GROK_COMPOSE_DELAY_MS || "350", 10),
    claude: {
      apiKey: claudeKey,
      baseUrl: trimSlash(firstNonEmpty(env.ANTHROPIC_BASE_URL, env.ANTHROPIC_API_BASE) || "https://api.anthropic.com"),
      version: env.ANTHROPIC_VERSION?.trim() || "2023-06-01",
      model: firstNonEmpty(env.CLAUDE_MODEL, env.ANTHROPIC_MODEL) || "claude-sonnet-4-6",
      maxTokens: Number.parseInt(env.CLAUDE_MAX_TOKENS || "4096", 10),
    },
    codex: {
      apiKey: openaiKey,
      baseUrl: trimSlash(firstNonEmpty(env.OPENAI_BASE_URL, env.OPENAI_API_BASE) || "https://api.openai.com/v1"),
      model: firstNonEmpty(env.CODEX_MODEL, env.OPENAI_MODEL) || "gpt-5.5",
      maxTokens: Number.parseInt(env.CODEX_MAX_TOKENS || "4096", 10),
      wireApi: firstNonEmpty(env.OPENAI_WIRE_API, env.CODEX_WIRE_API) || "responses",
      reasoningEffort: firstNonEmpty(env.CODEX_REASONING_EFFORT, env.OPENAI_REASONING_EFFORT) || "xhigh",
      storeResponses: env.CODEX_STORE_RESPONSES === "1" || env.CODEX_STORE_RESPONSES === "true",
    },
    openrouter: {
      apiKey: openRouterKey,
      baseUrl: trimSlash(env.OPENROUTER_API_BASE || "https://openrouter.ai/api/v1"),
      model: env.OPENROUTER_MODEL?.trim() || "anthropic/claude-sonnet-4.5",
      maxTokens: Number.parseInt(env.OPENROUTER_MAX_TOKENS || "4096", 10),
    },
  };
}

export function mapRouterProvider(provider, config) {
  if (provider === "codex") return "codex";
  if (provider === "openrouter") return config.openrouter.apiKey ? "openrouter" : "codex";
  if (provider === "claude-code") return "claude";
  if (config.claude.apiKey || config.demoMode) return "claude";
  if (config.codex.apiKey) return "codex";
  return "claude";
}

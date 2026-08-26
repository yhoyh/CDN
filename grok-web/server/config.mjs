export function loadConfig(env = process.env) {
  const claudeKey = env.ANTHROPIC_API_KEY?.trim() || "";
  const openaiKey = env.OPENAI_API_KEY?.trim() || "";
  const openRouterKey = env.OPENROUTER_API_KEY?.trim() || "";
  const hasKey = claudeKey.length > 0 || openaiKey.length > 0 || openRouterKey.length > 0;
  const demoMode = env.DEMO_MODE === "1" || env.DEMO_MODE === "true" || (env.DEMO_MODE !== "0" && !hasKey);
  return {
    port: Number.parseInt(env.PORT || "8787", 10),
    host: env.HOST?.trim() || "0.0.0.0",
    demoMode,
    composeDelayMs: Number.parseInt(env.GROK_COMPOSE_DELAY_MS || "350", 10),
    claude: {
      apiKey: claudeKey,
      baseUrl: trimSlash(env.ANTHROPIC_API_BASE || "https://api.anthropic.com"),
      version: env.ANTHROPIC_VERSION?.trim() || "2023-06-01",
      model: env.CLAUDE_MODEL?.trim() || "claude-sonnet-4-5",
      maxTokens: Number.parseInt(env.CLAUDE_MAX_TOKENS || "4096", 10),
    },
    codex: {
      apiKey: openaiKey,
      baseUrl: trimSlash(env.OPENAI_API_BASE || "https://api.openai.com/v1"),
      model: env.CODEX_MODEL?.trim() || "gpt-5.4",
      maxTokens: Number.parseInt(env.CODEX_MAX_TOKENS || "4096", 10),
    },
    openrouter: {
      apiKey: openRouterKey,
      baseUrl: trimSlash(env.OPENROUTER_API_BASE || "https://openrouter.ai/api/v1"),
      model: env.OPENROUTER_MODEL?.trim() || "anthropic/claude-sonnet-4.5",
      maxTokens: Number.parseInt(env.OPENROUTER_MAX_TOKENS || "4096", 10),
    },
  };
}

function trimSlash(value) {
  return value.replace(/\/+$/, "");
}

export function mapRouterProvider(provider, config) {
  if (provider === "codex") return "codex";
  if (provider === "openrouter") return config.openrouter.apiKey ? "openrouter" : "codex";
  if (provider === "claude-code") return "claude";
  if (config.claude.apiKey || config.demoMode) return "claude";
  if (config.codex.apiKey) return "codex";
  return "claude";
}

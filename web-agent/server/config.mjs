export function loadConfig(env = process.env) {
  const demoMode = env.DEMO_MODE === "1" || env.DEMO_MODE === "true";
  return {
    port: Number.parseInt(env.PORT || "8787", 10),
    host: env.HOST?.trim() || "0.0.0.0",
    accessToken: env.ACCESS_TOKEN?.trim() || "",
    demoMode,
    claude: {
      apiKey: env.ANTHROPIC_API_KEY?.trim() || "",
      baseUrl: trimSlash(env.ANTHROPIC_API_BASE || "https://api.anthropic.com"),
      version: env.ANTHROPIC_VERSION?.trim() || "2023-06-01",
      model: env.CLAUDE_MODEL?.trim() || "claude-sonnet-4-5",
      maxTokens: Number.parseInt(env.CLAUDE_MAX_TOKENS || "4096", 10),
    },
    codex: {
      apiKey: env.OPENAI_API_KEY?.trim() || "",
      baseUrl: trimSlash(env.OPENAI_API_BASE || "https://api.openai.com/v1"),
      model: env.CODEX_MODEL?.trim() || "gpt-5.4",
      maxTokens: Number.parseInt(env.CODEX_MAX_TOKENS || "4096", 10),
    },
  };
}

export function publicConfig(config) {
  return {
    demoMode: config.demoMode,
    authRequired: config.accessToken.length > 0,
    providers: {
      claude: {
        id: "claude",
        label: "Claude",
        configured: config.demoMode || config.claude.apiKey.length > 0,
        model: config.claude.model,
      },
      codex: {
        id: "codex",
        label: "Codex",
        configured: config.demoMode || config.codex.apiKey.length > 0,
        model: config.codex.model,
      },
    },
  };
}

export function providerReady(config, provider) {
  if (config.demoMode) return true;
  if (provider === "claude") return config.claude.apiKey.length > 0;
  if (provider === "codex") return config.codex.apiKey.length > 0;
  return false;
}

function trimSlash(value) {
  return value.replace(/\/+$/, "");
}

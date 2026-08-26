import type {
  CoordinatorPortBridge,
  CursorAuthStatus,
  DesktopBridge,
  DesktopUpdateStatus,
  McpCatalogEntry,
  McpServerState,
  McpServerSummary,
  McpToolSummary,
  ThemeState,
  TransferredCoordinatorPort,
} from "../recovered/contracts/desktop-bridge";
import { PLUGIN_CATALOG, catalogEntry, defaultTools, glyph, serverFromInstall } from "./plugin-catalog";

const persistencePrefix = "grok-web.persist.";
const loggedIn: CursorAuthStatus = {
  kind: "logged-in",
  authId: "web-local",
  email: "local@grok-web",
  displayName: "Web",
  isAnysphereUser: false,
};

const updateStatus: DesktopUpdateStatus = {
  state: { type: "disabled", reason: "not-packaged" },
  currentVersion: "0.18.0-web",
  currentTrack: "stable",
  trackOverride: null,
  buildDefaultTrack: "stable",
  availableTracks: ["stable"],
  isTrackManagedByPolicy: false,
  isBelowMinimumVersion: false,
  autoUpdateWhenIdleOptIn: false,
  autoUpdateWhenIdleGateEnabled: false,
};

function resolvedTheme(): "light" | "dark" {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function noopUnsub(): () => void {
  return () => {};
}

async function persistRead(key: string): Promise<string | null> {
  try {
    const response = await fetch(`/api/persist?key=${encodeURIComponent(key)}`);
    if (response.ok) {
      const payload = await response.json() as { value?: string | null };
      if (typeof payload.value === "string") {
        localStorage.setItem(persistencePrefix + key, payload.value);
        return payload.value;
      }
    }
  } catch {
    // Fall through to local storage when the host is still booting.
  }
  return localStorage.getItem(persistencePrefix + key);
}

async function persistWrite(key: string, value: string): Promise<void> {
  localStorage.setItem(persistencePrefix + key, value);
  try {
    await fetch("/api/persist", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, value }),
    });
  } catch {
    // Local cache is enough for the current session.
  }
}

async function persistRemove(key: string): Promise<void> {
  localStorage.removeItem(persistencePrefix + key);
  try {
    await fetch(`/api/persist?key=${encodeURIComponent(key)}`, { method: "DELETE" });
  } catch {
    // ignore
  }
}

async function persistJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await persistRead(key);
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function persistJsonWrite(key: string, value: unknown): Promise<void> {
  await persistWrite(key, JSON.stringify(value));
}

function createCoordinatorPort(): CoordinatorPortBridge {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const url = `${protocol}//${location.host}/ws/coordinator`;
  return {
    claim(consumer) {
      let socket: WebSocket | null = null;
      return {
        request() {
          socket?.close();
          socket = new WebSocket(url);
          consumer.onPort(wrapSocket(socket));
        },
        release() {
          socket?.close();
          socket = null;
        },
      };
    },
  };
}

function wrapSocket(socket: WebSocket): TransferredCoordinatorPort {
  const messageListeners = new Set<(event: { data: unknown }) => void>();
  const closeListeners = new Set<(event: Record<string, never>) => void>();
  const queue: unknown[] = [];
  socket.addEventListener("open", () => {
    while (queue.length > 0) socket.send(JSON.stringify(queue.shift()));
  });
  socket.addEventListener("message", (event) => {
    let data: unknown = event.data;
    if (typeof event.data === "string") {
      try { data = JSON.parse(event.data); } catch { data = event.data; }
    }
    for (const listener of messageListeners) listener({ data });
  });
  socket.addEventListener("close", () => {
    for (const listener of closeListeners) listener({});
  });
  return {
    postMessage(message) {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
      else queue.push(message);
    },
    close() { socket.close(); },
    start() {},
    addEventListener(type, listener) {
      if (type === "message") messageListeners.add(listener as (event: { data: unknown }) => void);
      else closeListeners.add(listener as (event: Record<string, never>) => void);
    },
  };
}

function createDesktopBridge(): DesktopBridge {
  const themeListeners = new Set<(value: ThemeState) => void>();
  const accountListeners = new Set<(value: CursorAuthStatus) => void>();
  let theme: ThemeState = { preference: "system", resolved: resolvedTheme() };
  let localToolPermission: unknown = { mode: "ask" };
  const mcpListeners = new Set<(value: { serverId: string; accountKey?: string; status: string }) => void>();

  return {
    resolveAttachmentMedia: async () => null,
    readAttachmentText: async () => ({ kind: "text", text: "", truncated: false, bytes: 0 }),
    readAttachmentBytes: async () => ({ kind: "bytes", bytes: new Uint8Array() }),
    downloadAttachment: async () => undefined,
    getLinkMetadata: async () => null,
    openExternal: async (url) => { window.open(url, "_blank", "noopener"); },
    openCloudAgent: async () => undefined,
    stageAttachmentBytes: async () => ({ ok: false, reason: "failed" }),
    commitStagedAttachments: async () => [],
    discardStagedAttachment: async () => undefined,
    mcp: createMcpBridge(mcpListeners),
    forceGatewayReconnect: async () => undefined,
    pickAvatarSource: async () => null,
    pickAvatarFile: async () => null,
    generateAgentAvatarImage: async (description) => dataUrlAvatar(description),
    onFocusAgent: () => noopUnsub(),
    onDeepLink: () => noopUnsub(),
    deepLinksReady: async () => undefined,
    getBoxMigrationStatus: async () => ({ state: "idle" }),
    onBoxMigration: () => noopUnsub(),
    onDevBoxRebuild: () => noopUnsub(),
    onOpenFeedback: () => noopUnsub(),
    onOpenAbout: () => noopUnsub(),
    submitFeedback: async () => undefined,
    onWidgetGallery: () => noopUnsub(),
    onForceOnboarding: () => noopUnsub(),
    transcribeAudio: async () => ({ text: "" }),
    cursorAccount: {
      getStatus: async () => loggedIn,
      login: async () => undefined,
      cancelLogin: async () => undefined,
      logout: async () => undefined,
      updateName: async () => undefined,
      getAvatar: async () => null,
      getWeeklyUsage: async () => null,
      getUsageSummary: async () => ({
        isEnterprise: false,
        sandUsagePercent: 0,
        sandUsageResetTimestampMs: null,
        hasAvailableUsage: true,
        isSandTrial: false,
        hasEndedSandTrial: false,
        hasNonZeroIncludedLimit: true,
        canCancelSandTrial: false,
        onDemand: null,
        upgradeCta: null,
      }),
      getPrReviewPreferences: async () => null,
      getPrivacyModeEnabled: async () => false,
      getSandAccess: async () => ({ state: "granted", reason: "none" }),
      getSandAccessFresh: async () => ({ state: "granted", reason: "none" }),
      invokeDashboardAction: async () => undefined,
      cancelTrial: async () => undefined,
      onStatusChanged(listener) {
        accountListeners.add(listener);
        return () => accountListeners.delete(listener);
      },
    },
    experiments: {
      initialSnapshot: experimentSnapshot(),
      getSnapshot: async () => experimentSnapshot(),
      applyFeatureFlagOverride: async () => undefined,
      refresh: async () => undefined,
      startRpcTraceWindow: async () => undefined,
      onChanged: () => noopUnsub(),
    },
    platform: "darwin",
    isDev: false,
    getWindowState: async () => ({ isFullscreen: false, isMaximized: true }),
    onWindowStateEvent: () => noopUnsub(),
    getZoomFactor: () => 1,
    onZoomFactorEvent: () => noopUnsub(),
    windowControls: {
      minimize: async () => undefined,
      toggleMaximize: async () => undefined,
      close: async () => undefined,
      setTitleBarOverlayTone: async () => undefined,
      resizeWidth: async () => undefined,
    },
    foreverBox: {
      forceRecreate: async () => undefined,
      update: async () => undefined,
      onVncUserPresence: () => noopUnsub(),
      onDevBoxPullProgress: () => noopUnsub(),
      egressTunnel: {
        initial: false,
        initialStatus: { enabled: false, available: false },
        get: async () => false,
        set: async () => undefined,
        onChanged: () => noopUnsub(),
        getStatus: async () => ({ enabled: false, available: false }),
        onStatusChanged: () => noopUnsub(),
      },
      webauthnProxy: {
        initial: false,
        get: async () => false,
        set: async () => undefined,
        onChanged: () => noopUnsub(),
      },
    },
    onboarding: {
      getSeen: async () => true,
      setSeen: async () => undefined,
      onSkip: () => noopUnsub(),
    },
    telemetry: new Proxy({} as DesktopBridge["telemetry"], { get: () => () => undefined }),
    timeZone: {
      get: async () => ({ detectedTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, overrideTimeZone: null }),
      setOverride: async () => undefined,
    },
    autoReviewInstructions: {
      get: async () => ({ isEnabled: false, allowInstructions: [], blockInstructions: [] }),
      set: async () => undefined,
    },
    localToolPermission: {
      get: async () => localToolPermission,
      set: async (permission) => { localToolPermission = permission; },
      ceiling: async () => localToolPermission,
      recordApproval: async () => undefined,
      clearApprovals: async () => undefined,
    },
    theme: {
      initial: theme,
      get: async () => theme,
      async set(preference) {
        theme = { preference, resolved: preference === "system" ? resolvedTheme() : preference };
        for (const listener of themeListeners) listener(theme);
      },
      onChanged(listener) {
        themeListeners.add(listener);
        return () => themeListeners.delete(listener);
      },
    },
    secrets: {
      async list() {
        const secrets = await persistJson<Record<string, string>>("desktop.secrets.v1", {});
        return { keys: Object.keys(secrets), isPersistent: true };
      },
      async reveal(key: string) {
        const secrets = await persistJson<Record<string, string>>("desktop.secrets.v1", {});
        return Object.hasOwn(secrets, key) ? secrets[key] : null;
      },
      async upsert(entries: Record<string, string>) {
        const secrets = await persistJson<Record<string, string>>("desktop.secrets.v1", {});
        Object.assign(secrets, entries);
        await persistJsonWrite("desktop.secrets.v1", secrets);
        return { synced: true };
      },
      async remove(keys: readonly string[]) {
        const secrets = await persistJson<Record<string, string>>("desktop.secrets.v1", {});
        for (const key of keys) delete secrets[key];
        await persistJsonWrite("desktop.secrets.v1", secrets);
        return { synced: true };
      },
    },
    agent: {
      getPinnedAgents: async () => persistJson<string[]>("desktop.pinned-agents.v1", []),
      setPinnedAgents: async (ids) => {
        const next = [...ids];
        await persistJsonWrite("desktop.pinned-agents.v1", next);
        return next;
      },
      getSidebarSections: async () => persistJson("desktop.sidebar-sections.v1", []),
      setSidebarSections: async (sections) => {
        const next = [...sections];
        await persistJsonWrite("desktop.sidebar-sections.v1", next);
        return next;
      },
      getDefaultModel: async () => ({ modelId: "default", maxMode: false, parameters: [] }),
      setDefaultModel: async () => undefined,
      getComputerUseModel: async () => null,
      setComputerUseModel: async () => undefined,
      getAvailableModels: async () => ([
        { id: "default", label: "Auto", description: "Router chooses Claude Code, Codex, or OpenRouter." },
        { id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5", description: "Anthropic Messages API" },
        { id: "gpt-5.4", label: "GPT-5.4", description: "OpenAI API" },
      ]),
      async getInferenceRouter() {
        const response = await fetch("/api/router");
        if (!response.ok) throw new Error(`Router status ${response.status}`);
        return await response.json();
      },
      async setInferenceRouter(provider: string) {
        const response = await fetch("/api/router", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ provider }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error || `Router status ${response.status}`);
        return payload;
      },
      async getBoxRuntime() {
        const response = await fetch("/api/router");
        if (!response.ok) throw new Error(`Router status ${response.status}`);
        const payload = await response.json() as { box?: unknown };
        return payload.box ?? { mode: "remote", status: null };
      },
      async setBoxRuntime(mode: string) {
        const response = await fetch("/api/router", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ boxRuntime: mode }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error || `Router status ${response.status}`);
        return payload.box ?? payload;
      },
      clientPersistence: {
        read: persistRead,
        write: persistWrite,
        remove: persistRemove,
        listKeys: async (prefix) => Object.keys(localStorage)
          .filter((key) => key.startsWith(persistencePrefix + prefix))
          .map((key) => key.slice(persistencePrefix.length)),
        migrateFromLocalStorage: async () => undefined,
      },
    },
    update: {
      getStatus: async () => updateStatus,
      check: async () => updateStatus,
      setTrack: async () => undefined,
      quitAndInstall: async () => undefined,
      setAutoUpdateWhenIdleOptIn: async () => undefined,
      onStatusEvent: () => noopUnsub(),
    },
    attachProdBox: {
      getStatus: async () => ({ enabled: false }),
      setEnabled: async () => undefined,
    },
  } as DesktopBridge;
}

function experimentSnapshot() {
  return {
    isInitialized: true,
    featureGates: {
      sand_usage_page: true,
      sand_agent_network: true,
      sand_global_search: true,
      sand_spotlight: true,
      grok_bot_dynamic_tools: true,
      sand_multitask: true,
      sand_auto_review: true,
      sand_pr_menu: true,
      sand_teach_by_demonstration: true,
      sand_special_settings: true,
    },
    experiments: {},
    dynamicConfigs: {},
  };
}

function fallbackDesktop(desktop: DesktopBridge): DesktopBridge {
  const wrap = (value: object): object => new Proxy(value, {
    get(target, property, receiver) {
      if (property === "then") return undefined;
      const inner = Reflect.get(target, property, receiver);
      if (inner !== undefined) {
        return typeof inner === "object" && inner !== null && !Array.isArray(inner) ? wrap(inner) : inner;
      }
      return async () => null;
    },
  });
  return wrap(desktop) as DesktopBridge;
}

const MCP_SERVERS_KEY = "desktop.mcp.servers.v1";
const MCP_TOOLS_KEY = "desktop.mcp.tools.v1";

function createMcpBridge(mcpListeners: Set<(value: { serverId: string; accountKey?: string; status: string }) => void>) {
  const loadServers = () => persistJson<McpServerSummary[]>(MCP_SERVERS_KEY, []);
  const saveServers = (servers: McpServerSummary[]) => persistJsonWrite(MCP_SERVERS_KEY, servers);
  const state = async (): Promise<McpServerState> => ({ servers: await loadServers() });
  const loadTools = () => persistJson<Record<string, McpToolSummary[]>>(MCP_TOOLS_KEY, {});
  const saveTools = (tools: Record<string, McpToolSummary[]>) => persistJsonWrite(MCP_TOOLS_KEY, tools);

  return {
    list: state,
    async effectivePlugins() {
      const { servers } = await state();
      return servers.map((server) => ({
        pluginId: server.pluginId ?? server.serverIdentifier,
        name: server.serverIdentifier,
        displayName: server.name,
        installMode: "user" as const,
        isEnabled: server.status !== "disconnected",
      }));
    },
    catalog: async (): Promise<McpCatalogEntry[]> => [...PLUGIN_CATALOG],
    teamPopularity: async () => Object.fromEntries(PLUGIN_CATALOG.map((entry, index) => [entry.id, PLUGIN_CATALOG.length - index])),
    pluginLogo: async (url: string) => {
      if (typeof url === "string" && url.startsWith("data:")) return url;
      const match = PLUGIN_CATALOG.find((entry) => entry.iconUrl === url);
      return match?.iconUrl ?? (typeof url === "string" && url.length > 0 ? glyph("P", "#1084fe") : null);
    },
    async install(request: { entryId: string; values?: Record<string, string> }) {
      const entry = catalogEntry(request.entryId);
      if (entry == null) return state();
      const servers = await loadServers();
      const nextServer = serverFromInstall(entry, request.values ?? {});
      const next = [...servers.filter((server) => server.id !== nextServer.id), nextServer];
      await saveServers(next);
      const tools = await loadTools();
      tools[nextServer.id] = defaultTools(entry.id);
      await saveTools(tools);
      return { servers: next };
    },
    async updatePluginInstall(request: { pluginId: string; values: Record<string, string> }) {
      const servers = (await loadServers()).map((server) =>
        server.pluginId === request.pluginId || server.serverIdentifier === request.pluginId
          ? { ...server, url: request.values.url || server.url, customInstructions: request.values.instructions ?? server.customInstructions }
          : server,
      );
      await saveServers(servers);
      return { servers };
    },
    async remove(serverId: string) {
      const servers = await loadServers();
      const next = servers.filter((server) => server.id !== serverId);
      await saveServers(next);
      return { state: { servers: next }, removed: next.length !== servers.length };
    },
    async uninstallPlugin(pluginId: string) {
      const servers = await loadServers();
      const next = servers.filter((server) => server.pluginId !== pluginId && server.serverIdentifier !== pluginId);
      await saveServers(next);
      return { state: { servers: next }, removed: next.length !== servers.length };
    },
    async authenticate(serverId: string) {
      const servers = await loadServers();
      const server = servers.find((item) => item.id === serverId);
      if (server == null) return { status: "not-configured" as const, serverName: serverId };
      const next = servers.map((item) => item.id === serverId ? { ...item, status: "connected" as const } : item);
      await saveServers(next);
      for (const listener of mcpListeners) listener({ serverId, accountKey: server.accountKey, status: "connected" });
      return { status: "already-authenticated" as const, serverName: server.name };
    },
    async renameAccount(args: { serverId: string; accountKey: string; newAccountKey: string }) {
      const servers = (await loadServers()).map((server) =>
        server.id === args.serverId ? { ...server, accountKey: args.newAccountKey } : server,
      );
      await saveServers(servers);
      return { servers };
    },
    async removeAccount(args: { serverId: string; accountKey: string }) {
      const servers = (await loadServers()).filter((server) => !(server.id === args.serverId && server.accountKey === args.accountKey));
      await saveServers(servers);
      return { servers };
    },
    async setCustomInstructions(args: { serverId: string; instructions: string }) {
      const servers = (await loadServers()).map((server) =>
        server.id === args.serverId ? { ...server, customInstructions: args.instructions } : server,
      );
      await saveServers(servers);
      return { servers };
    },
    async listServerTools(serverId: string) {
      const tools = await loadTools();
      const server = (await loadServers()).find((item) => item.id === serverId);
      return tools[serverId] ?? defaultTools(server?.pluginId ?? serverId);
    },
    async toggleToolDisabled(args: { serverId: string; toolName: string }) {
      const tools = await loadTools();
      const current = tools[args.serverId] ?? defaultTools((await loadServers()).find((item) => item.id === args.serverId)?.pluginId ?? args.serverId);
      const next = current.map((tool) => tool.name === args.toolName ? { ...tool, isDisabled: !tool.isDisabled } : tool);
      tools[args.serverId] = next;
      await saveTools(tools);
      return next;
    },
    onAuthCompleted(listener: (value: { serverId: string; accountKey?: string; status: string }) => void) {
      mcpListeners.add(listener);
      return () => mcpListeners.delete(listener);
    },
  };
}

function dataUrlAvatar(description: string): string {
  const label = encodeURIComponent((description || "G").slice(0, 1).toUpperCase());
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="16" fill="#1084fe"/><text x="32" y="42" text-anchor="middle" font-size="28" fill="#fff" font-family="sans-serif">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${svg}`;
}

export function installWebRuntime(): void {
  window.desktop = fallbackDesktop(createDesktopBridge());
  window.coordinatorPort = createCoordinatorPort();
}

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const SCHEMA_VERSION = 3;

export function createStore(filePath) {
  mkdirSync(dirname(filePath), { recursive: true });
  const state = migrate(load(filePath));

  const save = () => {
    writeFileSync(filePath, `${JSON.stringify(state, null, 2)}\n`);
  };

  return {
    listAgents() {
      return [...state.agents].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    },
    countAgents() {
      return state.agents.length;
    },
    getAgent(id) {
      return state.agents.find((agent) => agent.id === id) ?? null;
    },
    upsertAgent(agent) {
      const index = state.agents.findIndex((item) => item.id === agent.id);
      if (index >= 0) state.agents[index] = agent;
      else state.agents.unshift(agent);
      save();
      return agent;
    },
    patchAgent(id, patch) {
      const agent = this.getAgent(id);
      if (agent == null) return null;
      return this.upsertAgent({ ...agent, ...patch, updatedAt: Date.now() });
    },
    deleteAgents(ids) {
      const remove = new Set(ids);
      state.agents = state.agents.filter((agent) => !remove.has(agent.id));
      for (const id of ids) {
        delete state.transcripts[id];
        delete state.workflows[id];
        delete state.automations[id];
      }
      save();
    },
    storedEntries(id) {
      return state.transcripts[id] ?? [];
    },
    setStoredEntries(id, entries) {
      state.transcripts[id] = entries.slice(-200);
      save();
    },
    appendStored(id, entries) {
      const next = [...this.storedEntries(id), ...entries].slice(-200);
      this.setStoredEntries(id, next);
      return next;
    },
    replaceStored(id, entryId, nextEntry) {
      const entries = this.storedEntries(id);
      const index = entries.findIndex((entry) => entry.id === entryId);
      if (index < 0) return null;
      const next = [...entries];
      next[index] = nextEntry;
      this.setStoredEntries(id, next);
      return nextEntry;
    },
    workflows(id) {
      return state.workflows[id] ?? [];
    },
    setWorkflows(id, workflows) {
      state.workflows[id] = workflows;
      save();
      return workflows;
    },
    automations(id) {
      return state.automations[id] ?? [];
    },
    setAutomations(id, automations) {
      state.automations[id] = automations;
      save();
      return automations;
    },
    allAutomations() {
      return Object.entries(state.automations).flatMap(([agentId, rows]) =>
        (rows ?? []).map((row) => ({ ...row, agentId })),
      );
    },
    getPersist(key) {
      return Object.hasOwn(state.persist, key) ? state.persist[key] : null;
    },
    setPersist(key, value) {
      state.persist[key] = value;
      save();
    },
    removePersist(key) {
      delete state.persist[key];
      save();
    },
    persistKeys(prefix) {
      return Object.keys(state.persist).filter((key) => key.startsWith(prefix));
    },
  };
}

function migrate(raw) {
  const base = {
    schemaVersion: SCHEMA_VERSION,
    agents: [],
    transcripts: {},
    workflows: {},
    automations: {},
    persist: {},
  };
  if (raw == null || typeof raw !== "object") return base;
  const agents = Array.isArray(raw.agents) ? raw.agents.map(normalizeAgent) : [];
  const transcripts = {};
  for (const [id, entries] of Object.entries(raw.transcripts ?? {})) {
    transcripts[id] = Array.isArray(entries) ? entries.map(normalizeStoredEntry).filter(Boolean) : [];
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    agents,
    transcripts,
    workflows: isRecord(raw.workflows) ? raw.workflows : {},
    automations: isRecord(raw.automations) ? raw.automations : {},
    persist: isRecord(raw.persist) ? raw.persist : {},
  };
}

function isRecord(value) {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function normalizeStoredEntry(entry) {
  if (!isRecord(entry)) return null;
  if (typeof entry.role === "string" && typeof entry.content === "string" && typeof entry.id === "string") {
    return {
      provider: typeof entry.provider === "string" ? entry.provider : "claude-code",
      role: entry.role === "assistant" ? "assistant" : "user",
      content: entry.content,
      ...(typeof entry.richText === "string" ? { richText: entry.richText } : {}),
      id: entry.id,
      ...(typeof entry.clientNonce === "string" ? { clientNonce: entry.clientNonce } : {}),
      ...(Array.isArray(entry.reactions) ? { reactions: entry.reactions } : {}),
      timestampMs: typeof entry.timestampMs === "number" ? entry.timestampMs : Date.now(),
    };
  }
  if (entry.kind === "message" && typeof entry.id === "string") {
    const content = typeof entry.content === "string" ? entry.content : typeof entry.text === "string" ? entry.text : "";
    return {
      provider: "claude-code",
      role: entry.role === "assistant" ? "assistant" : "user",
      content,
      ...(typeof entry.richText === "string" ? { richText: entry.richText } : {}),
      id: entry.id,
      ...(typeof entry.clientNonce === "string" ? { clientNonce: entry.clientNonce } : {}),
      timestampMs: typeof entry.timestampMs === "number" ? entry.timestampMs : Date.now(),
    };
  }
  if (entry.kind === "send-message" && typeof entry.id === "string" && isRecord(entry.message) && typeof entry.message.content === "string") {
    return {
      provider: "claude-code",
      role: "assistant",
      content: entry.message.content,
      id: entry.id,
      timestampMs: typeof entry.timestampMs === "number" ? entry.timestampMs : Date.now(),
    };
  }
  return null;
}

function normalizeAgent(raw) {
  if (!isRecord(raw) || typeof raw.id !== "string") return defaultAgent();
  return {
    ...defaultAgent({ id: raw.id, name: raw.name, description: raw.description }),
    ...raw,
    id: raw.id,
    name: typeof raw.name === "string" && raw.name.length > 0 ? raw.name : "New chat",
    description: typeof raw.description === "string" ? raw.description : "",
    isRunning: false,
    isRunningTurn: false,
    isComposingMessage: false,
    isRetrying: false,
    currentActivity: undefined,
    memberIds: Array.isArray(raw.memberIds) ? raw.memberIds.filter((id) => typeof id === "string") : [],
    conversationPartnerIds: Array.isArray(raw.conversationPartnerIds)
      ? raw.conversationPartnerIds.filter((id) => typeof id === "string")
      : [],
  };
}

export function defaultAgent(input = {}) {
  const now = Date.now();
  const name = typeof input.name === "string" && input.name.trim().length > 0 ? input.name.trim() : "New chat";
  return {
    id: input.id ?? crypto.randomUUID(),
    name,
    description: typeof input.description === "string" ? input.description : "",
    title: typeof input.title === "string" ? input.title : "",
    avatarDataUrl: input.avatarDataUrl ?? null,
    avatarVersion: input.avatarVersion ?? null,
    avatarShape: input.avatarShape ?? null,
    avatarColor: input.avatarColor ?? "#1084fe",
    createdAt: input.createdAt ?? now,
    updatedAt: now,
    path: input.path ?? `web://${input.id ?? "new"}`,
    isActive: false,
    isRunning: false,
    isRunningTurn: false,
    isComposingMessage: false,
    isRetrying: false,
    currentActivity: undefined,
    lastEntry: null,
    lastMessageId: null,
    lastMessagePreview: null,
    newestEntryId: null,
    hasUnread: false,
    unreadCount: 0,
    lastViewedAt: now,
    lastActivityAt: now,
    awaitingUserResponse: null,
    notificationsEnabled: false,
    notifyOnUpdatesEnabled: true,
    isHiddenFromSidebar: false,
    origin: typeof input.origin === "string" ? input.origin : "user",
    isGroup: false,
    isPinned: false,
    memberIds: [],
    conversationPartnerIds: [],
  };
}

export const DATA_FILE = join(process.cwd(), "data", "store.json");

function load(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

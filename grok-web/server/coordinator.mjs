import { mapRouterProvider } from "./config.mjs";
import {
  readProvider,
  recordUsage,
  runtimeConfig,
} from "./router.mjs";
import { defaultAgent } from "./store.mjs";
import { streamProvider } from "./providers.mjs";
import {
  lastEntryFromStored,
  nextTurnIndex,
  outlineFromStored,
  projectAssistantEntry,
  projectStoredEntry,
  triggerDescription,
} from "./transcript.mjs";

export function createCoordinatorSession({ store, config, broadcast }) {
  const queues = new Map();
  const emit = (family, payload) => broadcast({ kind: "event", family, payload });
  const emitAgents = (activeAgentId) => emit("agents", store.listAgents().map((agent) =>
    activeAgentId != null && agent.id === activeAgentId ? agent : agent,
  ));

  const handle = async (method, args = {}) => {
    switch (method) {
      case "listAgents":
        return store.listAgents();
      case "countAgents":
        return store.countAgents();
      case "searchAgents":
        return filterAgents(store.listAgents(), args?.query);
      case "createAgent":
        return createAgent(store, args, emit);
      case "createGroup":
        return createAgent(store, { ...args, isGroup: true, name: args?.name ?? "New group" }, emit);
      case "setGroupMembers":
        return setGroupMembers(store, args, emit);
      case "createRoomFromAgent":
      case "createSharedRoom":
        return createAgent(store, { ...args, isGroup: true, name: args?.name ?? "Shared room" }, emit);
      case "duplicateAgent": {
        const source = store.getAgent(args?.id);
        if (source == null) return null;
        const copy = defaultAgent({ name: `${source.name} copy`, description: source.description });
        store.upsertAgent(copy);
        store.setStoredEntries(copy.id, structuredClone(store.storedEntries(source.id)));
        store.setWorkflows(copy.id, structuredClone(store.workflows(source.id)));
        store.setAutomations(copy.id, structuredClone(store.automations(source.id)));
        emit("agent-upserted", copy);
        emit("agents", store.listAgents());
        return copy;
      }
      case "updateAgent":
        return updateAgent(store, args, emit);
      case "deleteAgents":
        store.deleteAgents(Array.isArray(args?.ids) ? args.ids : []);
        emit("agents", store.listAgents());
        return { ok: true };
      case "openAgentTail":
      case "getAgentTranscriptTail":
        return transcriptPage(store, args);
      case "getAgentTranscriptWindow":
        return { ...transcriptPage(store, args), threadCounts: {} };
      case "getAgentThread":
        return { entries: transcriptPage(store, args).entries };
      case "sendPrompt":
        return queueSend(store, config, args, emit, queues);
      case "promptAcceptanceStatus":
        return promptAcceptance(store, args);
      case "reactToMessage":
        return reactToMessage(store, args, emit);
      case "setAgentUnread":
        return patchFlag(store, args?.id, { hasUnread: args?.isUnread === true, unreadCount: args?.isUnread === true ? 1 : 0 }, emit);
      case "setAgentHiddenFromSidebar":
        return patchFlag(store, args?.id, { isHiddenFromSidebar: args?.isHidden === true }, emit);
      case "setAgentNotificationsEnabled":
        return patchFlag(store, args?.id, { notificationsEnabled: args?.isEnabled === true }, emit);
      case "setAgentNotifyOnUpdates":
        return patchFlag(store, args?.id, { notifyOnUpdatesEnabled: args?.isEnabled === true }, emit);
      case "setAgentAvatarBytes":
        return setAvatar(store, args, emit);
      case "getAgentAvatar": {
        const agent = store.getAgent(args?.id);
        return { dataUrl: agent?.avatarDataUrl ?? null, version: agent?.avatarVersion ?? null };
      }
      case "getAgentWorkflows":
      case "createAgentWorkflow":
      case "updateAgentWorkflow":
      case "setAgentWorkflowEnabled":
      case "deleteAgentWorkflow":
        return mutateWorkflows(store, method, args, emit);
      case "importAgentWorkflowText":
      case "importAgentWorkflowUrl":
      case "portAgentLocalSkills":
        return { workflows: mutateWorkflows(store, method, args, emit) };
      case "getAgentAutomations":
      case "createAgentAutomation":
      case "updateAgentAutomation":
      case "setAgentAutomationEnabled":
      case "deleteAgentAutomation":
        return mutateAutomations(store, method, args, emit);
      case "listAllAutomations":
        return store.allAutomations();
      case "runAgentWorkflowNow":
      case "runAgentAutomationNow":
        return runNow(store, config, method, args, emit, queues);
      case "getConversationOutline":
        return outlineFromStored(store.storedEntries(args?.id));
      case "skillsCatalog":
      case "syncPluginSkills":
        return store.listAgents().flatMap((agent) => store.workflows(agent.id));
      case "listRoutedMcpTools":
        return [];
      case "executeRoutedMcpTool":
        return { ok: false, error: "MCP tools are not executed on this web host." };
      case "getPluginSyncStatus":
        return { status: "idle" };
      case "getListenerIntegrations":
        return { integrations: [] };
      case "getListenerConnectUrl":
        return { url: "" };
      case "getAgentChannels":
      case "connectChannel":
      case "disconnectChannel":
      case "refreshChannel":
        return channelsView();
      case "getBoxSecretsStatus":
        return boxSecretsStatus(store);
      case "getSharingState":
        return { enabled: false, rooms: [] };
      case "getSkillPublishTargets":
        return { teams: [], unavailableReason: "This web host does not publish skills to a Cursor team." };
      case "publishSkill":
      case "resyncPublishedSkill":
      case "unpublishSkill":
        return { ok: false };
      case "isAgentNetworkEnabled":
      case "isGlobalSearchEnabled":
        return true;
      case "isEgressTunnelAvailable":
        return false;
      case "getForeverBoxStatus":
      case "ensureForeverBox":
        return null;
      case "getTeachRecordingStatus":
        return { state: "idle" };
      case "startTeachRecording":
      case "stopTeachRecording":
        return { state: "idle" };
      case "getTrays":
      case "getSubagents":
      case "getAsyncTasks":
      case "searchMedia":
        return [];
      case "dismissWidget":
        return args ?? {};
      case "respondToWidget":
      case "resolveAutoReviewApproval":
      case "resolveLocalToolPermission":
      case "submitSecret":
      case "dismissTray":
      case "clearTrays":
      case "handBackForeverBox":
      case "setSharedRoomTyping":
        return null;
      case "getCloudAgentInfo":
      case "kickstartAgent":
      case "requestDiskSaverAudit":
        return null;
      case "createRoomInvite":
      case "joinSharedRoom":
      case "respondToRoomJoinRequest":
      case "addOwnAgentToSharedRoom":
      case "removeOwnAgentFromSharedRoom":
      case "leaveSharedRoom":
      case "broadcastToAgents":
        return { ok: false, reason: "Shared rooms are not hosted on this web build." };
      default:
        if (method.startsWith("list") || method.startsWith("get") && method.endsWith("s")) return [];
        return null;
    }
  };

  return { handle, emit, emitAgents };
}

function filterAgents(agents, query) {
  const needle = typeof query === "string" ? query.trim().toLowerCase() : "";
  if (!needle) return agents;
  return agents.filter((agent) => `${agent.name} ${agent.description} ${agent.title ?? ""}`.toLowerCase().includes(needle));
}

function createAgent(store, args, emit) {
  const agent = defaultAgent({
    name: typeof args?.name === "string" ? args.name : args?.isGroup ? "New group" : "New chat",
    description: typeof args?.description === "string" ? args.description : "",
    origin: typeof args?.origin === "string" ? args.origin : "user",
  });
  agent.isGroup = args?.isGroup === true;
  agent.memberIds = Array.isArray(args?.memberIds) ? args.memberIds.filter((id) => typeof id === "string") : [];
  agent.conversationPartnerIds = agent.memberIds;
  store.upsertAgent(agent);
  store.setStoredEntries(agent.id, []);
  emit("agent-upserted", agent);
  emit("agents", store.listAgents());
  return agent;
}

function setGroupMembers(store, args, emit) {
  const agent = store.getAgent(args?.id);
  if (agent == null) return null;
  const memberIds = Array.isArray(args?.memberIds) ? args.memberIds.filter((id) => typeof id === "string") : [];
  const next = { ...agent, isGroup: true, memberIds, conversationPartnerIds: memberIds, updatedAt: Date.now() };
  store.upsertAgent(next);
  emit("agent-upserted", next);
  emit("agents", store.listAgents());
  return next;
}

function promptAcceptance(store, args) {
  const clientNonce = typeof args?.clientNonce === "string" ? args.clientNonce : "";
  if (!clientNonce) return { outcome: "not-found" };
  for (const agent of store.listAgents()) {
    const found = store.storedEntries(agent.id).find((entry) => entry.clientNonce === clientNonce);
    if (found != null) {
      return {
        outcome: "found",
        record: {
          clientNonce,
          status: "accepted",
          agentId: agent.id,
          entryId: found.id,
        },
      };
    }
  }
  return { outcome: "not-found" };
}

const CONNECTOR_MANIFESTS = [
  {
    platform: "discord",
    displayName: "Discord",
    blurb: "Message in Discord servers and DMs.",
    credentialLabel: "bot token",
    availability: "coming-soon",
    connectGuide: "",
  },
  {
    platform: "slack",
    displayName: "Slack",
    blurb: "Message in Slack channels and DMs.",
    credentialLabel: "app token",
    availability: "coming-soon",
    connectGuide: "",
  },
];

function channelsView() {
  return { manifests: CONNECTOR_MANIFESTS, connections: [] };
}

function boxSecretsStatus(store) {
  const raw = store.getPersist("desktop.secrets.v1");
  let keys = [];
  try {
    const parsed = raw == null ? {} : JSON.parse(raw);
    keys = parsed && typeof parsed === "object" ? Object.keys(parsed) : [];
  } catch {
    keys = [];
  }
  return { keys, isApplied: keys.length > 0, lastAppliedAtMs: keys.length > 0 ? Date.now() : null };
}

function updateAgent(store, args, emit) {
  const agent = store.getAgent(args?.id);
  if (agent == null) return null;
  const profile = args?.profile ?? {};
  const name = typeof profile.name === "string" ? profile.name : agent.name;
  const next = {
    ...agent,
    name,
    title: typeof profile.title === "string" ? profile.title : name,
    description: typeof profile.description === "string" ? profile.description : agent.description,
    updatedAt: Date.now(),
  };
  store.upsertAgent(next);
  emit("agent-upserted", next);
  emit("agents", store.listAgents());
  return next;
}

function patchFlag(store, id, patch, emit) {
  const next = store.patchAgent(id, patch);
  if (next) {
    emit("agent-upserted", next);
    emit("agents", store.listAgents());
  }
  return null;
}

function setAvatar(store, args, emit) {
  const bytes = args?.bytes;
  let dataUrl = null;
  if (bytes instanceof Uint8Array || Array.isArray(bytes)) {
    dataUrl = `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;
  } else if (typeof args?.dataUrl === "string") {
    dataUrl = args.dataUrl;
  }
  const next = store.patchAgent(args?.id, { avatarDataUrl: dataUrl, avatarVersion: String(Date.now()) });
  if (next) {
    emit("agent-upserted", next);
    emit("agents", store.listAgents());
  }
  return next;
}

function transcriptPage(store, args) {
  const agentId = typeof args?.id === "string" ? args.id : "";
  const entries = store.storedEntries(agentId).map(projectStoredEntry);
  const limit = typeof args?.limit === "number" && Number.isInteger(args.limit) && args.limit > 0 ? args.limit : 500;
  return { entries: entries.slice(-limit) };
}

function queueSend(store, config, args, emit, queues) {
  const agentId = typeof args?.agentId === "string" ? args.agentId : "";
  const clientNonce = typeof args?.clientNonce === "string" ? args.clientNonce : crypto.randomUUID();
  const provider = readProvider(store);
  const previous = queues.get(agentId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(() => sendPrompt(store, config, args, emit));
  const queued = next.finally(() => { if (queues.get(agentId) === queued) queues.delete(agentId); });
  queues.set(agentId, queued);
  void queued;
  return { accepted: true, clientNonce, provider };
}

async function sendPrompt(store, config, args, emit) {
  const agentId = args?.agentId;
  const prompt = typeof args?.prompt === "string" ? args.prompt : "";
  const richText = typeof args?.richText === "string" ? args.richText : undefined;
  const clientNonce = typeof args?.clientNonce === "string" ? args.clientNonce : crypto.randomUUID();
  const agent = store.getAgent(agentId);
  if (agent == null || prompt.trim().length === 0) {
    throw Object.assign(new Error("Local inference routing requires an agentId and prompt"), { code: "not-found" });
  }

  const turn = nextTurnIndex(store.storedEntries(agentId));
  const timestampMs = Date.now();
  const router = readProvider(store);
  const userStored = {
    provider: router,
    role: "user",
    content: prompt,
    ...(richText === undefined ? {} : { richText }),
    id: `t${turn}u`,
    clientNonce,
    timestampMs,
  };
  store.appendStored(agentId, [userStored]);
  emit("transcript", { type: "appended", agentId, entry: projectStoredEntry(userStored) });
  previewAgent(store, agentId, prompt, userStored.id, emit, true);

  const delayMs = Number.isFinite(config.composeDelayMs) ? config.composeDelayMs : 350;
  if (delayMs > 0) await sleep(delayMs);

  const assistantId = `t${turn}s0`;
  const assistantTimestampMs = Date.now();
  let started = false;
  const emitAssistant = (content, streaming) => {
    const entry = projectAssistantEntry(assistantId, content, assistantTimestampMs, streaming);
    emit("transcript", { type: started ? "updated" : "appended", agentId, entry });
    started = true;
  };

  const history = store.storedEntries(agentId)
    .filter((entry) => entry.id !== assistantId)
    .map((entry) => ({ role: entry.role, content: entry.content }));
  const runtime = runtimeConfig(store, config);
  const mapped = mapRouterProvider(router, runtime);
  let text = "";
  let usage = { inputTokens: 0, outputTokens: 0 };
  try {
    for await (const event of streamProvider({
      config: mapped === "openrouter" ? openRouterAsCodex(runtime) : runtime,
      provider: mapped === "openrouter" ? "codex" : mapped,
      messages: history,
    })) {
      if (event.type === "done" && event.usage) usage = event.usage;
      if (event.type !== "delta" || typeof event.text !== "string") continue;
      text += event.text;
      emitAssistant(text, true);
    }
  } catch (error) {
    text = `Router error: ${error instanceof Error ? error.message : String(error)}`;
    emitAssistant(text, false);
    store.appendStored(agentId, [{
      provider: router,
      role: "assistant",
      content: text,
      id: assistantId,
      timestampMs: assistantTimestampMs,
    }]);
    previewAgent(store, agentId, text, assistantId, emit, false);
    return { accepted: true, clientNonce, provider: router };
  }

  recordUsage(store, router, usage);
  store.appendStored(agentId, [{
    provider: router,
    role: "assistant",
    content: text,
    id: assistantId,
    timestampMs: assistantTimestampMs,
  }]);
  emitAssistant(text, false);
  previewAgent(store, agentId, text, assistantId, emit, false);
  emit("outline", {
    type: "snapshot",
    agentId,
    items: outlineFromStored(store.storedEntries(agentId)),
  });
  return { accepted: true, clientNonce, provider: router };
}

function previewAgent(store, agentId, text, messageId, emit, running) {
  const current = store.getAgent(agentId);
  if (current == null) return;
  const preview = lastEntryFromStored(store.storedEntries(agentId));
  const next = {
    ...current,
    ...preview,
    lastEntry: { kind: "text", text },
    lastMessageId: messageId,
    lastMessagePreview: text.slice(0, 140),
    isRunning: running,
    isRunningTurn: running,
    isComposingMessage: running,
    isRetrying: false,
    currentActivity: running ? { kind: "thinking" } : undefined,
    updatedAt: Date.now(),
    lastActivityAt: Date.now(),
  };
  store.upsertAgent(next);
  emit("agent-upserted", next);
  emit("agents", store.listAgents());
}

function reactToMessage(store, args, emit) {
  const agentId = typeof args?.agentId === "string" ? args.agentId : "";
  const entryId = typeof args?.entryId === "string" ? args.entryId : "";
  const emoji = typeof args?.emoji === "string" ? args.emoji.trim() : "";
  if (!agentId || !entryId || !emoji) return null;
  const entries = store.storedEntries(agentId);
  const current = entries.find((entry) => entry.id === entryId);
  if (current == null) return null;
  const reactions = current.reactions ?? [];
  const exists = reactions.some((reaction) => reaction.emoji === emoji && reaction.by === "me");
  const nextReactions = exists
    ? reactions.filter((reaction) => !(reaction.emoji === emoji && reaction.by === "me"))
    : [...reactions, { emoji, by: "me" }];
  const { reactions: _old, ...rest } = current;
  const updated = nextReactions.length === 0 ? rest : { ...rest, reactions: nextReactions };
  store.replaceStored(agentId, entryId, updated);
  emit("transcript", { type: "updated", agentId, entry: projectStoredEntry(updated) });
  return undefined;
}

function mutateWorkflows(store, method, args, emit) {
  const agentId = typeof args?.id === "string" ? args.id : "";
  let rows = [...store.workflows(agentId)];
  if (method === "createAgentWorkflow") {
    const spec = args?.spec ?? {};
    rows.push(workflowFromSpec(spec));
  } else if (method === "updateAgentWorkflow") {
    rows = rows.map((row) => row.id === args?.workflowId ? { ...row, ...workflowFields(args?.spec ?? {}), id: row.id } : row);
  } else if (method === "setAgentWorkflowEnabled") {
    rows = rows.map((row) => row.id === args?.workflowId ? { ...row, isEnabledForAgent: args?.isEnabled === true, trigger: row.trigger ? { ...row.trigger, isEnabled: args?.isEnabled === true } : row.trigger } : row);
  } else if (method === "deleteAgentWorkflow") {
    rows = rows.filter((row) => row.id !== args?.workflowId);
  } else if (method === "importAgentWorkflowText" || method === "importAgentWorkflowUrl" || method === "portAgentLocalSkills") {
    const name = typeof args?.name === "string" ? args.name : "Imported skill";
    const body = typeof args?.text === "string" ? args.text : typeof args?.url === "string" ? args.url : "";
    rows.push(workflowFromSpec({ name, description: name, body }));
  }
  store.setWorkflows(agentId, rows);
  emit("workflows", { agentId, workflows: rows });
  return rows;
}

function workflowFromSpec(spec) {
  const name = typeof spec.name === "string" && spec.name.trim().length > 0 ? spec.name.trim() : "Untitled skill";
  return {
    id: crypto.randomUUID(),
    name,
    description: typeof spec.description === "string" ? spec.description : "",
    body: typeof spec.body === "string" ? spec.body : typeof spec.prompt === "string" ? spec.prompt : "",
    sourceRef: typeof spec.sourceRef === "string" ? spec.sourceRef : null,
    trigger: spec.trigger && typeof spec.trigger === "object" ? spec.trigger : null,
    source: "workflow",
    isEnabledForAgent: spec.isEnabled !== false,
    createdAt: Date.now(),
  };
}

function workflowFields(spec) {
  return {
    name: typeof spec.name === "string" ? spec.name : undefined,
    description: typeof spec.description === "string" ? spec.description : undefined,
    body: typeof spec.body === "string" ? spec.body : typeof spec.prompt === "string" ? spec.prompt : undefined,
    trigger: spec.trigger,
    sourceRef: spec.sourceRef,
  };
}

function mutateAutomations(store, method, args, emit) {
  const agentId = typeof args?.id === "string" ? args.id : "";
  let rows = [...store.automations(agentId)];
  if (method === "createAgentAutomation") {
    rows.push(automationFromSpec(args?.spec ?? {}));
  } else if (method === "updateAgentAutomation") {
    rows = rows.map((row) => row.id === args?.automationId ? { ...row, ...automationFields(args?.spec ?? {}), id: row.id } : row);
  } else if (method === "setAgentAutomationEnabled") {
    rows = rows.map((row) => row.id === args?.automationId ? { ...row, isEnabled: args?.isEnabled === true } : row);
  } else if (method === "deleteAgentAutomation") {
    rows = rows.filter((row) => row.id !== args?.automationId);
  }
  store.setAutomations(agentId, rows);
  emit("automations", { agentId, automations: rows });
  return rows;
}

function automationFromSpec(spec) {
  const name = typeof spec.name === "string" && spec.name.trim().length > 0 ? spec.name.trim() : "Untitled routine";
  const trigger = spec.trigger && typeof spec.trigger === "object" ? spec.trigger : { type: "manual" };
  return {
    id: crypto.randomUUID(),
    name,
    prompt: typeof spec.prompt === "string" ? spec.prompt : "",
    trigger,
    triggerDescription: triggerDescription(trigger),
    isEnabled: spec.isEnabled !== false,
    runs: [],
    createdAt: Date.now(),
  };
}

function automationFields(spec) {
  const trigger = spec.trigger && typeof spec.trigger === "object" ? spec.trigger : undefined;
  return {
    name: typeof spec.name === "string" ? spec.name : undefined,
    prompt: typeof spec.prompt === "string" ? spec.prompt : undefined,
    trigger,
    triggerDescription: trigger === undefined ? undefined : triggerDescription(trigger),
    isEnabled: typeof spec.isEnabled === "boolean" ? spec.isEnabled : undefined,
  };
}

async function runNow(store, config, method, args, emit, queues) {
  const agentId = typeof args?.id === "string" ? args.id : "";
  const isWorkflow = method === "runAgentWorkflowNow";
  const id = isWorkflow ? args?.workflowId : args?.automationId;
  const prompt = isWorkflow
    ? store.workflows(agentId).find((row) => row.id === id)?.body
    : store.automations(agentId).find((row) => row.id === id)?.prompt;
  if (typeof prompt === "string" && prompt.trim().length > 0) {
    queueSend(store, config, { agentId, prompt, clientNonce: crypto.randomUUID() }, emit, queues);
  }
  if (!isWorkflow) {
    const rows = store.automations(agentId).map((row) => row.id === id
      ? { ...row, runs: [...row.runs, { id: crypto.randomUUID(), status: "ok", startedAt: Date.now(), detail: "Queued on this web host." }] }
      : row);
    store.setAutomations(agentId, rows);
    emit("automations", { agentId, automations: rows });
    return undefined;
  }
  return undefined;
}

function openRouterAsCodex(config) {
  return {
    ...config,
    demoMode: false,
    codex: {
      apiKey: config.openrouter.apiKey,
      baseUrl: config.openrouter.baseUrl,
      model: config.openrouter.model,
      maxTokens: config.openrouter.maxTokens,
    },
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

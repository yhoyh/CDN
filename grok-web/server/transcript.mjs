/** Project stored router turns into the reconstructed coordinator transcript shape. */

export function projectStoredEntry(entry) {
  if (entry.role === "user") {
    return {
      kind: "message",
      id: entry.id,
      role: "user",
      content: entry.content,
      ...(entry.richText === undefined ? {} : { richText: entry.richText }),
      isStreaming: false,
      timestampMs: entry.timestampMs,
      ...(entry.clientNonce === undefined ? {} : { clientNonce: entry.clientNonce }),
      ...(entry.reactions === undefined ? {} : { reactions: entry.reactions }),
    };
  }
  return {
    kind: "send-message",
    id: entry.id,
    message: { type: "text", content: entry.content },
    timestampMs: entry.timestampMs,
    ...(entry.reactions === undefined ? {} : { reactions: entry.reactions }),
  };
}

export function projectAssistantEntry(id, content, timestampMs, streaming) {
  return {
    kind: "send-message",
    id,
    message: { type: "text", content },
    streaming,
    timestampMs,
  };
}

export function nextTurnIndex(entries) {
  return entries.reduce((highest, entry) => {
    const match = /^t(\d+)(?:u|s\d+)$/.exec(entry.id);
    return match == null ? highest : Math.max(highest, Number(match[1]));
  }, -1) + 1;
}

export function outlineFromStored(entries) {
  return entries.flatMap((entry) => {
    if (entry.role === "user") return [{ kind: "user", id: entry.id, text: entry.content }];
    return [{ kind: "send-message", id: entry.id, message: { type: "text", content: entry.content } }];
  });
}

export function lastEntryFromStored(entries) {
  const last = entries.at(-1);
  if (last == null) return { lastEntry: null, lastMessageId: null, lastMessagePreview: null, newestEntryId: null };
  return {
    lastEntry: { kind: "text", text: last.content },
    lastMessageId: last.id,
    lastMessagePreview: last.content.slice(0, 140),
    newestEntryId: last.id,
  };
}

export function triggerDescription(trigger) {
  if (trigger == null || typeof trigger !== "object") return "Manual";
  if (typeof trigger.schedule === "string" && trigger.schedule.length > 0) return `Cron ${trigger.schedule}`;
  if (trigger.type === "cron" && typeof trigger.schedule === "string") return `Cron ${trigger.schedule}`;
  if (trigger.type === "slack") return "When Slack matches";
  if (trigger.type === "github") return "When GitHub fires";
  return "Manual";
}

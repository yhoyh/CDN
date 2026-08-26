import type { McpCatalogEntry, McpServerSummary, McpToolSummary } from "../recovered/contracts/desktop-bridge";

export const PLUGIN_CATALOG: readonly McpCatalogEntry[] = [
  plugin("gmail", "Gmail", "Read and send Gmail from this bot.", "Google"),
  plugin("google-calendar", "Google Calendar", "Create and list calendar events.", "Google"),
  plugin("google-drive", "Google Drive", "Search and read Drive files.", "Google"),
  plugin("slack", "Slack", "Read channels and post messages.", "Slack"),
  plugin("github", "GitHub", "Issues, pull requests, and repository search.", "GitHub"),
  plugin("linear", "Linear", "Track issues and project status.", "Linear"),
  plugin("notion", "Notion", "Search and update Notion pages.", "Notion"),
  plugin("jira", "Jira", "Jira issues and project boards.", "Atlassian"),
  plugin("confluence", "Confluence", "Search and read Confluence pages.", "Atlassian"),
  plugin("figma", "Figma", "Inspect Figma files and comments.", "Figma"),
  plugin("stripe", "Stripe", "Look up customers, invoices, and payments.", "Stripe"),
  plugin("hubspot", "HubSpot", "CRM contacts and deals.", "HubSpot"),
  plugin("salesforce", "Salesforce", "Accounts, leads, and opportunities.", "Salesforce"),
  plugin("zoom", "Zoom", "Meetings and recordings.", "Zoom"),
  plugin("dropbox", "Dropbox", "Files in Dropbox.", "Dropbox"),
  plugin("microsoft-365", "Microsoft 365", "Outlook, Teams, and OneDrive.", "Microsoft"),
  plugin("notion-mail", "Notion Mail", "Draft and search Notion Mail.", "Notion"),
  plugin("intercom", "Intercom", "Customer conversations and tickets.", "Intercom"),
  plugin("asana", "Asana", "Tasks and projects.", "Asana"),
  plugin("gitlab", "GitLab", "Merge requests and issues.", "GitLab"),
];

function plugin(id: string, displayName: string, description: string, publisher: string): McpCatalogEntry {
  return {
    id,
    name: id,
    displayName,
    description,
    category: "connectors",
    homepage: `https://cursor.com/marketplace/${id}`,
    connectors: [{ name: displayName, description }],
    skills: [{ name: `${displayName} skill`, description: `Use ${displayName} from Grok Bot.` }],
    publisher: { name: publisher, displayName: publisher, isUserOwned: false },
    marketplace: { name: "cursor", displayName: "Cursor Marketplace", ownership: "user" },
  };
}

export function catalogEntry(id: string): McpCatalogEntry | undefined {
  return PLUGIN_CATALOG.find((entry) => entry.id === id);
}

export function serverFromInstall(entry: McpCatalogEntry, values: Record<string, string> = {}): McpServerSummary {
  const accountKey = values.account?.trim() || "default";
  return {
    id: `${entry.id}:${accountKey}`,
    name: entry.displayName,
    serverIdentifier: entry.id,
    accountKey,
    rowServerIdentifier: entry.id,
    transport: "http",
    url: values.url || `mcp://${entry.id}`,
    toolCount: defaultTools(entry.id).length,
    disabledToolCount: 0,
    customInstructions: values.instructions ?? "",
    isTeamServer: false,
    pluginId: entry.id,
    status: "connected",
  };
}

export function defaultTools(pluginId: string): McpToolSummary[] {
  const label = catalogEntry(pluginId)?.displayName ?? pluginId;
  return [
    { name: "search", title: `Search ${label}`, description: `Search ${label} records.`, isDisabled: false },
    { name: "get", title: `Get ${label} item`, description: `Fetch one ${label} record.`, isDisabled: false },
    { name: "create", title: `Create ${label} item`, description: `Create a ${label} record.`, isDisabled: false },
  ];
}

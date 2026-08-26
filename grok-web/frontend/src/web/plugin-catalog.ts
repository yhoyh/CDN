import type { McpCatalogEntry, McpServerSummary, McpToolSummary, PluginVariableField } from "../recovered/contracts/desktop-bridge";

type PluginSpec = {
  id: string;
  displayName: string;
  description: string;
  category: string;
  publisher: string;
  color: string;
  skills?: Array<{ name: string; description: string }>;
  fields?: PluginVariableField[];
  iconUrl?: string;
};

const SPECS: readonly PluginSpec[] = [
  spec("gmail", "Gmail", "Read, search, draft, and send Gmail from this bot.", "Google", "Google", "#ea4335", [
    { name: "Search mail", description: "Find threads and messages." },
    { name: "Send mail", description: "Draft or send an email." },
  ]),
  spec("google-calendar", "Google Calendar", "Create, list, and update calendar events.", "Google", "Google", "#4285f4", [
    { name: "List events", description: "Show upcoming events." },
    { name: "Create event", description: "Add a calendar event." },
  ]),
  spec("google-drive", "Google Drive", "Search and read Drive files.", "Google", "Google", "#34a853", [
    { name: "Search Drive", description: "Find files by name or content." },
  ]),
  spec("slack", "Slack", "Read channels and post messages in Slack.", "Communication", "Slack", "#4a154b", [
    { name: "Read channel", description: "Fetch recent Slack messages." },
    { name: "Post message", description: "Send a Slack message." },
  ], [field("token", "Bot token", "xoxb-...", true, true)]),
  spec("github", "GitHub", "Issues, pull requests, and repository search.", "Developer", "GitHub", "#24292f", [
    { name: "Search issues", description: "Find issues and pull requests." },
    { name: "Create issue", description: "Open a GitHub issue." },
  ], [field("token", "Personal access token", "ghp_...", true, true)]),
  spec("linear", "Linear", "Track issues and project status.", "Developer", "Linear", "#5e6ad2", [
    { name: "List issues", description: "Show Linear issues." },
  ]),
  spec("notion", "Notion", "Search and update Notion pages.", "Productivity", "Notion", "#111111", [
    { name: "Search pages", description: "Find Notion pages." },
  ]),
  spec("jira", "Jira", "Jira issues and project boards.", "Atlassian", "Atlassian", "#2684ff", [
    { name: "Search issues", description: "Find Jira issues." },
  ]),
  spec("confluence", "Confluence", "Search and read Confluence pages.", "Atlassian", "Atlassian", "#1868db"),
  spec("figma", "Figma", "Inspect Figma files and comments.", "Design", "Figma", "#a259ff"),
  spec("stripe", "Stripe", "Look up customers, invoices, and payments.", "Finance", "Stripe", "#635bff"),
  spec("hubspot", "HubSpot", "CRM contacts and deals.", "CRM", "HubSpot", "#ff7a59"),
  spec("salesforce", "Salesforce", "Accounts, leads, and opportunities.", "CRM", "Salesforce", "#00a1e0", undefined, undefined, "/assets/salesforce-BEE7f2QY.svg"),
  spec("zoom", "Zoom", "Meetings and recordings.", "Communication", "Zoom", "#2d8cff"),
  spec("dropbox", "Dropbox", "Files in Dropbox.", "Storage", "Dropbox", "#0061ff"),
  spec("microsoft-365", "Microsoft 365", "Outlook, Teams, and OneDrive.", "Microsoft", "Microsoft", "#5059c9"),
  spec("notion-mail", "Notion Mail", "Draft and search Notion Mail.", "Productivity", "Notion", "#111111"),
  spec("intercom", "Intercom", "Customer conversations and tickets.", "Support", "Intercom", "#1f8ded"),
  spec("asana", "Asana", "Tasks and projects.", "Productivity", "Asana", "#f06a6a"),
  spec("gitlab", "GitLab", "Merge requests and issues.", "Developer", "GitLab", "#fc6d26"),
  spec("canva", "Canva", "Designs and brand kits.", "Design", "Canva", "#00c4cc", undefined, undefined, "/assets/canva-94e3J4cN.svg"),
  spec("calendly", "Calendly", "Scheduling links and booked events.", "Productivity", "Calendly", "#006bff", undefined, undefined, "/assets/calendly-D2epP-qs.svg"),
  spec("mailchimp", "Mailchimp", "Audiences and campaigns.", "Marketing", "Mailchimp", "#ffe01b", undefined, undefined, "/assets/mailchimp-C1_zfH2S.svg"),
  spec("apollo", "Apollo", "People and company search.", "CRM", "Apollo", "#7b61ff", undefined, undefined, "/assets/apollo-B0sEgAUH.png"),
  spec("ashby", "Ashby", "Recruiting pipeline and candidates.", "HR", "Ashby", "#1f1f1f", undefined, undefined, "/assets/ashby-BidvOSTU.png"),
  spec("box", "Box", "Files and folders in Box.", "Storage", "Box", "#0061d5", undefined, undefined, "/assets/box-DrJB_xON.png"),
  spec("clay", "Clay", "Enrichment tables and people data.", "CRM", "Clay", "#111111", undefined, undefined, "/assets/clay-CXmF7QZG.png"),
  spec("databricks", "Databricks", "Lakehouse tables and SQL.", "Data", "Databricks", "#ff3621", undefined, undefined, "/assets/databricks-NEF0SRYx.png"),
  spec("nooks", "Nooks", "Sales rooms and call workflows.", "Sales", "Nooks", "#5b4bff", undefined, undefined, "/assets/nooks-Da6AC940.png"),
  spec("quickbooks", "QuickBooks", "Invoices and bookkeeping.", "Finance", "Intuit", "#2ca01c", undefined, undefined, "/assets/quickbooks-N88wePET.png"),
  spec("rippling", "Rippling", "HR, IT, and finance records.", "HR", "Rippling", "#ff5a1f", undefined, undefined, "/assets/rippling-cz7o1jpc.png"),
  spec("snowflake", "Snowflake", "Warehouse queries and objects.", "Data", "Snowflake", "#29b5e8", undefined, undefined, "/assets/snowflake-B53K53W6.png"),
  spec("tableau", "Tableau", "Dashboards and workbooks.", "Data", "Tableau", "#e97627", undefined, undefined, "/assets/tableau-DMgl1MR0.png"),
  spec("workday", "Workday", "Workers, time, and finance.", "HR", "Workday", "#0875e1", undefined, undefined, "/assets/workday-D_SBn0hW.svg"),
  spec("zoominfo", "ZoomInfo", "Company and contact intelligence.", "CRM", "ZoomInfo", "#f6323e", undefined, undefined, "/assets/zoominfo-kXQt8h27.png"),
];

export const PLUGIN_CATALOG: readonly McpCatalogEntry[] = SPECS.map(toEntry);

function spec(
  id: string,
  displayName: string,
  description: string,
  category: string,
  publisher: string,
  color: string,
  skills?: Array<{ name: string; description: string }>,
  fields?: PluginVariableField[],
  iconUrl?: string,
): PluginSpec {
  return { id, displayName, description, category, publisher, color, skills, fields, iconUrl };
}

function field(key: string, label: string, placeholder: string, isRequired: boolean, isSecret: boolean): PluginVariableField {
  return { key, label, placeholder, isRequired, isSecret };
}

function toEntry(item: PluginSpec): McpCatalogEntry {
  return {
    id: item.id,
    name: item.id,
    displayName: item.displayName,
    description: item.description,
    category: item.category,
    homepage: `https://cursor.com/marketplace/${item.id}`,
    iconUrl: item.iconUrl ?? glyph(item.displayName, item.color),
    connectors: [{ name: item.displayName, description: item.description }],
    skills: item.skills ?? [{ name: `${item.displayName} skill`, description: `Use ${item.displayName} from Grok Bot.` }],
    ...(item.fields ? { fields: item.fields } : {}),
    publisher: { name: item.publisher, displayName: item.publisher, isUserOwned: false },
    marketplace: { name: "cursor", displayName: "Cursor Marketplace", ownership: "user" },
  };
}

export function glyph(label: string, color: string): string {
  const letter = encodeURIComponent((label.trim()[0] || "P").toUpperCase());
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="16" fill="${color}"/><text x="32" y="42" text-anchor="middle" font-size="28" fill="#fff" font-family="ui-sans-serif,system-ui,sans-serif">${letter}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function catalogEntry(id: string): McpCatalogEntry | undefined {
  return PLUGIN_CATALOG.find((entry) => entry.id === id);
}

export function serverFromInstall(entry: McpCatalogEntry, values: Record<string, string> = {}): McpServerSummary {
  const accountKey = values.account?.trim() || values.token?.trim()?.slice(-6) || "default";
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
  const entry = catalogEntry(pluginId);
  const label = entry?.displayName ?? pluginId;
  const skills = entry?.skills ?? [];
  if (skills.length > 0) {
    return skills.map((skill) => ({
      name: skill.name.toLowerCase().replace(/\s+/g, "_"),
      title: skill.name,
      description: skill.description,
      isDisabled: false,
    }));
  }
  return [
    { name: "search", title: `Search ${label}`, description: `Search ${label} records.`, isDisabled: false },
    { name: "get", title: `Get ${label} item`, description: `Fetch one ${label} record.`, isDisabled: false },
    { name: "create", title: `Create ${label} item`, description: `Create a ${label} record.`, isDisabled: false },
  ];
}

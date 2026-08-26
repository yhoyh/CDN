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
  spec("gmail", "Gmail", "用这个 Bot 读取、搜索、起草并发送 Gmail。", "Google", "Google", "#ea4335", [
    { name: "搜索邮件", description: "查找邮件线程和消息。" },
    { name: "发送邮件", description: "起草或发送一封邮件。" },
  ]),
  spec("google-calendar", "Google Calendar", "创建、列出和更新日历事件。", "Google", "Google", "#4285f4", [
    { name: "列出事件", description: "查看即将到来的日程。" },
    { name: "创建事件", description: "添加一个日历事件。" },
  ]),
  spec("google-drive", "Google Drive", "搜索并阅读云端硬盘文件。", "Google", "Google", "#34a853", [
    { name: "搜索云端硬盘", description: "按名称或内容查找文件。" },
  ]),
  spec("slack", "Slack", "阅读频道并在 Slack 里发消息。", "沟通", "Slack", "#4a154b", [
    { name: "阅读频道", description: "获取最近的 Slack 消息。" },
    { name: "发送消息", description: "发送一条 Slack 消息。" },
  ], [field("token", "机器人令牌", "xoxb-...", true, true)]),
  spec("github", "GitHub", "议题、拉取请求和仓库搜索。", "开发", "GitHub", "#24292f", [
    { name: "搜索议题", description: "查找议题和拉取请求。" },
    { name: "创建议题", description: "打开一个 GitHub 议题。" },
  ], [field("token", "个人访问令牌", "ghp_...", true, true)]),
  spec("linear", "Linear", "跟踪议题和项目状态。", "开发", "Linear", "#5e6ad2", [
    { name: "列出议题", description: "查看 Linear 议题。" },
  ]),
  spec("notion", "Notion", "搜索并更新 Notion 页面。", "效率", "Notion", "#111111", [
    { name: "搜索页面", description: "查找 Notion 页面。" },
  ]),
  spec("jira", "Jira", "Jira 议题和项目看板。", "Atlassian", "Atlassian", "#2684ff", [
    { name: "搜索议题", description: "查找 Jira 议题。" },
  ]),
  spec("confluence", "Confluence", "搜索并阅读 Confluence 页面。", "Atlassian", "Atlassian", "#1868db"),
  spec("figma", "Figma", "查看 Figma 文件和评论。", "设计", "Figma", "#a259ff"),
  spec("stripe", "Stripe", "查询客户、发票和付款。", "财务", "Stripe", "#635bff"),
  spec("hubspot", "HubSpot", "CRM 联系人和交易。", "CRM", "HubSpot", "#ff7a59"),
  spec("salesforce", "Salesforce", "客户、线索和商机。", "CRM", "Salesforce", "#00a1e0", undefined, undefined, "/assets/salesforce-BEE7f2QY.svg"),
  spec("zoom", "Zoom", "会议和录制。", "沟通", "Zoom", "#2d8cff"),
  spec("dropbox", "Dropbox", "Dropbox 中的文件。", "存储", "Dropbox", "#0061ff"),
  spec("microsoft-365", "Microsoft 365", "Outlook、Teams 和 OneDrive。", "Microsoft", "Microsoft", "#5059c9"),
  spec("notion-mail", "Notion Mail", "起草并搜索 Notion Mail。", "效率", "Notion", "#111111"),
  spec("intercom", "Intercom", "客户会话和工单。", "支持", "Intercom", "#1f8ded"),
  spec("asana", "Asana", "任务和项目。", "效率", "Asana", "#f06a6a"),
  spec("gitlab", "GitLab", "合并请求和议题。", "开发", "GitLab", "#fc6d26"),
  spec("canva", "Canva", "设计和品牌套件。", "设计", "Canva", "#00c4cc", undefined, undefined, "/assets/canva-94e3J4cN.svg"),
  spec("calendly", "Calendly", "预约链接和已预订的日程。", "效率", "Calendly", "#006bff", undefined, undefined, "/assets/calendly-D2epP-qs.svg"),
  spec("mailchimp", "Mailchimp", "受众和营销活动。", "营销", "Mailchimp", "#ffe01b", undefined, undefined, "/assets/mailchimp-C1_zfH2S.svg"),
  spec("apollo", "Apollo", "人物和公司搜索。", "CRM", "Apollo", "#7b61ff", undefined, undefined, "/assets/apollo-B0sEgAUH.png"),
  spec("ashby", "Ashby", "招聘流程和候选人。", "人事", "Ashby", "#1f1f1f", undefined, undefined, "/assets/ashby-BidvOSTU.png"),
  spec("box", "Box", "Box 中的文件和文件夹。", "存储", "Box", "#0061d5", undefined, undefined, "/assets/box-DrJB_xON.png"),
  spec("clay", "Clay", "富化表格和人物数据。", "CRM", "Clay", "#111111", undefined, undefined, "/assets/clay-CXmF7QZG.png"),
  spec("databricks", "Databricks", "Lakehouse 表和 SQL。", "数据", "Databricks", "#ff3621", undefined, undefined, "/assets/databricks-NEF0SRYx.png"),
  spec("nooks", "Nooks", "销售房间和通话流程。", "销售", "Nooks", "#5b4bff", undefined, undefined, "/assets/nooks-Da6AC940.png"),
  spec("quickbooks", "QuickBooks", "发票和记账。", "财务", "Intuit", "#2ca01c", undefined, undefined, "/assets/quickbooks-N88wePET.png"),
  spec("rippling", "Rippling", "人事、IT 和财务记录。", "人事", "Rippling", "#ff5a1f", undefined, undefined, "/assets/rippling-cz7o1jpc.png"),
  spec("snowflake", "Snowflake", "数仓查询和对象。", "数据", "Snowflake", "#29b5e8", undefined, undefined, "/assets/snowflake-B53K53W6.png"),
  spec("tableau", "Tableau", "仪表盘和工作簿。", "数据", "Tableau", "#e97627", undefined, undefined, "/assets/tableau-DMgl1MR0.png"),
  spec("workday", "Workday", "员工、考勤和财务。", "人事", "Workday", "#0875e1", undefined, undefined, "/assets/workday-D_SBn0hW.svg"),
  spec("zoominfo", "ZoomInfo", "公司和联系人情报。", "CRM", "ZoomInfo", "#f6323e", undefined, undefined, "/assets/zoominfo-kXQt8h27.png"),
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
    skills: item.skills ?? [{ name: `${item.displayName} 技能`, description: `在 Grok Bot 里使用 ${item.displayName}。` }],
    ...(item.fields ? { fields: item.fields } : {}),
    publisher: { name: item.publisher, displayName: item.publisher, isUserOwned: false },
    marketplace: { name: "cursor", displayName: "Cursor 市场", ownership: "user" },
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
    { name: "search", title: `搜索 ${label}`, description: `搜索 ${label} 记录。`, isDisabled: false },
    { name: "get", title: `获取 ${label} 条目`, description: `读取一条 ${label} 记录。`, isDisabled: false },
    { name: "create", title: `创建 ${label} 条目`, description: `创建一条 ${label} 记录。`, isDisabled: false },
  ];
}

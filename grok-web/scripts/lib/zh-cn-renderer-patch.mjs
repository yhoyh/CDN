import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const REPLACEMENTS = [
  ['content:"New chat"', 'content:"新对话"'],
  ['children:"New chat"', 'children:"新对话"'],
  ['"New chat"', '"新对话"'],
  ['`New chat draft: ${t}`', '`新对话草稿: ${t}`'],
  ['children:"New group"', 'children:"新群组"'],
  ['i="Search",o=re("sand-agents-sidebar__search"', 'i="搜索",o=re("sand-agents-sidebar__search"'],
  ['name:"search",size:"base"}),"Search"]', 'name:"search",size:"base"}),"搜索"]'],
  ['children:"Plugins"', 'children:"插件"'],
  ['label:"Plugins"', 'label:"插件"'],
  ['aria-label:"Plugins"', 'aria-label:"插件"'],
  ['children:"Settings"', 'children:"设置"'],
  ['label:"Open settings"', 'label:"打开设置"'],
  ['label:"Org Chart"', 'label:"组织架构"'],
  ['label:"Jump to"', 'label:"跳转"'],
  ['label:"Customize"', 'label:"自定义"'],
  ['label:"New Bot"', 'label:"新建 Bot"'],
  ['label:"Focus prompt"', 'label:"聚焦输入框"'],
  ['label:"Search agents"', 'label:"搜索对话"'],
  ['label:"Previous agent"', 'label:"上一个对话"'],
  ['label:"Next agent"', 'label:"下一个对话"'],
  ['label:"Toggle compact sidebar"', 'label:"折叠侧栏"'],
  ['label:"Find in chat"', 'label:"在对话中查找"'],
  ['label:"Channels"', 'label:"频道"'],
  ['label:"Check for Updates"', 'label:"检查更新"'],
  ['x1t="Ask anything, or drop a file."', 'x1t="随便问点什么，或拖入文件。"'],
  ['children:"No chats yet"', 'children:"还没有对话"'],
  ['children:"Sign in"', 'children:"登录"'],
  ['children:"Log out"', 'children:"退出登录"'],
  ['title:"Meet Grok Bot"', 'title:"认识 Grok Bot"'],
  ['I="What do you use every day?"', 'I="你每天都在用什么？"'],
  ['children:"New Bot"', 'children:"新建 Bot"'],
  ['placeholder="New Bot"', 'placeholder="新建 Bot"'],
  ['children:"Get started"', 'children:"开始使用"'],
  ['children:"Drag chats here"', 'children:"把对话拖到这里"'],
  ['"Add a message, or hit send."', '"写一条消息，或直接发送。"'],
  ['label:"Always allow"', 'label:"始终允许"'],
  ['return"Never allow"', 'return"从不允许"'],
  ['return"Always allow"', 'return"始终允许"'],
  ['return"Ask every time"', 'return"每次询问"'],
  ['"Always allow is disabled by team policy"', '"团队策略已禁用「始终允许」"'],
  ['"Always allow is disabled while team policy loads"', '"正在加载团队策略，「始终允许」暂不可用"'],
  ['label:"Ask every time"', 'label:"每次询问"'],
  ['label:"Never allow"', 'label:"从不允许"'],
  ['"Checking for Updates…"', '"正在检查更新…"'],
  ['"Cancel Update"', '"取消更新"'],
  ['"Cancel reply"', '"取消回复"'],
  ['"Copy code"', '"复制代码"'],
  ['"Copy conversation ID"', '"复制对话 ID"'],
  ['"Copy request ID"', '"复制请求 ID"'],
  ['"Close Chat"', '"关闭对话"'],
  ['"Close new chat"', '"关闭新对话"'],
  ['"Chat Settings"', '"对话设置"'],
  ['"Connect tools"', '"连接工具"'],
  ['"Checking connection"', '"正在检查连接"'],
  ['"Continue in your browser"', '"在浏览器中继续"'],
  ['"Couldn\'t cancel your message. Try again."', '"无法取消这条消息，请再试一次。"'],
  ['"All bots are hidden"', '"所有对话都已隐藏"'],
  ['"Agent settings"', '"Agent 设置"'],
  ['"Agent message"', '"Agent 消息"'],
  ['"Add a Bot photo"', '"添加 Bot 头像"'],
  ['"Change Bot photo"', '"更换 Bot 头像"'],
  ['"Add or create another Bot"', '"添加或创建另一个 Bot"'],
  ['"A new version of the app is available"', '"应用有新版本可用"'],
  ["\"A new version of Grok Bot's computer is available\"", '"Grok Bot 的电脑有新版本可用"'],
  ['"Back to Routines"', '"返回例程"'],
  ['"Back to details"', '"返回详情"'],
  ['"Booting up the computer"', '"正在启动电脑"'],
  ['"Can’t reach your computer"', '"无法连接到你的电脑"'],
  ["\"Couldn't Reach Grok Bot's Computer\"", '"无法连接到 Grok Bot 的电脑"'],
  ['"Clear all"', '"全部清除"'],
  ['"Copy failed"', '"复制失败"'],
  ['"Copy link"', '"复制链接"'],
  ['"Loading the marketplace…"', '"正在加载市场…"'],
  ['"Search plugins"', '"搜索插件"'],
  ['"Filter plugins"', '"筛选插件"'],
  ['"No plugins match the current filters"', '"没有符合当前筛选的插件"'],
  ['"Nothing installed yet. Find plugins in the Marketplace tab."', '"还没有安装任何插件。去「市场」标签页找找看。"'],
  ['"No private skills yet. Ask your Bot to create one for you."', '"还没有私有技能。让 Bot 帮你创建一个。"'],
  ['"Add Another Account"', '"添加另一个账号"'],
  ['"Label this account, e.g. work or personal"', '"给这个账号起个名字，例如工作或个人"'],
  ['"Complete GitHub auth to sync installed plugins"', '"完成 GitHub 授权以同步已安装插件"'],
  ['"Plugin content needs GitHub authentication"', '"插件内容需要 GitHub 授权"'],
  ['"Plugins view"', '"插件视图"'],
  ['"Plugin Setup"', '"插件设置"'],
  ['"Save Values"', '"保存取值"'],
  ['"Edit Values"', '"编辑取值"'],
  ['"Setup Values"', '"配置取值"'],
  ['"Confirm Remove"', '"确认移除"'],
  ['"Delete skill"', '"删除技能"'],
  ['"Private skill"', '"私有技能"'],
  ['"Added by your team"', '"由团队添加"'],
  ['"Added manually"', '"手动添加"'],
  ['"Created locally"', '"本地创建"'],
  ['"Managed by Cursor"', '"由 Cursor 管理"'],
  ['"Managed by your team"', '"由团队管理"'],
  ['"All team members can view"', '"所有团队成员可见"'],
  ['"Already authenticated"', '"已经完成授权"'],
  ['"Open an agent to add skills"', '"打开一个对话以添加技能"'],
  ['"Open an agent to see its private skills"', '"打开一个对话以查看其私有技能"'],
  ['"No team is available to publish to."', '"没有可发布的团队。"'],
  ['"It is how teammates know when to use this skill"', '"这能让同事知道什么时候该用这项技能"'],
  ['"Required. Describe when to use this skill."', '"必填。说明什么时候该用这项技能。"'],
  ['"Pushes your latest edits to the team\'s copy"', '"把你的最新修改推送到团队副本"'],
  ['"Server is not configured"', '"服务器尚未配置"'],
  ['"Add a description first"', '"请先填写描述"'],
  ['children:"Marketplace"', 'children:"市场"'],
  ['children:"Installed"', 'children:"已安装"'],
  ['children:"Private"', 'children:"私有"'],
  ['children:"Featured"', 'children:"精选"'],
  ['children:"Authenticate"', 'children:"授权"'],
  ['children:"Authorize"', 'children:"授权"'],
  ['children:"Enable"', 'children:"启用"'],
  ['children:"Disable"', 'children:"停用"'],
  ['children:"Remove"', 'children:"移除"'],
  ['children:"Publish"', 'children:"发布"'],
  ['children:"Published"', 'children:"已发布"'],
  ['children:"Publishing…"', 'children:"发布中…"'],
  ['children:"Opening…"', 'children:"打开中…"'],
  ['children:"Accounts"', 'children:"账号"'],
  ['children:"Connectors"', 'children:"连接器"'],
  ['children:"Instructions"', 'children:"说明"'],
  ['children:"Description"', 'children:"描述"'],
  ['children:"Details"', 'children:"详情"'],
  ['children:"Results"', 'children:"结果"'],
  ['children:"Retry"', 'children:"重试"'],
  ['children:"Copied"', 'children:"已复制"'],
  ['"Jump to replied message"', '"跳转到被回复的消息"'],
  ['"Open reply thread"', '"打开回复串"'],
  ['label:"Hidden Chats"', 'label:"隐藏的对话"'],
  ['children:"Hidden chats"', 'children:"隐藏的对话"'],
  ['children:"Hidden Chats"', 'children:"隐藏的对话"'],
  ['"Needs attention"', '"需要处理"'],
  ['"Unread activity"', '"未读动态"'],
  ['aria-label:"Agents"', 'aria-label:"对话列表"'],
  ['aria-label:"Agent list"', 'aria-label:"对话"'],
  ['aria-label:"Pinned agents"', 'aria-label:"置顶对话"'],
  ['aria-label:"Resize sidebar"', 'aria-label:"调整侧栏宽度"'],
  ['aria-label:"Notifications"', 'aria-label:"通知"'],
  ['aria-label:"Settings sections"', 'aria-label:"设置分类"'],
  ['aria-label:"Search plugins"', 'aria-label:"搜索插件"'],
  ['aria-label:"Filter plugins"', 'aria-label:"筛选插件"'],
  ['aria-label:"Account"', 'aria-label:"账号"'],
  ['children:"Yours"', 'children:"我的"'],
  ['title:"Plugins"', 'title:"插件"'],
  ['children:"Add"', 'children:"添加"'],
  ['hiddenLabel:`Show ${h} more`', 'hiddenLabel:`还有 ${h} 个`'],
  ['placeholder="Search"', 'placeholder="搜索"'],
  ['placeholder="Use when…"', 'placeholder="适用于…"'],
];

function replaceAllExact(source, before, after) {
  if (!source.includes(before) || before === after) return { source, count: 0 };
  return { source: source.split(before).join(after), count: source.split(before).length - 1 };
}

export function applyZhCnText(source) {
  let next = source;
  const applied = [];
  for (const [before, after] of REPLACEMENTS) {
    const result = replaceAllExact(next, before, after);
    if (result.count > 0) {
      next = result.source;
      applied.push({ before, after, count: result.count });
    }
  }
  return { source: next, applied };
}

export async function applyOriginalRendererZhCnPatch({ stageRoot }) {
  const assetsRoot = path.join(stageRoot, "dist", "renderer", "assets");
  const names = (await readdir(assetsRoot)).filter((name) => name.endsWith(".js"));
  const files = [];
  for (const name of names) {
    const target = path.join(assetsRoot, name);
    const original = await readFile(target, "utf8");
    const { source, applied } = applyZhCnText(original);
    if (applied.length === 0) continue;
    await writeFile(target, source);
    files.push({ path: `dist/renderer/assets/${name}`, replacements: applied.length, hits: applied.reduce((sum, item) => sum + item.count, 0) });
  }
  return { schemaVersion: 1, mode: "original-renderer-zh-cn", files };
}

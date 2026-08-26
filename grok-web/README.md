# Grok Bot 0.18 Web

这是 [grok-bot-0.18-reconstructed](https://github.com/xianyu110/grok-bot-0.18-reconstructed) 的 **Web 宿主**：浏览器直接跑 **Grok Bot 0.18 原版 shipped renderer**（侧栏、对话卡片、命令面板、Settings、Plugins 市场、Computer 面板），再用重建工程那套 `window.desktop` + coordinator 协议接上 Claude / Codex / OpenRouter。

不是另做一套浅聊天页。界面来自官方 0.18 安装包里的 `dist/renderer`（StyleX CSS、cursor-icons、对话壳），Settings → Router 用的是重建工程同一套补丁。

## 和桌面重建版对齐的部分

| 桌面 0.18 | 这个 Web 宿主 |
| --- | --- |
| 打包进 asar 的 shipped renderer | `npm run bootstrap` 从 0.18 Windows 安装包抽出同一套 renderer |
| Settings → Router（Cursor / Claude Code / Codex / OpenRouter） | 同一套面板：Provider、Computer、API key、Usage |
| Electron preload `window.desktop` | 同源注入的 `window.desktop` |
| MessagePort coordinator，protocolVersion 1 | WebSocket `/ws/coordinator` |
| 用户消息 `{ kind: "message", content }` / 助手 `{ kind: "send-message" }` | 相同，并带 streaming / thinking |
| Plugins 市场、安装、工具开关 | 本地目录带图标/分类/字段；不连 Cursor Marketplace 后端 |
| 技能导入、频道、Org Chart、全局搜索 | 回包形状对齐原版 renderer 校验器 |
| 本机 Claude Code CLI / `~/.codex/auth.json` | 服务器或 Settings 里的 `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` |
| Docker forever box / VNC | Computer 面板可打开；Web 上没有桌面 VM |

原版 renderer **不会提交进 Git**（和重建工程一样，只当构建输入）。`npm run build` 会从 Git LFS 保存的 0.18 安装包下载、解出、打 Router 补丁。

## 跑起来

```sh
cd grok-web
npm install
npm run build
DEMO_MODE=1 npm start
```

打开 `http://127.0.0.1:8787`。

生产环境在 `.env` 里填官方密钥，或在应用里打开 **Settings → Router** 粘贴：

```env
DEMO_MODE=0
ANTHROPIC_API_KEY=sk-ant-...
CLAUDE_MODEL=claude-sonnet-4-5
OPENAI_API_KEY=sk-...
CODEX_MODEL=gpt-5.4
OPENROUTER_API_KEY=
```

```sh
docker compose up -d --build
```

Docker 镜像构建时会拉取约 120MB 的 0.18 安装包并抽出 renderer。需要 `p7zip-full`。

## 开发

```sh
# 若本机已解出 renderer：
GROK_RENDERER_ROOT=/path/to/dist/renderer npm run build
npm start
```

可读的 React 重建稿仍在 `frontend/src/recovered`。那是设计工作区，不是上线 UI：

```sh
npm run build:recovered
```

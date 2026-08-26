# Claude · Codex Web 工作台

这不是 [Grok Bot 0.18 reconstructed](https://github.com/xianyu110/grok-bot-0.18-reconstructed) 的网页移植。那是 Cursor / Anysphere 的 **macOS Electron 桌面端逆向重建**，不能、也不应该原样搬到 Web 服务器上。

本目录是一套 **独立的自建 Web 控制台**：浏览器只负责对话界面，服务器用 **Anthropic 官方 API** 调 Claude、用 **OpenAI 官方 API** 调 Codex。

## 原项目能不能做成 Web 端？

| 能力 | 桌面端现状 | 能不能直接 Web 化 |
| --- | --- | --- |
| 聊天 UI | 依赖 Electron preload / RPC，正式 UI 仍以官方打包渲染器为底 | 不能直接搬。网页版需要自己的前端 |
| Claude 通路 | 调本机 Claude Code CLI 和本机登录态 | 不能直接搬。服务器应使用 `ANTHROPIC_API_KEY` |
| Codex 通路 | 读 `~/.codex/auth.json` 的 ChatGPT 桌面登录，打非公开后端 | 不能直接搬。服务器应使用 `OPENAI_API_KEY` |
| 远程沙箱 / 本机 Docker VM / MCP 插件 | 和桌面宿主、执行守护进程绑在一起 | 不能随手搬。那是另一套 agent 运行时 |
| 运行环境 | macOS Apple Silicon、Node 26、打包 `.app` | Linux Web 服务器跑不起来 |

仓库自己的 `NOTICE.md` 也写了：这是非官方重建，**没有授予上游源码许可证**，不适合拿去再分发成网页产品。

所以正确做法是：

1. **不要** 把 Grok Bot 的重建源码、官方渲染器、本机 CLI 登录态挂到公网。
2. **要** 在 Linux 服务器上部署这套独立工作台，填官方 API 密钥。

## 服务器部署

```sh
cd web-agent
cp .env.example .env
```

编辑 `.env`：

```env
ACCESS_TOKEN=请改成很长的随机串
ANTHROPIC_API_KEY=sk-ant-...
CLAUDE_MODEL=claude-sonnet-4-5
OPENAI_API_KEY=sk-...
CODEX_MODEL=gpt-5.4
DEMO_MODE=0
```

### Docker

```sh
docker compose up -d --build
```

默认监听 `http://服务器IP:8787`。

### 直接用 Node

需要 Node 20+：

```sh
node server/index.mjs
```

### Nginx 反代

```nginx
server {
  listen 80;
  server_name agent.example.com;

  location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Authorization $http_authorization;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
  }
}
```

建议再套 HTTPS（Let’s Encrypt / Cloudflare）。

## 使用

1. 打开工作台。
2. 顶部切换 **Claude** 或 **Codex**。
3. 左侧可以开多个对话（存在当前浏览器）。
4. 如果设置了 `ACCESS_TOKEN`，第一次进入要输入令牌。

密钥只放在服务器环境变量里，前端看不到。

## 本地演示（没有密钥时）

```sh
DEMO_MODE=1 node server/index.mjs
```

演示模式只用来看界面和流式输出，不会调用真实模型。

## 测试

```sh
node --test tests/*.test.mjs
```

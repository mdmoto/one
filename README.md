# One Lazzor · 商业级 AI API 中转站

**线上域名**：`https://one.lazzor.com`  
**本地路径**：`/Users/adam/Desktop/one`  
**目标仓库**：`https://github.com/mdmoto/one`  
**架构**：Cloudflare Workers + D1 (SQLite) + KV + Workers Static Assets (React 19 + Hono + TypeScript + Tailwind CSS v4)

---

## 核心商业特性

1. **全协议兼容与跨协议互转**
   - `POST /v1/chat/completions`（OpenAI Chat Completions，支持流式 SSE、工具调用、多模态图片、推理字段）
   - `POST /v1/responses`（OpenAI Responses API，原生适配 Codex CLI / GPT-5，并支持自动降级为 Chat Completions）
   - `POST /v1/messages` & `POST /v1/messages/count_tokens`（Anthropic Messages API，原生适配 **Claude Code**，支持透传及自动转换为 OpenAI / DeepSeek / OpenRouter 通道）
   - `POST /v1beta/models/{model}:generateContent` / `:streamGenerateContent`（Google Gemini 原生协议）
   - `POST /v1/embeddings`、`POST /v1/images/generations`、`POST /v1/audio/speech`、`GET /v1/models`
2. **多渠道号池与高可用容灾**
   - 单渠道支持多 Key 换行轮询、权重负载均衡、优先级调度（高优先级失败自动切换低优先级）
   - 模型重定向 JSON 映射（例如把 `claude-sonnet-4-6` 映射为上游实际模型名）
   - 401/402 自动熔断封禁、后台一键测速与响应耗时监控
3. **商业计费与用户增长体系**
   - 沿用 One-API / New-API 工业标准：`1 USD = 500,000 配额单位`，支持 Prompt Caching 缓存读取倍率与按次固定计费
   - 多级会员分组折扣（`default 1.0x` / `vip 0.85x` / `svip 0.70x` / `enterprise 0.60x`）
   - **批量兑换码卡密系统**：后台单次生成最多 200 张卡密、导出 CSV、作废管控、用户端秒级原子核销
   - **邀请返佣系统**：专属推广链接 `?aff=CODE`、新客注册赠金、好友卡密充值永久佣金分成
4. **企业级安全与登录体系**
   - 邮箱密码登录/注册 + 首次启动 `/setup` Root 管理员初始化向导
   - 可选 GitHub OAuth、Google OAuth 一键登录
   - 可选 Cloudflare Turnstile 人机验证 + 边缘 KV 限流 + API Key IP/CIDR 白名单与模型白名单

---

## 本地开发与验证

```bash
npm install
npm test         # 运行单元测试与集成测试
npm run typecheck
npm run build    # 构建生产 Worker 与前端静态资源
npm run dev      # 启动本地 Vite + Cloudflare Workers 运行时 (http://localhost:5173)
```

> 首次启动后访问 `http://localhost:5173/setup` 即可创建超级管理员账号。

---

## 推送到 GitHub (`mdmoto/one`)

```bash
git add .
git commit -m "feat: initial commercial API relay gateway for one.lazzor.com"
git remote add origin https://github.com/mdmoto/one.git
git push -u origin main
```

---

## 部署到 Cloudflare 并绑定 `one.lazzor.com`

本项目使用 Cloudflare 新一代 `cloudflare.config.ts` 声明式配置（Workers + Assets + D1 `one_lazzor_db` + KV `CACHE_KV` + 自定义域名 `one.lazzor.com`）。

### 方式一：命令行一键部署（推荐）

```bash
# 1. 登录 Cloudflare
npx cf auth login

# 2. 部署 Worker（会自动创建/绑定 D1 数据库 one_lazzor_db、KV 与 one.lazzor.com 自定义域名）
npm run deploy

# 3. 按需设置生产环境 Secrets（如 OAuth / Turnstile / 强会话密钥）
npx wrangler secret put SESSION_SECRET --name one-lazzor
npx wrangler secret put ADMIN_INIT_SECRET --name one-lazzor
npx wrangler secret put GITHUB_CLIENT_ID --name one-lazzor
npx wrangler secret put GITHUB_CLIENT_SECRET --name one-lazzor
npx wrangler secret put GOOGLE_CLIENT_ID --name one-lazzor
npx wrangler secret put GOOGLE_CLIENT_SECRET --name one-lazzor
npx wrangler secret put TURNSTILE_SITE_KEY --name one-lazzor
npx wrangler secret put TURNSTILE_SECRET_KEY --name one-lazzor
```

### 方式二：GitHub Actions / Cloudflare Git 自动部署

1. 在 Cloudflare Dashboard → **Workers & Pages** → **Create** → 连接 GitHub 仓库 `mdmoto/one`（或使用本仓库自带的 `.github/workflows/deploy.yml`）。
2. 构建命令填 `npm run build`，部署命令填 `npx cf deploy`（或使用 GitHub Secrets 配置 `CLOUDFLARE_API_TOKEN` 与 `CLOUDFLARE_ACCOUNT_ID`）。
3. 首次访问 `https://one.lazzor.com` 时，Worker 会自动完成 D1 表结构与默认模型定价目录初始化，直接进入 `/setup` 创建 Root 管理员即可上线运营。

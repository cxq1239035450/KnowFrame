# KnowFrame

KnowFrame 是一个内容生产平台。它把“外部情报采集 → 知识沉淀 → 视频生成 → 评分与发布数据”串成一个闭环：采集到的资料、用户画像与爆款规律经审批进入知识库，成为生成短视频脚本的依据。

平台本体由 **React（Ant Design）前端 + NestJS（TypeORM、BullMQ）后端 + TypeScript** 构成，数据存 PostgreSQL（pgvector）与 Redis。Agent（如 Mastra）、大模型、爬虫、bot 校验等外部能力不写死在业务代码里，统一**以接口的形式接入**，可以按需替换或后续再接。

## 核心能力

- **首页**：汇总各模块的核心数字（可点进对应页面）、待处理事项、最近动态、近 7 天闭环趋势对比图表（Recharts）及 Bot 评分健康度与入库双审一致性分布图；可以与智能运营助手多会话对话：后端控制多步工具循环（单次回答最多 4 步），助手可调用 24 个工具查询情报、知识库与视频数据（只读自动执行），按用户明确指令直接发起采集、重跑校验、脚本创建与改写等 `L1` 低风险任务，审批入库候选、渲染成片与发布成片等 `L2` 操作只生成带风险提示的待确认单，由用户点击卡片或回复“确认执行”后才执行。
- **情报采集**：由 Agent（Mastra → agy / Codex CLI）或爬虫按关键词采集行业动态（热点资讯），清洗、去重并标注来源与时间；按行业采集配置（关键词、Hashtag、版位、市场、语言）由 Agent 采集 TikTok、YouTube、Facebook、Instagram 共 7 个版位的爆款内容，据评论与互动推断分版位用户画像，并归纳每批的爆款规律（选题、钩子、高频标签、文案与 Hashtag 建议）；可每日定时采集。每批采集结果由 bot（Rakazo）生成评分表。
- **视频分析**：上传参考/竞品视频，Agent 抽帧按产品、剧本、分镜三个维度分析（含逐镜头分镜表与 10–20 个内容标签）并给出可借鉴做法，bot 生成评分表。
- **入库审批**：采集资料、用户画像、爆款规律总结与视频分析结论先成为入库候选，由 Agent 评估入库价值，再在审批页人工通过后才写入知识库。
- **知识管理**：资料入库、分类与版本管理，语义检索并返回引用依据。
- **视频工作室（视频生成）**：直接提交文案或参考图片并可选择行业，先取已审批的行业版位画像与爆款规律、检索知识库，再由 Agent（Mastra）编写带引用依据的短视频脚本、发布文案与推荐 Hashtag，并说明创作依据，bot 校验脚本并生成评分表；编辑后用 ffmpeg 或 Remotion 渲染成片，再按 5 个维度人工评分并汇总；成片可一次发布到多个投放位置（当前为模拟发布），在“发布与数据”表格中查看播放、互动等数据与单条趋势。

## 系统分层

```mermaid
flowchart TB
  subgraph WEB["apps/web｜React 前端"]
    W[首页 · 情报中心 · 视频分析 · 视频生成 · 知识库 · 入库审批]
  end

  subgraph SERVER["apps/server｜NestJS 后端"]
    API[REST API /api/v1 + OpenAPI 文档]
    subgraph MOD["业务模块 modules/"]
      M1[intel 情报中心]
      M2[knowledge 知识库]
      M3[video 视频生成]
      M4[home 首页]
    end
    subgraph INT["接入层 integrations/（接口 + 适配器）"]
      P1[agent]
      P0[reviewer]
      P2[llm]
      P3[crawler]
      P6[storage]
      P7[publisher]
      P8[wiki]
    end
    API --> MOD
    MOD --> INT
  end

  EXT[外部服务：Mastra Agent（agy / Codex CLI）/ Rakazo bot / 大模型 / 爬虫 / 存储 / 社媒平台 / Wiki]
  SHARED[packages/shared｜前后端共享类型与 Zod schema]

  W -- HTTP --> API
  INT -- HTTP / SDK --> EXT
  WEB -.-> SHARED
  SERVER -.-> SHARED
```

外部 Agent 也可以反向调用 KnowFrame 的 REST API（使用 API Key 鉴权），例如查询知识库、提交采集结果。

## 业务流程

```mermaid
flowchart TB
  subgraph IN["① 情报中心（modules/intel）"]
    I1[Agent / 爬虫采集：热点资讯、爆款内容（手动或每日定时）] --> I2[清洗、去重、标注来源与时间] --> I3[bot 评分表]
    I2 --> I4[用户画像推断 · 爆款规律总结]
  end

  subgraph KB["② 知识库（modules/knowledge）"]
    K0[入库候选：Agent 评估 → 人工审批] --> K1[资料入库、分类与版本管理] --> K2[语义检索（附引用依据）]
  end

  subgraph VD["③ 视频（modules/video）"]
    VA[视频分析：参考/竞品视频 → bot 评分表]
    V1[取行业画像与爆款规律、检索知识 → 脚本与发布文案 → bot 评分表] --> V2[编辑、渲染成片（ffmpeg / Remotion）] --> V3[人工评分、发布到社媒平台、同步数据]
  end

  I3 -- 资料及来源 --> K0
  I4 -- 画像与爆款规律 --> K0
  VA -- 分析结论 --> K0
  K2 -- 画像、爆款规律、资料与引用依据 --> V1
```
## 模块划分

### 后端业务模块（`apps/server/src/modules`）

| 编号 | 模块 | 目录 | 职责 | 用到的接入能力 |
| --- | --- | --- | --- | --- |
| ① | 情报中心 | `intel` | 热点资讯采集批次（Agent 或爬虫）、清洗、去重、溯源标注；行业采集配置与爆款内容采集、用户画像推断、爆款规律总结；每日定时采集；bot 校验，资料、画像与爆款规律提交入库审批 | `agent`、`crawler`、`reviewer` |
| ② | 知识库 | `knowledge` | 入库候选（Agent 评估 + 人工审批）、资料入库、分类、版本管理、语义检索；Wiki 发布与作品归档能力保留但当前没有调用方 | `agent`、`llm`（向量化）、`wiki` |
| ③ | 生成视频 | `video` | 视频分析（参考/竞品视频）；视频工作室（结合行业画像、爆款规律与知识库写脚本和发布文案、bot 校验、渲染、评分、发布到社媒平台与数据同步） | `agent`、`reviewer`、`storage`、`publisher` |
| ④ | 首页 | `home` | 汇总各模块导出的概览生成数据看板（含 Bot 评分健康度与双审一致性统计）；与 Agent 的多会话对话（回答经队列异步执行，后端多步工具循环调用各模块导出的服务：只读自动执行、L1 按明确指令执行、L2 待确认后执行；`ASSISTANT_DRIVER=agent\|llm` 选择驱动） | `agent`、`llm` |

### 接入层（`apps/server/src/integrations`）

每种外部能力定义一个接口（port），具体厂商或服务以适配器（adapter）实现，业务模块只依赖接口。初期每个接口都提供 `mock` 适配器，保证在没有接入任何外部服务时平台也能跑通。

| 能力 | 用途 | 后续可接入 |
| --- | --- | --- |
| `agent` | 情报采集、爆款内容采集、用户画像推断、爆款规律总结、视频分析、入库评估、短视频脚本编写、Remotion 画面代码编写、首页助手问答 | Mastra（已接入，`agy-task` / `codex-task` workflow，每种能力可单独选择 agy 或 Codex CLI） |
| `reviewer` | bot 校验，输出评分表（采集批次、视频分析、视频脚本各用一个 bot） | Rakazo（已接入，Tasks API） |
| `llm` | 向量化（知识库入库与检索）；首页助手 `ASSISTANT_DRIVER=llm` 时的原生工具调用对话；文本生成接口保留，当前没有调用方 | OpenAI 兼容接口（`LLM_PROVIDER=openai-compatible`，已接入对话与向量接口；向量接入方法见 `modules/knowledge/README.md`） |
| `crawler` | 网页与平台内容采集 | 爬虫服务、搜索 API（已接入 Firecrawl） |
| `tts` | 配音（当前没有调用方） | TTS 服务 |
| `video-gen` | 镜头生成（当前没有调用方） | 视频生成模型 |
| `storage` | 媒体与附件存储 | 本地目录（已接入）、对象存储 |
| `wiki` | 归档作品发布为 Wiki 页面（当前没有调用方） | Wiki 系统（已接入 Wiki.js） |
| `publisher` | 成片发布到社媒平台、读取视频数据 | 各平台开放 API（当前为 mock 模拟发布与数据） |

### 前端（`apps/web`）

| 功能区 | 目录 | 内容 |
| --- | --- | --- |
| 首页 | `features/home` | 核心数字卡片、近 7 天闭环产出面积图与 Bot 双审监督柱状图（Recharts）、待处理事项、最近动态，Agent 对话、工具调用轨迹与 L2 待确认卡片（页面 `/`） |
| 情报 | `features/intel` | 采集批次与 bot 评分表、资料列表与来源 |
| 视频分析 | `features/video-analysis` | 上传参考/竞品视频、分析结果、bot 评分表（页面 `/video-analysis`） |
| 入库审批 | `features/knowledge-approvals` | 入库候选、Agent 评估、人工通过/驳回，菜单角标显示待审批数（页面 `/knowledge-approvals`） |
| 知识库 | `features/knowledge` | 知识条目列表、语义检索、版本历史 |
| 视频生成 | `features/video-studio` | 选择行业，结合画像、爆款规律与知识库生成脚本、发布文案与 Hashtag（创作依据 + 引用依据 + bot 评分表）并渲染、5 维度打分、评分汇总、视频列表与上传、发布到社媒平台与视频数据表格（页面 `/video-studio`） |

### 共享包（`packages/shared`）

前后端共用的 Zod schema、类型和枚举（情报、知识条目、入库候选、视频生成与发布、bot 评分表等），保证接口两端的数据定义只有一份。

## 典型流程

1. 在情报中心手动或按行业采集配置每日定时采集热点资讯与爆款内容；bot 生成评分表后，资料、用户画像与爆款规律提交入库候选。
2. Agent 评估候选，人工在入库审批页通过后才写入知识库（版本管理，检索结果附引用依据）。
3. 在视频生成页提交文案或参考图片并选择行业，后端取已审批的行业版位画像与爆款规律、检索知识库，由 Agent 编写脚本、发布文案与 Hashtag，bot 校验脚本。
4. 编辑脚本后渲染成片，按 5 个维度人工评分；成片可发布到多个投放位置，在“发布与数据”表格中查看数据。
## 目录结构

```text
KnowFrame/
├── AGENTS.md                       # 代码规范与协作守则
├── README.md                       # 项目描述（本文件）
├── docker-compose.yml              # 本地 PostgreSQL（pgvector）+ Redis
├── eslint.config.mjs / .prettierrc # 统一 lint 与格式化
├── apps/
│   ├── web/                        # React + Ant Design 前端
│   │   └── src/{app,pages,features,lib,styles}
│   └── server/                     # NestJS 后端
│       └── src/
│           ├── main.ts / worker.ts # API 进程 / 队列 worker 进程入口
│           ├── common/             # 异常、过滤器、拦截器、中间件、infra 与 health 模块
│           ├── configs/            # 环境变量、TypeORM、队列、Swagger
│           ├── modules/
│           │   ├── intel/          # ① 情报中心
│           │   ├── knowledge/      # ② 知识库
│           │   ├── video/          # ③ 生成视频
│           │   └── home/           # ④ 首页（看板与 Agent 对话）
│           ├── integrations/       # 外部能力接口与 mock 适配器
│           └── migrations/         # 数据库迁移
├── packages/
│   └── shared/                     # 前后端共享的 Zod schema、类型与枚举
└── tools/
    └── remotion-video/             # Remotion 渲染工程（VIDEO_RENDERER=remotion 时由 Agent 写画面代码并渲染）
```

## 技术栈

| 层 | 选型 |
| --- | --- |
| 语言 | TypeScript（strict） |
| 运行时与工程 | Node.js 22+、pnpm 10 workspace（monorepo） |
| 前端 | React 19、Vite、React Router、TanStack Query、Ant Design、Recharts |
| 后端 | NestJS 11、@nestjs/swagger（OpenAPI）、@nestjs/config、@nestjs/event-emitter、@nestjs/throttler |
| 数据库 | PostgreSQL 17 + pgvector（向量检索，HNSW 索引），TypeORM（迁移管理表结构） |
| 异步任务 | BullMQ + Redis（采集、bot 校验、渲染、发布；API 与 worker 可分开部署） |
| 数据校验 | Zod 4（`packages/shared` 中定义，前后端共用；后端通过 nestjs-zod 生成 DTO） |
| 测试 | 后端 Jest；前端与共享包 Vitest |
| 视频渲染 | FFmpeg、Remotion（`tools/remotion-video`） |
| 后续接入 | 大模型 / 向量模型、TTS、视频生成、MinIO（对象存储） |

## 快速开始

前置条件：Node.js 22+、pnpm 10、Docker。

```bash
pnpm install
pnpm db:up                                   # 启动 PostgreSQL（pgvector）与 Redis
cp apps/server/.env.example apps/server/.env # 按需修改
pnpm db:migrate                              # 执行数据库迁移
pnpm dev                                     # 同时启动 shared（watch）、server、web
```

- 前端：http://localhost:5180（开发服务器把 `/api` 代理到后端）
- 后端接口：http://localhost:3100/api/v1
- 接口文档：http://localhost:3100/api/docs
- 健康检查：http://localhost:3100/api/v1/health

所有外部能力默认使用 mock 适配器，不需要任何外部服务即可跑通完整闭环：采集 → bot 校验 → 入库审批 → 生成脚本 → 渲染 → 评分 → 发布（模拟）与数据。

连接 Mastra（视频工作室写脚本）：先在 Mastra 项目中运行 `mastra dev`（默认 http://localhost:4111），再在 `apps/server/.env` 中设置 `AGENT_PROVIDER=mastra`、`MASTRA_API_URL=http://localhost:4111`。要渲染可播放的成片，设置 `STORAGE_PROVIDER=local` 和 `VIDEO_RENDERER=ffmpeg`（需本机安装 ffmpeg）或 `remotion`（需在 `tools/remotion-video` 中执行 `npm i`）。

连接 Codex CLI：Mastra 项目需注册 `codex-task` workflow 并完成 `codex login`，在 `.env` 中设置 `MASTRA_ENGINE=codex`，或用 `MASTRA_*_ENGINE` 按能力单独切换。连接 Rakazo bot：设置 `REVIEWER_PROVIDER=rakazo`、`RAKAZO_URL`、`RAKAZO_API_KEY`，并在 Rakazo 中创建三个 bot（名称见 `RAKAZO_*_BOT`）。

详见 `apps/server/src/integrations/README.md` 与 `apps/server/src/modules/video/README.md`。

常用命令（在根目录执行）：

| 命令 | 作用 |
| --- | --- |
| `pnpm lint` / `pnpm format` | ESLint 检查 / Prettier 格式化 |
| `pnpm typecheck` | 全部包类型检查 |
| `pnpm test` | 全部包单元测试 |
| `pnpm build` | 构建 shared、server、web |
| `pnpm --filter @knowframe/server migration:generate src/migrations/<名称>` | 修改实体后生成迁移 |
| `pnpm --filter @knowframe/server start:worker` | 单独启动队列 worker（需先 build，并把 API 的 `API_RUN_WORKERS` 设为 false） |

## 当前状态

已完成工程骨架与 mock 闭环：四个业务模块、九个接入接口、数据库迁移、前端首页 / 情报 / 视频分析 / 视频生成 / 知识库 / 入库审批页面。采集已接入 Firecrawl 与 Mastra Agent，Wiki 已接入 Wiki.js（作品发布为 Wiki 页面，当前没有调用方），Agent 已接入 Mastra（agy / Codex CLI：采集、视频分析、入库评估、脚本与 Remotion 画面代码），bot 校验已接入 Rakazo，存储已接入本地目录，大模型已提供 OpenAI 兼容适配器（首页助手可选原生 Function Calling 驱动），其余接口为 mock 适配器。下一步是配置真实向量模型、真实的社媒发布接口，以及用户与 API Key 鉴权。

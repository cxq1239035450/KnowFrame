# KnowFrame

KnowFrame 是一个内容生产平台。它把“外部情报采集 → 知识沉淀 → 视频制作 → 审核复盘”串成一个闭环：每一次产出都会带着来源与审核结果回到知识库，成为下一次制作的经验。

平台本体由 **React（Ant Design）前端 + NestJS（TypeORM、BullMQ）后端 + TypeScript** 构成，数据存 PostgreSQL（pgvector）与 Redis。Agent（如 Mastra）、大模型、TTS、视频生成、爬虫等外部能力不写死在业务代码里，统一**以接口的形式接入**，可以按需替换或后续再接。

## 核心能力

- **情报采集**：按任务采集行业动态、竞品内容与参考素材，清洗、去重，并标注来源与时间。
- **知识管理**：资料入库、分类与版本管理；以 Wiki 文档和概念关系组织知识，支持检索并返回引用依据。
- **视频生产**：从脚本与分镜出发，生成镜头或剪辑已有素材，再完成配音、字幕、合成与质量检查。
- **任务编排**：接收需求并拆解任务，调度各模块执行，跟踪进度、重试与恢复；汇总结果后提交审核，不通过则重新调度返工。

## 系统分层

```mermaid
flowchart TB
  subgraph WEB["apps/web｜React 前端"]
    W[任务与审核台 · 情报资料 · 知识库 Wiki · 视频作品]
  end

  subgraph SERVER["apps/server｜NestJS 后端"]
    API[REST API /api/v1 + OpenAPI 文档]
    subgraph MOD["业务模块 modules/"]
      M4[orchestration 任务编排]
      M1[intel 情报中心]
      M2[knowledge 知识库]
      M3[video 视频生成]
    end
    subgraph INT["接入层 integrations/（接口 + 适配器）"]
      P1[agent] 
      P2[llm]
      P3[crawler]
      P4[tts]
      P5[video-gen]
      P6[storage]
    end
    API --> MOD
    MOD --> INT
  end

  EXT[外部服务：Mastra Agent / 大模型 / TTS / 视频生成 / 爬虫 / 对象存储]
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
  subgraph AG["④ 任务编排（modules/orchestration）"]
    A1[接收需求、拆解任务] --> A2[调度、进度、重试与恢复]
    A2 --> A3[汇总结果、提交审核]
    A3 -- 需要修改：重新调度 --> A2
  end

  subgraph IN["① 情报中心（modules/intel）"]
    I1[采集：行业、竞品、参考内容] --> I2[清洗、去重、标注来源与时间]
  end

  subgraph KB["② 知识库（modules/knowledge）"]
    K1[资料入库、分类与版本管理] --> K2[Wiki 文档、概念关系与检索]
  end

  subgraph VD["③ 生成视频（modules/video）"]
    V1[脚本与分镜] --> V2[生成镜头或剪辑已有素材] --> V3[配音、字幕、合成与质量检查]
  end

  A2 -- 下发采集任务 --> I1
  I2 -- 采集结果与执行状态 --> A2
  I2 -- 资料及来源 --> K1
  A2 -- 查询产品、素材与历史经验 --> K2
  K2 -- 返回资料与引用依据 --> A3
  A2 -- 下发制作任务及所需资料 --> V1
  V3 -- 返回成片、评分与问题 --> A3
  A3 -- 审核后的作品与复盘归档 --> K1
```

## 模块划分

### 后端业务模块（`apps/server/src/modules`）

| 编号 | 模块 | 目录 | 职责 | 用到的接入能力 |
| --- | --- | --- | --- | --- |
| ① | 情报中心 | `intel` | 采集行业/竞品/参考内容，清洗、去重、溯源标注 | `crawler` |
| ② | 知识库 | `knowledge` | 资料入库、分类、版本管理、Wiki、概念关系、检索 | `llm`（向量化/摘要） |
| ③ | 生成视频 | `video` | 脚本与分镜、镜头生成或剪辑、配音、字幕、合成、质检 | `llm`、`video-gen`、`tts`、`storage` |
| ④ | 任务编排 | `orchestration` | 需求拆解、任务调度与状态、重试与恢复、汇总与审核 | `agent` |

### 接入层（`apps/server/src/integrations`）

每种外部能力定义一个接口（port），具体厂商或服务以适配器（adapter）实现，业务模块只依赖接口。初期每个接口都提供 `mock` 适配器，保证在没有接入任何外部服务时平台也能跑通。

| 能力 | 用途 | 后续可接入 |
| --- | --- | --- |
| `agent` | 需求拆解、审核建议、智能调度 | Mastra 等 Agent 服务 |
| `llm` | 文本生成、摘要、向量化 | 各类大模型 API |
| `crawler` | 网页与平台内容采集 | 爬虫服务、搜索 API |
| `tts` | 配音 | TTS 服务 |
| `video-gen` | 镜头生成 | 视频生成模型 |
| `storage` | 媒体与附件存储 | 对象存储 |

### 前端（`apps/web`）

| 功能区 | 目录 | 内容 |
| --- | --- | --- |
| 任务与审核 | `features/tasks` | 提交需求、任务进度、审核与返工 |
| 情报 | `features/intel` | 采集任务、资料列表与来源 |
| 知识库 | `features/knowledge` | Wiki 浏览与编辑、检索、版本历史 |
| 视频 | `features/video` | 脚本分镜、成片预览、质检结果 |

### 共享包（`packages/shared`）

前后端共用的 Zod schema、类型和枚举（任务、资料、知识条目、视频作品、审核结论等），保证接口两端的数据定义只有一份。

## 典型流程

1. 用户在前端提交需求，编排模块拆解为采集、检索、制作等子任务（拆解能力可由 `agent` 接口提供）。
2. 编排模块下发采集任务；情报中心采集并清洗资料，写入知识库，执行状态回报给编排模块。
3. 编排模块从知识库查询产品信息、可用素材与历史经验，拿到带引用依据的资料。
4. 编排模块下发制作任务；视频模块完成脚本、镜头、后期与质检，返回成片、评分与问题。
5. 编排模块汇总结果，在前端审核台提交审核。不通过则带着问题重新调度返工；通过则把作品与复盘归档进知识库。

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
│           │   ├── orchestration/  # ④ 任务编排
│           │   ├── intel/          # ① 情报中心
│           │   ├── knowledge/      # ② 知识库
│           │   └── video/          # ③ 生成视频
│           ├── integrations/       # 外部能力接口与 mock 适配器
│           └── migrations/         # 数据库迁移
└── packages/
    └── shared/                     # 前后端共享的 Zod schema、类型与枚举
```

## 技术栈

| 层 | 选型 |
| --- | --- |
| 语言 | TypeScript（strict） |
| 运行时与工程 | Node.js 22+、pnpm 10 workspace（monorepo） |
| 前端 | React 19、Vite、React Router、TanStack Query、Ant Design |
| 后端 | NestJS 11、@nestjs/swagger（OpenAPI）、@nestjs/config、@nestjs/event-emitter、@nestjs/throttler |
| 数据库 | PostgreSQL 17 + pgvector（向量检索，HNSW 索引），TypeORM（迁移管理表结构） |
| 异步任务 | BullMQ + Redis（采集、视频制作；API 与 worker 可分开部署） |
| 数据校验 | Zod 4（`packages/shared` 中定义，前后端共用；后端通过 nestjs-zod 生成 DTO） |
| 测试 | 后端 Jest；前端与共享包 Vitest |
| 后续接入 | Mastra（Agent）、大模型、TTS、视频生成、爬虫、MinIO（对象存储）、FFmpeg |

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

所有外部能力默认使用 mock 适配器，不需要任何外部服务即可跑通完整闭环：提交需求 → 采集 → 入库 → 制作 → 审核（打回返工 / 通过归档）。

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

已完成工程骨架与 mock 闭环：四个业务模块、六个接入接口（均为 mock 适配器）、数据库迁移、前端任务 / 情报 / 知识库页面。下一步是接入真实的 Agent（Mastra）、大模型与爬虫适配器，以及用户与 API Key 鉴权。

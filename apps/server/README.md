# @knowframe/server — NestJS 后端

提供 `/api/v1` REST API 和 OpenAPI 文档（`/api/docs`），承载全部业务逻辑。11 项外部能力（Agent、bot 校验、大模型、TTS、视频生成、视频下载、媒体探测、爬虫、存储、发布、Wiki）通过 `src/integrations` 中的接口接入；除付费镜头生成 `video-gen` 未配置时禁用、`media-probe` 默认使用 `ffprobe` 外，其余接口未配置外部服务时默认使用确定性的 mock 适配器。

长片生产按任务选择 1–3 路并发，每个工作空间的执行器约束仍然生效。自动剪辑复用原任务编号。Windows 安装中文语音包后可在 API 与 worker 配置 `TTS_PROVIDER=sapi`，默认 mock 不输出旁白。详见 [视频模块](./src/modules/video/README.md)。

## 结构

| 目录 | 说明 |
| --- | --- |
| `src/main.ts` / `src/app.module.ts` | API 进程：HTTP、Swagger、全局校验管道、响应拦截器、异常过滤器、限流、中间件 |
| `src/worker.ts` / `src/worker.module.ts` | worker 进程：只消费队列，不启动 HTTP |
| `src/workers.module.ts` | 汇总各模块的队列处理器 |
| `src/common` | `exceptions`、`filters`、`interceptors`、`middlewares`、`dtos`，以及 `modules/infra`（配置、TypeORM、BullMQ、事件）与 `modules/health` |
| `src/configs` | 环境变量 Zod 校验、TypeORM 选项与 CLI 数据源、队列默认策略、Swagger |
| `src/modules/intel` | ① 情报中心：热点资讯采集（清洗、去重、溯源标注）、行业采集配置与爆款内容采集、用户画像推断、爆款规律总结、按配置定时采集 |
| `src/modules/knowledge` | ② 知识库：入库审批、入库、版本、语义检索、知识图谱 |
| `src/modules/video` | ③ 生成视频：按限界上下文组合 `analysis`（视频分析）、`studio`（脚本、素材、分镜、双审、镜头与合成）与 `publish`（成片发布与数据同步）子模块 |
| `src/modules/home` | ④ 首页：运营数据看板、后台任务动态、爆款自动拆解派发与 L1/L2 风险分级多会话 Agent 助手 |
| `src/modules/enterprise` | ⑤ 企业画像：Agent 阅读官网生成画像、人工编辑、提交入库候选与生成采集配置建议 |
| `src/modules/asset` | ⑥ 素材库与角色卡：图片素材与授权背景音乐管理、角色卡与角色设定图生成 |
| [`src/modules/agent-trace`](./src/modules/agent-trace/README.md) | ⑦ 调用记录：企业内的 Agent 调用记录与归因只读查询；API 和 worker 使用 `src/common/agent-trace` 记录执行尝试及业务反馈 |
| `src/integrations` | 11 项外部能力接口与适配器 |
| `src/migrations` | TypeORM 迁移（含 pgvector 扩展与 HNSW 索引） |

## 模块依赖

```text
home ──► intel ──► enterprise ──► knowledge
 │         └────────────────────────▲
 └─────► video ──► enterprise       │
           ├───► asset              │
           └────────────────────────┘
（agent-trace、asset、knowledge 不依赖任何其他业务模块）
```

模块间只允许单向使用对方 Nest Module `exports` 的服务与公开领域事件（`*.events.ts`），禁止跨模块引用实体或使用 `forwardRef`。详见 `AGENTS.md` 第 4 节。

## 运行

```bash
cp .env.example .env         # 变量说明见 src/configs/env.config.ts
pnpm migration:run           # 执行迁移
pnpm dev                     # 仅 API 开发模式（API_RUN_WORKERS 为 true 时进程内同时消费队列）
pnpm build && pnpm start     # 生产模式 API
pnpm start:worker            # 单独的 worker 进程（API 需设置 API_RUN_WORKERS=false）
pnpm test                    # Jest 单元测试
```

修改实体后生成迁移：`pnpm migration:generate src/migrations/<名称>`，生成后人工检查。

开发服务通过 `tsconfig.dev.json` 编译到 `.dev/dist`，生产构建仍输出到 `dist`。两者的增量编译缓存也各自独立，运行 `pnpm build` 不会清掉开发服务的入口文件。启动开发后端请在仓库根目录使用 `pnpm dev`，避免直接以默认配置运行 `nest start --watch`；同一工作区只启动一组开发服务。

## 企业工作空间

`common/workspace/` 统一处理访问密钥、企业目录、HTTP 上下文、TypeORM 视图和队列归属。`GET /api/v1/workspaces` 返回允许访问的企业，业务接口使用 `X-Workspace-Id`。生产或网络访问前请配置 `WORKSPACE_ACCESS_KEYS`。

API 与 worker 使用 `kf_workspace` 的可更新视图，迁移 CLI 使用 `public`。新增业务表、增减列或调整视图依赖时，需在同一迁移中维护工作空间视图与写入约束。请参阅[部署、历史数据处理与测试说明](../../docs/enterprise-workspaces.md)。

## 统一响应

- 成功：`{ code: 200, msg, data, requestId }`
- 失败：`{ code, errorCode, msg, data: null, details?, requestId, timestamp, path }`，`errorCode` 见 `@knowframe/shared` 的 `ErrorCode`。

## 独立开发进程

在仓库根目录运行 `pnpm dev` 时，API（`API_RUN_WORKERS=false`，热重载）与 worker（`dev:worker`，读取源码、无热重载）分进程启动，改代码只重启 API，不会中断进行中的队列任务。也可以分别启动 `pnpm dev:api` 和 `pnpm dev:worker`；`pnpm dev:inline` 保留旧的单进程模式。镜头生成恢复策略见 [video](src/modules/video/README.md)。

## 长视频

长片按章编写、分批审核和合成。企业单次新增生成秒数、镜头队列并发和合成批次可在 .env 配置，见 [视频模块](./src/modules/video/README.md#长片生产)。

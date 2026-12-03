# @knowframe/server — NestJS 后端

提供 `/api/v1` REST API 和 OpenAPI 文档（`/api/docs`），承载全部业务逻辑。外部能力（Agent、大模型、TTS、视频生成、爬虫、存储）通过 `src/integrations` 中的接口接入，默认全部使用 mock 适配器。

## 结构

| 目录 | 说明 |
| --- | --- |
| `src/main.ts` / `src/app.module.ts` | API 进程：HTTP、Swagger、全局校验管道、响应拦截器、异常过滤器、限流、中间件 |
| `src/worker.ts` / `src/worker.module.ts` | worker 进程：只消费队列，不启动 HTTP |
| `src/workers.module.ts` | 汇总各模块的队列处理器 |
| `src/common` | `exceptions`、`filters`、`interceptors`、`middlewares`、`dtos`，以及 `modules/infra`（配置、TypeORM、BullMQ、事件）与 `modules/health` |
| `src/configs` | 环境变量 Zod 校验、TypeORM 选项与 CLI 数据源、队列默认策略、Swagger |
| `src/modules/orchestration` | ④ 任务编排：需求拆解、状态机调度、审核与返工 |
| `src/modules/intel` | ① 情报中心：采集、清洗、去重、溯源标注 |
| `src/modules/knowledge` | ② 知识库：入库、版本、语义检索 |
| `src/modules/video` | ③ 生成视频：脚本分镜、镜头、配音、字幕、合成、质检 |
| `src/integrations` | 外部能力接口与适配器 |
| `src/migrations` | TypeORM 迁移（含 pgvector 扩展与 HNSW 索引） |

## 模块依赖

```text
orchestration ──► intel ──► knowledge
      │                        ▲
      ├────────────────────────┘
      └──► video
```

反方向的结果回传通过领域事件完成，不反向 import。详见 `AGENTS.md` 第 4 节。

## 运行

```bash
cp .env.example .env         # 变量说明见 src/configs/env.config.ts
pnpm migration:run           # 执行迁移
pnpm dev                     # 开发模式（默认 API 进程内同时消费队列）
pnpm build && pnpm start     # 生产模式 API
pnpm start:worker            # 单独的 worker 进程（API 需设置 API_RUN_WORKERS=false）
pnpm test                    # Jest 单元测试
```

修改实体后生成迁移：`pnpm migration:generate src/migrations/<名称>`，生成后人工检查。

## 统一响应

- 成功：`{ code: 200, msg, data, requestId }`
- 失败：`{ code, errorCode, msg, data: null, details?, requestId, timestamp, path }`，`errorCode` 见 `@knowframe/shared` 的 `ErrorCode`。

# knowledge — ② 知识库

资料与经验的存储、版本管理和检索，是整个闭环的“记忆”。外部资料（情报采集、视频分析）不直接入库，而是先成为**入库候选**，经 Agent 评估、人工审批通过后才写入知识库。

## 结构

| 位置 | 职责 |
| --- | --- |
| `ingest/knowledge-ingest.service.ts` | 入库（对外导出）：审批通过的候选按候选的 `sourceKey`（如 `intel:<内容哈希>`）幂等写入，生成向量与版本；归档作品 `archiveWork` 按 `task:<任务 id>` 写入（当前没有调用方，保留） |
| `candidates/knowledge-candidate.service.ts` | 候选提交（对外导出）：按 `sourceKey` 去重，已入库的内容不再提交；新候选为 `assessing` 并下发评估任务；同时导出 `sourceKeyOfIntel` 供提交方生成幂等键 |
| `candidates/knowledge-assess-prompt.ts` | 纯函数：组织交给 Agent 的入库评估要求（来源、标题、地址、截断后的正文、bot 评分表、评估标准：事实准确且出处可追溯、对短视频制作有用、不是重复 / 广告 / 垃圾内容、时效性） |
| `candidates/knowledge-candidate-assess.service.ts` | 评估任务（只在 worker 中提供）：Agent 评估 → 规范化校验 → 条件更新为 `pending` |
| `candidates/knowledge-candidate-review.service.ts` | 入库审批：列表、统计、详情、人工审批（行锁内入库）、重新评估 |
| `knowledge-candidates.controller.ts` | 入库审批接口（Swagger 标签“入库审批”） |
| `search/knowledge-search.service.ts` | 语义检索（对外导出）：pgvector 余弦距离 + HNSW 索引，只检索各条目的当前版本（可按条目类型 `kinds` 限定），结果附引用依据；另提供 `findPlacementPersona` / `findTrendSummary`，按行业采集配置、版位、市场与语言挑选最匹配的已审批版位画像（`persona`）与最新爆款规律总结（`trend`），供视频脚本使用（同行业优先，其次通用，不取其他行业的） |
| `wiki/knowledge-wiki-publish.service.ts` | Wiki 发布：把审核通过的作品与复盘写成 Markdown 页面，路径 `<WIKI_ARCHIVE_PATH_PREFIX>/<任务 id>`，重复发布更新同一页面（当前没有调用方，保留） |
| `wiki/knowledge-wiki.service.ts` | 下发 Wiki 发布队列任务 `dispatchPublish`（当前没有调用方，保留） |
| `knowledge.processor.ts` | `knowledge` 队列处理器：Wiki 发布、候选评估（只在 worker 中注册） |
| `knowledge.service.ts` | 条目列表与版本历史查询 |
| `overview/knowledge-overview.ts`、`overview/knowledge-overview.service.ts` | 首页概览（对外导出 `KnowledgeOverviewService`）：知识条目与待审批数量，待审批与评估失败事项，最近审批结论动态与近 7 天入库版本趋势 |
| `entities/` | `knowledge_entries`（条目）、`knowledge_versions`（版本 + `vector(1536)` 向量）、`knowledge_candidates`（入库候选，`source_key` 唯一） |

## 依赖

- 业务模块：无。
- 接入能力：`llm`（向量化）、`wiki`（页面发布）、`agent`（入库评估）。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/knowledge-entries` | 条目列表（`kind`、分页） |
| GET | `/api/v1/knowledge-entries/:id/versions` | 版本历史 |
| POST | `/api/v1/knowledge/search` | 语义检索（`query`、`topK`、可选 `kinds`），返回片段、相似度与引用依据 |
| GET | `/api/v1/knowledge-candidates` | 入库候选列表（`status`、`source`、分页）；`status=pending` 按提交先后排列，其他按创建时间倒序 |
| GET | `/api/v1/knowledge-candidates/stats` | 各状态的候选数量 |
| GET | `/api/v1/knowledge-candidates/:id` | 候选详情（含 Agent 评估、bot 评分表与审批记录） |
| POST | `/api/v1/knowledge-candidates/:id/decision` | 人工审批（`decision`、`note`、`decidedBy`），返回 200 与候选 |
| POST | `/api/v1/knowledge-candidates/:id/assessments` | 重新评估，返回 202 与候选 |

## 入库审批

```text
assessing ─┬─► pending ─┬─► approved（写入知识库，记录 entryId）
           │            └─► rejected
           └─► failed ─► assessing（重新评估，assessAttempt + 1）
```

- 提交：情报（采集批次校验后的资料、推断完成的用户画像 `audience-persona:<画像 id>`、爆款规律总结 `intel-social-summary:<批次 id>-<轮次>`）与视频分析调用 `KnowledgeCandidateService.submit`；同一 `sourceKey` 只有一个候选，已在知识库中的内容不再提交。
- 评估：任务 `candidate-assess`，`jobId = <候选 id>-assess-<assessAttempt>`，Agent 幂等键与 jobId 相同，超时 `KNOWLEDGE_ASSESS_TIMEOUT_MS`。只处理状态为 `assessing` 且轮次一致的候选；失败交给队列重试，重试耗尽或不可重试时标记 `failed` 并记录 `assessError`。
- 自动入库：评估进入 `pending` 后，当 `KNOWLEDGE_AUTO_APPROVE_ENABLED=true` 且 Agent 评估分与 bot 校验评分表分**均严格大于** `KNOWLEDGE_AUTO_APPROVE_MIN_SCORE`（默认 `90`）时，自动调用审批入库（`decidedBy = 'auto-policy'`）；缺少 bot 评分表、未达阈值或自动入库异常时保留在 `pending` 等待人工审批。
- 审批：只能审批 `pending` 候选。通过时在行锁内按候选的 `sourceKey` 写入知识库（标题优先使用 Agent 建议的标题，元数据合并候选的溯源信息、`candidateId`、评估结果与评分表摘要），再记录审批结果；驳回只记录结果。重复提交相同结论幂等返回，结论相反或候选不在 `pending` 时返回 409（`INVALID_STATE`）。
- 重新评估：只允许 `failed`，或 `assessing` 但队列中已没有当前轮次任务（中断）的候选；评估中返回 409。

## Wiki 发布与作品归档

- 原先由任务编排在审核通过后调用，任务编排下线后**当前没有调用方**，代码保留供后续接入。
- 发布：`KnowledgeWikiService.dispatchPublish` 下发发布任务，`jobId = <taskId>-wiki-publish`，把作品与复盘写成 Wiki 页面。发布失败由队列重试，不影响归档结果；`WIKI_PUBLISH_ENABLED=false` 时跳过。
- 归档：`KnowledgeIngestService.archiveWork` 按 `task:<任务 id>` 把作品与复盘写入知识库（`kind = work`）。
- Wiki 页面同步入库已移除。

## 接入真实向量模型

当前 `LLM_PROVIDER` 只有 `mock`：向量由字符二元组哈希生成，只能验证检索链路，语义效果有限。接入真实向量模型（如 OpenAI `text-embedding-3-small`、通义 / 智谱等兼容接口）的步骤：

1. 在 `integrations/llm/adapters/` 下新建适配器（例如 `openai.adapter.ts`），实现 `LlmPort.embed`：按 `texts` 批量请求向量接口，返回与 `texts` 一一对应、长度为 `dimensions` 的向量；单位化后再返回（检索使用余弦距离）。超时、错误转换为 `IntegrationError`（429/5xx 可重试），返回结果用 Zod 校验。`generateText` 当前没有调用方，可先抛出不可重试错误或一并实现。
2. 在 `configs/env.config.ts` 的 `LLM_PROVIDER` 可选值中加入新服务名，并声明所需变量（接口地址、API Key、模型名、超时）；在 `llm.module.ts` 的 switch 中注册；同步更新 `.env.example` 与 `integrations/README.md`。
3. 向量维度固定为 `knowledge.constants.ts` 中的 `EMBEDDING_DIMENSIONS = 1536`，与 `knowledge_versions.embedding` 列 `vector(1536)` 一致，入库时维度不符会直接报错。优先选择支持 1536 维输出的模型（或通过 `dimensions` 参数截断）；若必须换维度，需同时修改该常量并写迁移修改向量列类型、重建 HNSW 索引 `IDX_knowledge_versions_embedding_hnsw`。
4. 已入库的版本是用 mock 生成的向量，与新模型的向量不可比较，切换后需要重新向量化：对每个 `knowledge_versions` 的 `content` 重新调用 `embed` 并更新 `embedding`（目前没有现成的批处理入口，需要写一次性脚本）。不重新向量化时，旧条目的检索结果没有意义。
5. 检索条数仍由请求的 `topK`（默认 5，最多 20）与视频脚本的 `VIDEO_SCRIPT_KNOWLEDGE_TOP_K` 控制，接入后可按实际效果调整。

## 规划

分类与标签（`catalog/`）、概念关系（`graph/`）在后续迭代加入。更新条目时新增版本、移动 `current_version`，不覆盖历史版本。

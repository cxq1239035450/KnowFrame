# knowledge — ② 知识库

知识库按企业存储资料与经验、维护版本并提供检索。外部资料（情报采集、视频分析）不直接入库，而是先成为**入库候选**，经 Agent 评估、人工审批通过后才写入知识库。

## Agent 调用反馈

审批事务提交后，按候选 ID 和实际评估轮次关联 `assessKnowledgeCandidate`，区分人工通过、驳回和自动审批通过。反馈仅附候选 ID，不包含姓名、审批备注与正文。重复处理同一决定或事务回滚均不新增反馈。

热点资讯候选还需有确定的原批次 ID 和 Agent 采集标记，才将结果同时关联到原 `collectIntel` 调用。爬虫、采集方式缺失或其他来源不推断采集归属。反馈不改变入库规则。

## 结构

| 位置                                                                       | 职责                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ingest/knowledge-ingest.service.ts`                                       | 入库（对外导出）：`embedCandidate` 在事务外为候选生成向量，`ingestCandidate` 在调用方传入的事务内按候选的 `sourceKey`（如 `intel:<内容哈希>`）幂等写入条目与版本（不开启新事务、不调用外部服务，幂等键冲突用忽略冲突的插入处理）；归档作品 `archiveWork` 按 `task:<任务 id>` 写入（当前没有调用方，保留）                                  |
| `candidates/knowledge-candidate.service.ts`                                | 候选提交（对外导出）：按企业和 `sourceKey` 去重，本企业已入库的内容不再提交；新候选为 `assessing` 并下发评估任务；同时导出 `sourceKeyOfIntel` 供提交方生成幂等键                                                                                                                                                                                       |
| `candidates/knowledge-assess-prompt.ts`                                    | 纯函数：组织交给 Agent 的入库评估要求（来源、标题、地址、截断后的正文、bot 评分表、评估标准：事实准确且出处可追溯、对短视频制作有用、不是重复 / 广告 / 垃圾内容、时效性）                                                                                                                                                                  |
| `candidates/knowledge-candidate-assess.service.ts`                         | 评估任务（只在 worker 中提供）：Agent 评估 → 规范化校验 → 条件更新为 `pending`                                                                                                                                                                                                                                                             |
| `candidates/knowledge-candidate-review.service.ts`                         | 入库审批：列表、统计、详情、人工审批（事务外生成向量，单个事务内加锁入库并更新状态）、重新评估                                                                                                                                                                                                                                             |
| `knowledge-candidates.controller.ts`                                       | 入库审批接口（Swagger 标签“入库审批”）                                                                                                                                                                                                                                                                                                     |
| `search/knowledge-search.service.ts`                                       | 语义检索（对外导出）：pgvector 余弦距离 + HNSW 索引，只检索各条目的当前版本（可按条目类型 `kinds` 限定），结果附引用依据；另提供 `findPlacementPersona` / `findTrendSummary`，按行业采集配置、版位、市场与语言挑选最匹配的已审批版位画像（`persona`）与最新爆款规律总结（`trend`），供视频脚本使用（本企业内优先同行业，其次未关联行业，排除其他行业）；`findReviewLessons` 读取本企业已审批的审核经验（`review-lesson`，当前版本，最近入库的在前），规则取正文“规则：”一行，供视频写脚本与生成前审核 |
| `wiki/knowledge-wiki-publish.service.ts`                                   | Wiki 发布：把审核通过的作品与复盘写成 Markdown 页面，路径 `<WIKI_ARCHIVE_PATH_PREFIX>/<任务 id>`，重复发布更新同一页面（当前没有调用方，保留）                                                                                                                                                                                             |
| `wiki/knowledge-wiki.service.ts`                                           | 下发 Wiki 发布队列任务 `dispatchPublish`（当前没有调用方，保留）                                                                                                                                                                                                                                                                           |
| `knowledge.processor.ts`                                                   | `knowledge` 队列处理器：Wiki 发布、候选评估（只在 worker 中注册）                                                                                                                                                                                                                                                                          |
| `knowledge.service.ts`、`knowledge-profile-scope.ts`                       | 仅查询当前企业的条目列表、知识图谱与版本历史                                                                                                                                                                                                                                                                                         |
| `overview/knowledge-overview.ts`、`overview/knowledge-overview.service.ts` | 首页概览（对外导出 `KnowledgeOverviewService`）：知识条目与待审批数量，待审批与评估失败事项，最近审批结论动态与近 7 天入库版本趋势；`overview/knowledge-task-activities.ts` 把评估中 / 评估完成 / 评估失败的候选映射为后台任务动态（已审批的不算）                                                                                         |
| `entities/`                                                                | `knowledge_entries`（条目）、`knowledge_versions`（版本 + `vector(1536)` 向量）、`knowledge_candidates`（入库候选，`source_key` 在企业内唯一）；条目与候选带归属企业 `profile_id`                                                                                                                                                                  |

## 依赖

- 业务模块：无。
- 接入能力：`llm`（向量化）、`wiki`（页面发布）、`agent`（入库评估）。

## 接口

| 方法 | 路径                                           | 说明                                                                                                       |
| ---- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| GET  | `/api/v1/knowledge-entries`                    | 当前企业条目列表（`kind`、`profileId`、分页）                                            |
| GET  | `/api/v1/knowledge-graph` | 知识图谱（可选 `kind`、`profileId`、`keyword`），返回匹配条目总数和最近更新的 160 个节点 |
| GET  | `/api/v1/knowledge-entries/:id/versions`       | 版本历史                                                                                                   |
| POST | `/api/v1/knowledge/search`                     | 语义检索（`query`、`topK`、可选 `kinds`、`profileId`），返回片段、相似度与引用依据                         |
| GET  | `/api/v1/knowledge-candidates`                 | 入库候选列表（`status`、`source`、`profileId`、分页）；`status=pending` 按提交先后排列，其他按创建时间倒序 |
| GET  | `/api/v1/knowledge-candidates/stats`           | 各状态的候选数量                                                                                           |
| GET  | `/api/v1/knowledge-candidates/:id`             | 候选详情（含 Agent 评估、bot 评分表与审批记录）                                                            |
| POST | `/api/v1/knowledge-candidates/:id/decision`    | 审批当前企业的候选（`decision`、`note`、`decidedBy`），返回 200 与候选            |
| POST | `/api/v1/knowledge-candidates/:id/assessments` | 重新评估，返回 202 与候选                                                                                  |

## 知识图谱

- 图谱只读取当前企业已入库的条目。标题支持大小写不敏感的子串搜索，最多 100 个字符，百分号、下划线和反斜杠按字面匹配。
- `total` 是全部匹配条目数。按更新时间倒序取至多 160 条，在一次批量查询中按各自的 `currentVersion` 读取来源和元数据。响应不包含正文、向量和原始元数据。
- `relatedIds` 从当前版本的 `metadata.citations[].entryId` 读取，方向为引用方指向被引方。移除重复、自引用、无效 ID 和视图外目标。没有显式引用时返回空数组。相同分类、企业或域名只作为分组依据。查阅实际引用版本与来源可打开对应条目的版本历史。
- 作品归档会写入上述引用。新审批的资料可能没有引用字段。图谱查询无需额外调用向量模型，也不新增或修改知识记录。

## 入库审批

```text
assessing ─┬─► pending ─┬─► approved（写入知识库，记录 entryId）
           │            └─► rejected
           └─► failed ─► assessing（重新评估，assessAttempt + 1）
```

- 提交：情报（采集批次校验后的资料、推断完成的用户画像 `audience-persona:<画像 id>`、爆款规律总结 `intel-social-summary:<批次 id>-<轮次>`）、企业画像（每个内容版本一个候选 `enterprise-profile:<画像 id>-<版本>`，`kind = enterprise`，槽位键 `enterprise:<画像 id>` 让各版本写入同一条目）、视频分析与审核经验（视频模块从生成前审核问题中归纳的写稿经验，来源 `video-review`，类型 `review-lesson`，`video-review-lesson:<整理记录 id>-<序号>`）调用 `KnowledgeCandidateService.submit`；当前企业内每个 `sourceKey` 只产生一个候选，已在本企业入库的内容不再提交。
- 评估：任务 `candidate-assess`，`jobId = <候选 id>-assess-<assessAttempt>`，Agent 幂等键与 jobId 相同，超时 `KNOWLEDGE_ASSESS_TIMEOUT_MS`。只处理状态为 `assessing` 且轮次一致的候选；失败交给队列重试，重试耗尽或不可重试时标记 `failed` 并记录 `assessError`。
- 自动入库（默认关闭，需显式开启）：`KNOWLEDGE_AUTO_APPROVE_ENABLED` 默认 `false`，所有候选都等待人工审批；设为 `true` 后，评估进入 `pending` 且 Agent 评估分与 bot 校验评分表分**均严格大于** `KNOWLEDGE_AUTO_APPROVE_MIN_SCORE`（默认 `90`）时，自动调用审批入库（`decidedBy = 'auto-policy'`）；缺少 bot 评分表、未达阈值或自动入库异常时保留在 `pending` 等待人工审批。
- 审批：只能审批 `pending` 候选，没有归属企业的候选不能通过（见“企业归属”）。通过时先在事务与行锁之外调用 `llm.embed` 生成向量（外部调用可能耗时较长，不能占用行锁），再在**同一个事务**内：对候选加行锁并复核状态 → 确认待写的标题与正文与生成向量时一致（不一致返回 409，需刷新重试）→ 按候选的 `sourceKey` 写入条目与版本（标题优先使用 Agent 建议的标题，元数据合并候选的溯源信息、`candidateId`、评估结果与评分表摘要；槽位候选在条目行锁内分配版本号）→ 记录审批结果。任一步失败整体回滚，候选保持 `pending`，不会出现已入库但未审批或已审批但未入库；驳回只记录结果。重复提交相同结论幂等返回，结论相反或候选不在 `pending` 时返回 409（`INVALID_STATE`）。
- 重新评估：只允许 `failed`，或 `assessing` 但队列中已没有当前轮次任务（中断）的候选；评估中返回 409。

## 企业归属

条目和入库候选的 `profile_id` 对应当前工作空间。知识版本随条目归属同一企业。`knowledge` 通过工作空间上下文校验归属，无须依赖 `enterprise` 模块。

- **提交**　情报资料、用户画像、爆款规律总结和视频分析沿用来源任务的企业。企业画像候选归属画像本身。若 `SubmitKnowledgeCandidateInput.profileId` 与当前企业不一致，整批提交都会被拒绝。
- **审批**　评估任务携带 `workspaceId`，自动审批和人工审批都沿用候选归属。审批时不能补填或改写企业。通过后，条目和新增版本仍归属该企业。相同 `sourceKey` 或 `slotKey` 在不同企业独立去重和管理版本。
- **查询**　条目、图谱、版本、候选、统计和语义检索均限定在当前企业。可选的 `profileId` 只用于核对当前企业，省略时范围不变。脚本检索版位画像和爆款规律也遵循这一限制：检索 SQL 始终带 `e.profile_id = 当前企业` 条件，不存在“未归属即共享”的回退；既没有工作空间上下文也没有指定企业时直接返回空结果，不调用向量服务。行业匹配中的“通用”仅指本企业内没有关联行业配置的资料。
- **历史数据**　旧迁移 `1797700000000-KnowledgeProfileOwnership` 曾根据内容中的“阀”或 `valve` 及特定官网域名回填部分资料的归属。迁移 `1797900000000-EnterpriseWorkspaces` 保留已写入的企业 ID，旧库上线前应复核这批资料的实际来源。旧库只有一家企业时，由该企业承接原先未归属的知识记录。多个企业并存时，无法确定归属的记录保留在数据库中，对各工作空间均不可见。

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

后续可增加分类与标签维护、人工标注概念关系。更新条目时新增版本、移动 `current_version`，不覆盖历史版本。

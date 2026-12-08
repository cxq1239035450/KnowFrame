# home — ④ 首页

首页把各业务模块的重点数据汇总为**数据看板**（含全站 **Bot 评分表硬规则健康度**与**待审候选双审一致性分布**），并提供与 **智能运营与双审助手 Agent** 的多会话对话。回答由后端控制的**多步工具循环**完成：Agent 每一步可以请求调用首页提供的 24 个工具，后端用 Zod 校验参数后按风险分级处理（只读自动执行、L1 在用户明确指令下直接执行、L2 只登记待确认单），把结果回传给 Agent 继续推理，单次回答最多 4 步。L2 待确认单由用户点击卡片或下一句回复“确认执行”后才执行。

## 结构

| 位置 | 职责 |
| --- | --- |
| `dashboard/dashboard.service.ts` | 按用户时区计算近 7 天日期范围，并行读取 `IntelOverviewService`、`KnowledgeOverviewService`、`VideoOverviewService` 的概览并合并；同时组装供助手使用的只读操作快照 |
| `dashboard/merge-overviews.ts` | 纯函数：核心数字与趋势按模块顺序拼接，待处理事项按紧急程度（error → warning → info）排序，最近动态按时间倒序截取，Bot 评分表健康度与入库双审一致性计数按模块累加 |
| `dashboard/dashboard.controller.ts` | 看板接口 |
| `assistant/assistant.service.ts` | 会话列表、详情、新建、删除，发送消息（写入用户消息与 `running` 的回答占位后投递队列）、重新回答（清空上一轮的工具轨迹），确认或取消 L2 待确认单，以及记录旧消息建议操作的执行状态 |
| `assistant/assistant-reply.service.ts` | 回答任务（只在 worker 中提供）：用户整句回复“确认执行”/“取消”且上一条回答有待确认单时直接处理这些单（引擎记为 `tool-confirm`，不调用模型）；否则并行读取看板、操作快照与知识库检索结果，按 `ASSISTANT_DRIVER` 运行工具循环，每步保存工具轨迹，最后条件回写 |
| `assistant/assistant-tool-loop.ts` | 多步工具循环：`agent` 驱动（`AGENT_PORT.answerAssistant` 结构化输出，每步返回 `{ reply, toolCalls, actions }`）与 `llm` 驱动（`LLM_PORT.chatWithTools` 原生 Function Calling）；每步只读工具并行、L1 依次、L2 最后登记；最多 `ASSISTANT_MAX_TOOL_STEPS`（4）步、`ASSISTANT_MAX_TOOL_CALLS`（16）个调用，用完后要求直接回答 |
| `assistant/assistant-tool-confirm.service.ts` | 确认 / 取消待确认单：基于 `tool_calls_revision` 的乐观锁先把单认领为 `confirmed` 再执行，并发确认只执行一次；解析“确认执行”/“取消”指令 |
| `assistant/assistant-prompt.ts` | 纯函数：业务上下文（分级规则、功能页、当前时间、看板、双审健康度、操作快照、带 `[K1]` 编号的知识库资料、待确认单、对话历史）、agent 驱动每一步的提示词与严格结构化输出 JSON Schema |
| `assistant/assistant-normalize.ts` | 纯函数：解析 agent 驱动每一步的输出、校验回答正文；新回答的 `actions` 只保留跳转建议 |
| `tools/home-tool.registry.ts` | 工具注册表：生成提供给模型的工具定义（入参 JSON Schema 由 shared 的 Zod schema 生成）、校验参数并按分级调用、执行已确认的 L2 单；业务异常转换为给模型看的错误与 `failed` 记录 |
| `tools/intel.tools.ts`、`knowledge.tools.ts`、`video.tools.ts` | 各业务模块的工具实现，只调用对方模块导出的服务；L2 工具的预检（目标状态、风险提示） |
| `tools/tool-result.ts` | 工具结果压缩与序列化（回传给模型的结果不超过 `ASSISTANT_TOOL_RESULT_MAX_CHARS`） |
| `assistant/assistant.mapper.ts` | 实体 → shared 中的会话与消息结构（含 `running`、`interrupted`、`toolCalls`） |
| `assistant/assistant.jobs.ts` | 任务数据与确定性 jobId `<messageId>-reply-<attempt>`；每一步 Agent 调用的幂等键为 `<jobId>-step-<步数>` |
| `assistant/assistant.processor.ts` | `assistant` 队列处理器（并发 2），只在 `home-worker.module.ts` 中注册 |
| `assistant/*.controller.ts` | 会话与消息接口，只做参数接收与返回 |
| `entities/` | `assistant_conversations`（会话，标题取第一条消息）、`assistant_messages`（消息，含用户时区 `time_zone`、回答轮次 `attempt`、跳转建议与旧版建议操作 `actions`、工具轨迹与待确认单 `tool_calls`、乐观锁版本 `tool_calls_revision`） |

## 依赖

- 业务模块（只使用对方导出的服务）：
  - `intel`：`IntelOverviewService`（看板）；工具使用 `IntelTopicService`、`IntelService`、`SocialVideoService`、`AudiencePersonaService`、`IntelCollectionService`。
  - `knowledge`：`KnowledgeOverviewService`（看板）、`KnowledgeSearchService`；工具使用 `KnowledgeCandidateReviewService`（审批只经过 L2 待确认单，`decidedBy = home-assistant`）。
  - `video`：`VideoOverviewService`（看板）；工具使用 `VideoGenerationService`、`VideoPublicationService`。
- 首页不对外导出服务。
- 接入能力：`agent`（`answerAssistant`，能力 `assistant-chat`，`ASSISTANT_DRIVER=agent`）、`llm`（`chatWithTools`，`ASSISTANT_DRIVER=llm`）。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/dashboard?timeZone=` | 首页看板：核心数字、待处理事项、最近动态、近 7 天趋势、Bot 评分表健康度与入库双审一致性统计；`timeZone` 为 IANA 时区（默认 UTC） |
| GET | `/api/v1/assistant-conversations` | 会话列表（分页），按最近一条消息的时间倒序 |
| POST | `/api/v1/assistant-conversations` | 新建会话并发送第一条消息（`content`、`timeZone`），返回 202 与会话详情 |
| GET | `/api/v1/assistant-conversations/:id` | 会话详情，消息按时间升序；回答进行中时 `toolCalls` 包含已完成步骤的轨迹 |
| DELETE | `/api/v1/assistant-conversations/:id` | 删除会话及其中的消息 |
| POST | `/api/v1/assistant-conversations/:id/messages` | 在会话中发送消息，返回 202；上一条回答仍在执行时返回 409 |
| POST | `/api/v1/assistant-messages/:id/retries` | 重新回答（只限会话中最后一条失败或中断的回答），返回 202 |
| POST | `/api/v1/assistant-messages/:id/tool-calls/:toolCallId/confirm` | 确认执行或取消一张 L2 待确认单（`{ decision: confirm \| cancel }`），返回会话详情；重复确认已确认的单、重复取消已取消的单幂等返回；已确认的单不能取消、已取消的单不能执行（409）；执行失败的单可以再次确认 |
| PATCH | `/api/v1/assistant-messages/:id/actions/:actionIndex` | 旧消息兼容：记录用户确认执行某条建议操作后的状态（`succeeded` / `failed`）与结果摘要。新回答不再产生可执行建议操作 |

客户端在会话中有 `status = running` 且 `interrupted = false` 的回答时轮询会话详情。

## 工具与风险分级

工具名、分级、所属功能页与中文名称定义在 `@knowframe/shared`（`AssistantToolName`、`ASSISTANT_TOOL_TIERS`、`ASSISTANT_TOOL_SECTIONS`、`ASSISTANT_TOOL_LABELS`），入参 schema 在 `assistant-tool.schema.ts`。

| 分级 | 工具 | 处理方式 |
| --- | --- | --- |
| read（12 个） | `list_intel_topics`、`list_intel_items`、`list_social_videos`、`get_social_video`、`list_audience_personas`、`get_intel_collection`、`search_knowledge`、`list_knowledge_candidates`、`get_knowledge_candidate`、`list_video_generations`、`get_video_generation`、`get_publication_stats` | 自动执行，同一步内并行 |
| L1（9 个） | `upsert_intel_topic`、`start_news_collection`、`start_social_collection`、`retry_intel_task`、`regenerate_persona`、`retry_candidate_assess`、`create_video_script`、`revise_video_script`、`update_publish_copy` | 用户明确要求时直接执行（同一步内依次执行），结果记为 `executed` |
| L2（3 个） | `decide_knowledge_candidate`、`render_video_generation`、`publish_video_render` | 只做预检并登记为 `pending-confirmation` 待确认单，附风险提示（双审分歧或评分表异常、脚本未通过 Bot 校验、对外发布不可撤回）；用户确认后才执行 |

- 参数先用 shared 中的工具入参 schema 校验，执行时再由各业务服务按自己的请求 schema 校验；校验失败或业务异常记为 `failed`，错误回传给模型。
- 工具调用 id 为确定性的 `<messageId>-step-<步数>-<序号>`。
- 新回答的 `actions` 只保留 `navigate` 跳转建议；采集、审批、脚本等操作一律走工具调用。旧消息中的 L1/L2 建议操作卡片仍可在前端确认执行。

### 双审监督

- **Bot 评分表硬规则体检**（`@knowframe/shared` `auditScorecard`）：零 Token 检查评分表是否存在结论与分数矛盾、高严重度问题仍判合格、总分与维度均分严重偏离（≥ 25 分）或需修改/不合格却未给问题明细。
- **入库双审一致性分级**（`@knowframe/shared` `classifyCandidateAudit`）：交叉对比 Rakazo Bot 评分表与入库评估 Agent 结论，划分为 `consensus-approve`、`consensus-reject`、`conflict` 与 `normal-review`。审批方向与双审结论不一致或存在分歧时，`decide_knowledge_candidate` 的待确认单带标红风险提示。

## 配置

| 变量 | 说明 |
| --- | --- |
| `ASSISTANT_DRIVER` | `agent`（默认，经 `AGENT_PORT` 结构化多步循环）或 `llm`（经 `LLM_PORT` 原生 Function Calling，需配置 `LLM_PROVIDER=openai-compatible`） |
| `MASTRA_ASSISTANT_ENGINE` | `agent` 驱动使用的 CLI（agy / codex），留空沿用 `MASTRA_ENGINE` |
| `ASSISTANT_REPLY_TIMEOUT_MS` | 单次回答（含多步工具调用）中每次模型调用的最长等待时间，默认 600000 |

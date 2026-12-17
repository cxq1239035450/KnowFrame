# home — ④ 首页

首页把当前企业各业务模块的重点数据汇总为**数据看板**（含本企业的 **Bot 评分表硬规则健康度**与**待审候选双审一致性分布**），并提供与 **智能运营与双审助手 Agent** 的多会话对话。回答由后端控制的**多步工具循环**完成：Agent 每一步可以请求调用当前会话作用范围内的工具（首页会话 24 个；视频生成任务的创作助手会话只有 6 个视频草稿只读工具、知识库检索与修改提案工具 `propose_video_draft_patch` 共 8 个，任务 id 取自会话，范围外的工具直接拒绝），后端用 Zod 校验参数后按风险分级处理（只读自动执行、提案只登记由用户在页面审阅应用、L1 在用户明确指令下直接执行、L2 只登记待确认单），把结果回传给 Agent 继续推理，单次回答最多 4 步。L2 待确认单由用户点击卡片确认后才执行；只有上一条回答恰好一张待确认单且不是发布成片时，下一句回复“确认执行”也可以确认（多张或发布成片时文字回复不执行，助手提示逐张点击卡片），回复“取消”会取消全部。

## 创作助手会话

结构化 Agent 和原生工具对话都按回答轮次与步骤写入[调用记录](../agent-trace/README.md)。草稿修改提案处理成功后，根据服务端生成的工具调用 ID 关联提案所在步骤，记录全部应用、部分应用或放弃，以及版本与修改项数量。已被替代的提案不视为用户放弃。

视频生成页的“创作助手”与首页助手共用会话、消息、队列和工具循环，区别只在作用范围：会话的 `scope_kind = video_generation`、`scope_id` 为任务 id，同一企业的同一任务只有一个会话（部分唯一索引 `IDX_assistant_conversations_scope`），不出现在首页会话列表。回答时不读首页看板与操作快照，改为 `VideoDraftAssistantService.context()` 提供的任务要点、草稿摘要、图片别名清单与审核摘要（`assistant/video-draft-prompt.ts`）。图片只以别名出现（`R{seq}` 普通参考图、`M{seq}` 素材拓展生成图、`F` 首帧、`V` 已确认三视图），不出现图片 id、文件名或存储位置。回答不带页面跳转。

助手不能直接修改草稿。用户要求修改时，助手调用 `propose_video_draft_patch` 提出修改提案（分级 `proposal`）：视频模块 `VideoDraftAssistantService.proposeDraftPatch` 按当前草稿校验修改项、补全修改前的值并预演应用（`video/studio/draft-proposal.ts`），校验失败时把原因作为工具错误回传给模型修正；通过后工具调用记为 `proposed`，带上提案内容与基于的草稿版本。同一条回答里多次提案只保留最后一份，新回答登记了提案后，同一会话中之前仍为 `proposed` 的提案改为 `superseded`。用户在页面审阅并勾选修改项，页面先用共享的 `applyDraftPatch` 在本地应用，再经视频草稿保存接口（`source = copilot`，历史版本来源显示为“创作助手”）写入新版本，最后调用提案结果接口记录 `applied` / `partially-applied` / `dismissed`。最近的提案结果会写进下一轮提示词，让助手知道用户应用或放弃了哪些修改。

## 新建脚本会话

视频生成页“新建脚本”的对话创建与创作助手共用会话、消息、队列和工具循环，作用范围为 `scope_kind = video_brief`、`scope_id` 为空，标题默认“新建脚本”，发送第一条消息后改为该消息，不出现在首页会话列表。会话的 `brief` 列（jsonb，shared `VideoBriefStateSchema`）保存当前的脚本要点：各字段的值与来源（用户手填 / 对话整理 / 默认值）、创意方向及选中项。

- 回答时不读首页看板，改为 `assistant/video-brief-prompt.ts` 生成的说明：当前要点（按 shared 字段名称列出值与来源）、创意方向、仍缺的必填项、是否已上传参考图 / 首帧，以及对话规则（每次最多问 1–2 个问题，优先弄清卖什么、给谁看、投哪里；给默认值时说明理由；整理出的信息通过 `propose_video_brief` 写入；不改用户手填的字段，除非用户要求；适时给出 2–3 个创意方向；遵守外贸事实红线；助手不能创建任务，由用户点击“确认创建”）。
- 工具（共 6 个：3 个要点工具，以及知识库检索、行业与社媒只读工具）：`get_video_brief_options`（视频模块 `VideoBriefOptionsService.options()` 的默认值、模板、外贸预设、风格、投放位置、市场、语言、画幅、时长、生成方式、模型与角色卡，加上行业采集配置 id 与名称）、`propose_video_brief`（校验引用的行业与角色存在，按 shared `applyVideoBriefPatch` 以“对话整理”来源合并；只拒绝本次新引入的 schema 问题；有变化才保存，返回改动的字段名称与仍缺的项）、`propose_creative_directions`（替换全部创意方向并清空选中项，方向 id 不能重复）。这两个提出要点的工具只改会话里的要点，工具调用记为 `executed`，不生成提案卡。
- 页面上手动修改要点经 `PUT :id/brief` 保存；回答进行中时返回 409，避免覆盖工具刚写入的内容。发送消息时也可以附带 `brief`，先保存再投递回答。
- 用户确认创建后，页面用 shared `toVideoBriefCreateFields` / `composeCreativeBrief` 组装创建请求，生成任务把已确认的创意方向与要求保存在 `video_generations.creative_brief`，写脚本时放在外贸事实红线之后、画像与爆款规律之前。创建成功后调用 `PATCH :id/scope` 把会话转为该任务的创作助手会话，保留历史消息；任务不存在 404，会话不是新建脚本会话、已转换或该任务已有创作助手会话时 409。转换后 `brief` 仍留在库中但不再返回。

## 企业工作空间

首页助手通过 `get_video_generation` 读取分镜时，图片资源只提供名称与类别。用于绑定的图片 ID、上传文件名均不进入助手上下文。

看板、任务动态、会话、消息和待确认单只显示当前企业的数据。助手检索知识和调用工具时沿用同一工作空间。切换企业后，原会话的待确认单只能回到原企业处理。

回答任务在入队时写入 `workspaceId`。脚本生成后的跟进消息和爆款内容自动拆解也沿用来源任务的企业，切换页面不会改变后台任务的归属。

## 结构

| 位置                                                           | 职责                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `dashboard/dashboard.service.ts`                               | 按用户时区计算近 7 天日期范围，并行读取 `IntelOverviewService`、`KnowledgeOverviewService`、`VideoOverviewService` 的概览并合并；同时组装供助手使用的只读操作快照                                                                                                                                                                                                                    |
| `dashboard/merge-overviews.ts`                                 | 纯函数：核心数字与趋势按模块顺序拼接，待处理事项按紧急程度（error → warning → info）排序，最近动态按时间倒序截取，Bot 评分表健康度与入库双审一致性计数按模块累加                                                                                                                                                                                                                     |
| `dashboard/dashboard.controller.ts`                            | 看板接口                                                                                                                                                                                                                                                                                                                                                                             |
| `tasks/task-activity.service.ts`                               | 后台任务动态：并行读取三个 `*OverviewService.taskActivities`（运行中的任务与最近 `TASK_ACTIVITY_RECENT_HOURS` 小时内结束的任务）后去重，分为运行中（按开始时间倒序）与已结束（按结束时间倒序），各取前 `TASK_ACTIVITY_LIMIT` 条；供前端顶部通知铃铛使用                                                                                                                              |
| `tasks/task-activities.controller.ts`                          | 任务动态接口                                                                                                                                                                                                                                                                                                                                                                         |
| `assistant/assistant.service.ts`                               | 会话列表、详情、新建、删除，发送消息（写入用户消息与 `running` 的回答占位后投递队列）、重新回答（清空上一轮的工具轨迹），确认或取消 L2 待确认单，以及记录旧消息建议操作的执行状态                                                                                                                                                                                                    |
| `assistant/assistant-reply.service.ts`                         | 回答任务（只在 worker 中提供）：用户整句回复“确认执行”/“取消”且上一条回答有待确认单时直接处理（引擎记为 `tool-confirm`，不调用模型）：“取消”取消全部；“确认执行”只在恰好一张且不是发布成片时执行，否则不执行任何单并回复固定文字提示点击卡片；否则并行读取看板、操作快照与知识库检索结果，按 `ASSISTANT_DRIVER` 运行工具循环，每步保存工具轨迹，最后条件回写                         |
| `assistant/assistant-tool-loop.ts`                             | 多步工具循环：`agent` 驱动（`AGENT_PORT.answerAssistant` 结构化输出，每步返回 `{ reply, toolCalls, actions }`）与 `llm` 驱动（`LLM_PORT.chatWithTools` 原生 Function Calling）；每步只读工具并行、L1 依次、L2 最后登记；最多 `ASSISTANT_MAX_TOOL_STEPS`（4）步、`ASSISTANT_MAX_TOOL_CALLS`（16）个调用，用完后要求直接回答                                                           |
| `assistant/assistant-script-follow-up.service.ts`              | worker 订阅 `video.script.settled`，回到原会话说明脚本生成失败原因或引导用户进行生成前审核。仅当前版本已审核时附渲染待确认单。消息 id 由创建或改写调用 id 派生，每次只跟进一次                                                                                                                                                                                                       |
| `automation/social-breakdown-dispatch.service.ts`              | 爆款内容自动拆解（只在 worker 中提供）：订阅情报模块的 `intel.social.collected` 事件，为批次首次采集到的每条内容读取详情（`SocialVideoService.get`），用 shared 的 `buildSocialBreakdownRequest` 组织按链接分析的请求（补充维度取自批次，附平台数据），调用 `VideoAnalysisService.createFromLink` 发起分析；同一条内容已有分析任务时视频模块返回已有任务。逐条派发，一条失败只记日志 |
| `assistant/assistant-tool-confirm.service.ts`                  | 确认 / 取消待确认单：基于 `tool_calls_revision` 的乐观锁先把单认领为 `confirmed` 再执行，并发确认只执行一次；解析“确认执行”/“取消”指令；`decideByText` 按 shared 的 `canConfirmTicketsByText` 判断文字确认是否允许（`ASSISTANT_CLICK_CONFIRM_ONLY_TOOLS` 列出只能点击卡片确认的工具）                                                                                                |
| `assistant/assistant-prompt.ts`                                | 纯函数：业务上下文（分级规则、功能页、当前时间、看板、双审健康度、操作快照、带 `[K1]` 编号的知识库资料、待确认单、对话历史）、agent 驱动每一步的提示词与严格结构化输出 JSON Schema                                                                                                                                                                                                   |
| `assistant/video-draft-prompt.ts` | 纯函数：创作助手会话的系统说明与业务上下文（任务要点、草稿摘要、图片别名清单、审核摘要、知识库资料、对话历史；修改只能通过提案、字幕用输出语言、保留负面提示词、不改镜头时间、外贸事实红线） |
| `assistant/video-brief-prompt.ts` | 纯函数：新建脚本会话的系统说明与业务上下文（当前要点与来源、创意方向与选中项、缺少的必填项、对话规则） |
| `assistant/video-brief.service.ts` | 新建脚本会话的要点读写：只允许 `video_brief` 会话，保存用作用范围条件更新 |
| `tools/video-brief.tools.ts` | 新建脚本会话的要点工具：读取可选项、提出要点修改、提出创意方向，会话 id 取自工具上下文 |
| `tools/video-draft.tools.ts` | 创作助手的 6 个只读工具（草稿、图片、生成前审核、素材需求、三视图、镜头生成预估）与修改提案工具，任务 id 取自会话，调用 `VideoDraftAssistantService` |
| `assistant/assistant-proposal.service.ts` | 修改提案：记录用户的处理结果（校验修改项 id 与草稿版本，沿用 `tool_calls_revision` 乐观锁）、让旧提案失效（`superseded`）、把最近的提案结果整理成提示词说明 |
| `assistant/assistant-normalize.ts`                             | 纯函数：解析 agent 驱动每一步的输出、校验回答正文；新回答的 `actions` 只保留跳转建议                                                                                                                                                                                                                                                                                                 |
| `tools/home-tool.registry.ts`                                  | 工具注册表：生成提供给模型的工具定义（入参 JSON Schema 由 shared 的 Zod schema 生成）、校验参数并按分级调用、执行已确认的 L2 单；业务异常转换为给模型看的错误与 `failed` 记录                                                                                                                                                                                                        |
| `tools/intel.tools.ts`、`knowledge.tools.ts`、`video.tools.ts` | 各业务模块的工具实现，只调用对方模块导出的服务；L2 工具的预检（目标状态、参数二次校验、风险提示与卡片说明：采集的关键词 / 版位 / 市场、配置要写入的字段、新旧发布文案）                                                                                                                                                                                                              |
| `tools/tool-result.ts`                                         | 工具结果压缩与序列化（回传给模型的结果不超过 `ASSISTANT_TOOL_RESULT_MAX_CHARS`）                                                                                                                                                                                                                                                                                                     |
| `assistant/assistant.mapper.ts`                                | 实体 → shared 中的会话与消息结构（含 `running`、`interrupted`、`toolCalls`）                                                                                                                                                                                                                                                                                                         |
| `assistant/assistant.jobs.ts`                                  | 任务数据与确定性 jobId `<messageId>-reply-<attempt>`；每一步 Agent 调用的幂等键为 `<jobId>-step-<步数>`                                                                                                                                                                                                                                                                              |
| `assistant/assistant.processor.ts`                             | `assistant` 队列处理器（并发 2），只在 `home-worker.module.ts` 中注册                                                                                                                                                                                                                                                                                                                |
| `assistant/*.controller.ts`                                    | 会话与消息接口，只做参数接收与返回                                                                                                                                                                                                                                                                                                                                                   |
| `entities/`                                                    | `assistant_conversations`（会话，标题取第一条消息；作用范围 `scope_kind` / `scope_id`；新建脚本会话的要点 `brief`）、`assistant_messages`（消息，含用户时区 `time_zone`、回答轮次 `attempt`、跳转建议与旧版建议操作 `actions`、工具轨迹与待确认单 `tool_calls`、乐观锁版本 `tool_calls_revision`）                                                                                                                                                   |

## 依赖

- 业务模块（只使用对方导出的服务）：
  - `intel`：`IntelOverviewService`（看板与任务动态）；工具使用 `IntelTopicService`、`IntelService`、`SocialVideoService`、`AudiencePersonaService`、`IntelCollectionService`；自动拆解订阅 `intel.events.ts` 中的 `intel.social.collected` 事件并读取 `SocialVideoService`。
  - `knowledge`：`KnowledgeOverviewService`（看板与任务动态）、`KnowledgeSearchService`；工具使用 `KnowledgeCandidateReviewService`（审批只经过 L2 待确认单，`decidedBy = home-assistant`）。
  - `video`：`VideoOverviewService`（看板与任务动态）；工具使用 `VideoGenerationService`、`VideoPublicationService`，创作助手使用 `VideoDraftAssistantService`（只读查询本任务与提示词摘要、打开会话时读取任务标题、校验修改提案；提案不写草稿）；新建脚本会话使用 `VideoBriefOptionsService`（要点可选项与角色卡校验）；脚本跟进订阅 `video.events.ts` 中的 `video.script.settled` 事件；自动拆解使用 `VideoAnalysisService.createFromLink`。
- 首页不对外导出服务。
- 接入能力：`agent`（`answerAssistant`，能力 `assistant-chat`，`ASSISTANT_DRIVER=agent`）、`llm`（`chatWithTools`，`ASSISTANT_DRIVER=llm`）。

## 接口

| 方法   | 路径                                                            | 说明                                                                                                                                                                                                                                                                                           |
| ------ | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/dashboard?timeZone=`                                   | 首页看板：核心数字、待处理事项、最近动态、近 7 天趋势、Bot 评分表健康度与入库双审一致性统计；`timeZone` 为 IANA 时区（默认 UTC）                                                                                                                                                               |
| GET    | `/api/v1/task-activities`                                       | 后台任务动态：`{ running, finished, generatedAt }`，每条含 `key`、`kind`（采集、爆款规律总结、用户画像、视频分析、脚本、渲染、发布、入库评估）、`state`（running / succeeded / failed）、所属模块 `section`、详情对象 `targetId`、标题与说明、开始与更新时间；已读状态由浏览器保存，接口不记录 |
| GET    | `/api/v1/assistant-conversations`                               | 首页会话列表（分页，不含创作助手会话），按最近一条消息的时间倒序                                                                                                                                                                                                                                                     |
| POST   | `/api/v1/assistant-conversations`                               | 新建会话并发送第一条消息（`content`、`timeZone`），返回 202 与会话详情                                                                                                                                                                                                                         |
| PUT    | `/api/v1/assistant-conversations/scopes/video-generations/:generationId` | 打开视频生成任务的创作助手会话：同一任务只有一个，没有时新建（标题取任务标题），返回会话详情；任务不存在时 404；之后用 `:id/messages` 发送消息 |
| POST   | `/api/v1/assistant-conversations/scopes/video-briefs` | 新建一个新建脚本会话（可带初始 `brief`），返回 201 与会话详情 |
| PUT    | `/api/v1/assistant-conversations/:id/brief` | 保存新建脚本会话的要点（`{ brief }`），返回会话；不是新建脚本会话或回答进行中时 409 |
| PATCH  | `/api/v1/assistant-conversations/:id/scope` | 任务创建成功后把新建脚本会话转为该任务的创作助手会话（`{ scope: video_generation, scopeId }`），返回会话；任务不存在 404，已转换或任务已有会话时 409 |
| GET    | `/api/v1/assistant-conversations/:id`                           | 会话详情，消息按时间升序；回答进行中时 `toolCalls` 包含已完成步骤的轨迹                                                                                                                                                                                                                        |
| DELETE | `/api/v1/assistant-conversations/:id`                           | 删除会话及其中的消息                                                                                                                                                                                                                                                                           |
| POST   | `/api/v1/assistant-conversations/:id/messages`                  | 在会话中发送消息，返回 202；上一条回答仍在执行时返回 409；新建脚本会话可附带 `brief` 先保存要点，其他会话附带时 400                                                                                                                                                                                                                                       |
| POST   | `/api/v1/assistant-messages/:id/retries`                        | 重新回答（只限会话中最后一条失败或中断的回答），返回 202                                                                                                                                                                                                                                       |
| POST   | `/api/v1/assistant-messages/:id/tool-calls/:toolCallId/confirm` | 确认执行或取消一张 L2 待确认单（`{ decision: confirm \| cancel }`），返回会话详情；重复确认已确认的单、重复取消已取消的单幂等返回；已确认的单不能取消、已取消的单不能执行（409）；执行失败的单可以再次确认                                                                                     |
| PATCH  | `/api/v1/assistant-messages/:id/tool-calls/:toolCallId/proposal` | 记录一份草稿修改提案的处理结果：`{ decision: applied \| dismissed, appliedOpIds, draftRevision }`。应用时页面已先保存草稿，`appliedOpIds` 为应用的修改项（部分应用记为 `partially-applied`），`draftRevision` 为保存后的版本；只能处理仍为 `proposed` 的提案，重复提交相同结果幂等返回，已按其他结果处理或已被取代时返回 409；返回会话详情 |
| PATCH  | `/api/v1/assistant-messages/:id/actions/:actionIndex`           | 旧消息兼容：记录用户确认执行某条建议操作后的状态（`succeeded` / `failed`）与结果摘要。新回答不再产生可执行建议操作                                                                                                                                                                             |

客户端在会话中有 `status = running` 且 `interrupted = false` 的回答时轮询会话详情。会话最后一条回答刚执行了 `create_video_script` / `revise_video_script` 时，也会放慢轮询（最长 30 分钟），等待系统追加脚本跟进消息。

### “生成视频”的流程

1. 用户要求生成视频时，Agent 调用 L1 工具 `create_video_script` 创建脚本任务（异步执行）。工具结果会提示 Agent：视频还没有生成，不要调用渲染工具。
2. 视频模块写完脚本后（不再在此时审核，审核在生成前进行）发布 `video.script.settled` 事件；脚本生成失败时也会发布（带失败原因）。
3. 脚本跟进服务在原会话追加消息。任务仍在执行时等待后续事件。当前素材、剧本和运镜尚未审核或已变更时，引导用户前往“生成视频”完成审核，按意见补充素材或改写脚本，修改后重新审核。
4. 仅生成任务详情中 `productionReviewCurrent` 为 `true` 时允许生成 `render_video_generation` 待确认单。用户点击“确认执行”或在仅有此单时回复“确认执行”后，视频模块再次校验当前版本并提交渲染。

## 工具与风险分级

工具名、分级、所属功能页与中文名称定义在 `@knowframe/shared`（`AssistantToolName`、`ASSISTANT_TOOL_TIERS`、`ASSISTANT_TOOL_SECTIONS`、`ASSISTANT_TOOL_LABELS`），入参 schema 在 `assistant-tool.schema.ts`。

| 分级          | 工具                                                                                                                                                                                                                                                                                       | 处理方式                                                                                                                                                                                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| read（12 个） | `list_intel_topics`、`list_intel_items`、`list_social_videos`、`get_social_video`、`list_audience_personas`、`get_intel_collection`、`search_knowledge`、`list_knowledge_candidates`、`get_knowledge_candidate`、`list_video_generations`、`get_video_generation`、`get_publication_stats` | 自动执行，同一步内并行                                                                                                                                                                                                                                                                           |
| L1（5 个）    | `retry_intel_task`、`regenerate_persona`、`retry_candidate_assess`、`create_video_script`、`revise_video_script`                                                                                                                                                                           | 用户明确要求时直接执行（同一步内依次执行），结果记为 `executed`                                                                                                                                                                                                                                  |
| L2（7 个）    | `upsert_intel_topic`、`start_news_collection`、`start_social_collection`、`update_publish_copy`、`decide_knowledge_candidate`、`render_video_generation`、`publish_video_render`                                                                                                           | 有外部副作用或高影响：只做预检并登记为 `pending-confirmation` 待确认单，卡片列出要执行的内容（配置字段、采集关键词与版位、新旧发布文案）并附风险提示（调用外部采集服务、双审分歧或评分表异常、脚本未通过 Bot 校验、对外发布不可撤回）；用户确认后才执行。`publish_video_render` 只能点击卡片确认 |

- 参数先用 shared 中的工具入参 schema 校验，执行时再由各业务服务按自己的请求 schema 校验；校验失败或业务异常记为 `failed`，错误回传给模型。
- 工具调用 id 为确定性的 `<messageId>-step-<步数>-<序号>`。
- 新回答的 `actions` 只保留 `navigate` 跳转建议；采集、审批、脚本等操作一律走工具调用。旧消息中的 L1/L2 建议操作卡片仍可在前端确认执行。

### 双审监督

- **Bot 评分表硬规则体检**（`@knowframe/shared` `auditScorecard`）：零 Token 检查评分表是否存在结论与分数矛盾、高严重度问题仍判合格、总分与维度均分严重偏离（≥ 25 分）或需修改/不合格却未给问题明细。
- **入库双审一致性分级**（`@knowframe/shared` `classifyCandidateAudit`）：交叉对比 Rakazo Bot 评分表与入库评估 Agent 结论，划分为 `consensus-approve`、`consensus-reject`、`conflict` 与 `normal-review`。审批方向与双审结论不一致或存在分歧时，`decide_knowledge_candidate` 的待确认单带标红风险提示。

## 配置

| 变量                         | 说明                                                                                                                                    |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `ASSISTANT_DRIVER`           | `agent`（默认，经 `AGENT_PORT` 结构化多步循环）或 `llm`（经 `LLM_PORT` 原生 Function Calling，需配置 `LLM_PROVIDER=openai-compatible`） |
| `MASTRA_ASSISTANT_ENGINE`    | `agent` 驱动使用的 CLI（agy / codex），留空沿用 `MASTRA_ENGINE`                                                                         |
| `ASSISTANT_REPLY_TIMEOUT_MS` | 单次回答（含多步工具调用）中每次模型调用的最长等待时间，默认 600000                                                                     |

已开启 ComfyUI 的任务从首页渲染时仍沿用 L2 待确认流程，风险提示包含新镜头可能付费、已有素材复用；首页工具不自动开启 ComfyUI。

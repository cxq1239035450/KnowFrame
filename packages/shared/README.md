# @knowframe/shared — 前后端共享类型

前端（React）与后端（Nest）共用的 Zod schema、类型和枚举，保证接口两端的数据定义只有一份。使用 tsup 同时构建 ESM 与 CJS（后端为 CommonJS，前端为 ESM）。

## 内容

[Agent 调用记录](../../apps/server/src/modules/agent-trace/README.md) 使用 `src/enums/agent-call.enum.ts` 和 `src/schemas/agent-call.schema.ts` 统一能力、执行状态、归因事件以及列表与详情契约。查询不接受企业 ID，企业归属由服务端工作空间决定。

| 目录 | 内容 |
| --- | --- |
| `src/schemas` | 按业务划分的 Zod schema：`common`（分页、统一响应）、`intel` / `intel-social`（热点资讯、爆款内容、画像、爆款规律）、`knowledge` / `knowledge-candidate`（知识条目与入库审批）、`video-analysis`、`video-studio`、`video-publication`、`video-review-lesson`（生成前审核建议处理标记与审核经验整理）、`video`（作品交付物，供作品归档）、`bot-review`（bot 评分表） |
| `src/enums` | 情报、知识库、视频分析 / 生成 / 发布、bot 评分维度、错误码等枚举（`as const` 对象 + 同名类型） |
| `src/constants` | 前后端共用的常量与纯函数（如关键词上限、版位识别、发布平台与市场配置） |
| `src/index.ts` | 统一导出 |
| `src/__test__` | schema 测试（Vitest） |

## 约束

- 只依赖 zod 等纯 TypeScript 库，不依赖 React、Nest 或任何 `apps/*`。
- 只放数据定义和与框架无关的纯函数，不放业务逻辑。
- 修改 schema 属于前后端接口变更：需同步更新两端实现与文档，并补充 schema 测试。
- 修改后执行 `pnpm build`（根目录 `pnpm dev` 会自动 watch），两端才能拿到新类型。

## 视频制作契约

成片时长 2–1800 秒，单段请求 2–45 秒，单任务至多 900 镜。videoChapterRanges 计算长片分章范围。超过 6 张参考图时按生成段提取绑定，智能分组避免同时引用超过 6 张图。VideoClipPlanSchema 可带 maxNewSeconds，表示该企业单次允许新增的计费秒数，0 只允许复用和恢复。

- `VideoGenerationListQuerySchema` 在标准分页上提供可选的 `keyword`、`status`、`readyFor`。后者取 `clips` 或 `edit`。返回的 `productionReviewCurrent` 标记当前内容是否完成了生成前审核。
- `ConfirmProductViewsRequestSchema` 支持携带当前三视图的 `viewId`，旧客户端可省略。重写脚本和生成镜头请求支持 `attempt`，用于防止旧页面覆盖新轮次。
- 分镜 `visual` 最长 8,000 个字符，旧分镜可省略 `resources`。`VideoShotResourcesSchema` 允许每镜最多 24 项，同一镜内名称唯一。提交审核或生成时，每个任务最多使用 24 个名称，跨镜同名资源的类型、图片 ID 和文件名必须一致。每项含 `kind`（`person`、`prop` 或 `scene`）、`name`（1 至 40 个字符）和 `imageId`（UUID）。可选的 `fileName` 最长 160 个字符，仅供显示。服务端校验图片属于当前任务的普通参考图。
- `findVideoResourceMentions` 从左到右按原文匹配名称。同一起点优先匹配较长名称，结果互不重叠，`from` 和 `to` 是 UTF-16 偏移量，范围为左闭右开。前端高亮与服务端生成配图说明共用这一规则。手动编辑和定向优化运镜后，`syncShotResources` 会按新正文分配资源，未引用的名称保留一份供下次插入。
- `VideoClipSplitMode` 支持 `smart`、`per_shot` 和 `single`。智能分组共用 `videoClipSegments(shots, mode)`，结合时长、正文、已引用的场景与人物道具图片划分连续片段。`VideoShot.startNewGroup` 为可选布尔值，智能分组时为真表示从该镜头另起一段。
- `VideoClipPlanSchema` 是只读镜头预估。每项给出镜头下标、素材秒数、已有素材 ID 与 `create / reuse / resume / redo / failed / unknown` 之一。整段使用 -1，逐镜从 0 开始。合并多镜时，预估条目及 `VideoClip` 的 `shotIndex` 和可选 `shotEndIndex` 分别为首末镜下标，包含末镜。计划范围不能重叠。
- 生成前审核评分表带 `rubricVersion`（`SCRIPT_REVIEW_RUBRIC_VERSION`，修改评分标准时提高），旧审核可省略。`VideoReviewSuggestionStatesSchema`（`{ reviewedAt, statuses }`）记录一轮审核中各建议的处理标记，键为 `issue-<评分表原始序号>`、`dim-<维度>` 或 `summary`，只存 `done` / `ignored`；任务详情的 `scriptReviewSuggestions` 在审核更新后为 `null`。审核经验整理的记录、概况与阈值常量（`VIDEO_REVIEW_LESSON_*`）见 `video-review-lesson.schema.ts` 与 `video-review-lesson.constants.ts`；知识条目类型新增 `review-lesson`，入库候选来源新增 `video-review`。生成任务的 `reviewLessons`（`VideoReviewLessonRefSchema`：引用、分组、规则，按 `[L1]`… 顺序，最多 `VIDEO_REVIEW_LESSON_PROMPT_MAX` 条）记录写脚本时采用的已审批经验；定向优化请求可带 `suggestionKeys`（`VideoReviewSuggestionKeysSchema`，不重复，最多 `VIDEO_REVIEW_SUGGESTION_KEYS_MAX` 条），提交时一并标为已处理。
- `RenderVideoRequestSchema` 的 `regenerateClipIds` 指定手工重做的已有素材，`approvedNewShotIndices` 限制本次允许新提交的片段，合并多镜时只传该段首镜下标。空数组只复用或恢复，省略则兼容旧版。生成前审核不接受这两个字段。

## 企业工作空间

`workspace.schema.ts` 导出 `WORKSPACE_HEADER`、`WorkspaceIdSchema`、`WorkspaceSummarySchema` 和 `WorkspaceDirectorySchema`。目录仅含获授权的企业 ID、名称、状态和管理标记。请求体内的企业 ID 只能指向当前工作空间，缺省时沿用该空间。历史字段允许为空，空值不授予共享可见性。

## 知识图谱

`KnowledgeGraphQuerySchema` 提供可选的企业、条目类型和标题关键词筛选。关键词上限为 100 个字符。`KnowledgeGraphSchema` 中的 `total` 表示匹配总数，`entries` 最多包含 160 个 `KnowledgeGraphEntry`。每个节点在条目字段之外提供当前版本的 `sourceUrl` 和当前视图内的被引条目 ID 列表 `relatedIds`。没有记录的来源为 `null`，没有显式引用时返回空数组。

## 视频剪辑

`RenderVideoRequest` 可选 `parallelism` 和 `autoEdit`，生产审核不接收这些执行参数。`VideoFinishSchema` 校验片头标题、配乐和字幕旁白，手工合成时放在 `VideoEdit.finish`。能力查询 `VideoStudioMeta.narrationAvailable` 缺省为不可用。

`VideoGenerationStatus.CLIPS_READY` 表示镜头已就绪。`VideoEditSchema` 约定选中的镜头 ID、是否保留原声、是否烧录字幕及最多 3600 条独立字幕。时间以秒为单位，按序排列，可间断，不能重叠。`ComposeVideoRequestSchema` 额外要求当前任务的 `attempt`。镜头归属和字幕总时长由服务端按任务校验。

视频工作室的 ProductionReviewRequestSchema 接收草稿与当前 attempt，不允许携带付费重做指令。任务详情的 productionReviewCurrent 只表示当前内容已完成生成前审核，具体建议由 scriptReview 返回；审核失效时 productionReviewStaleReasons 列出原因（如首帧图已更换、模型已更改）。scriptSettings 记录最近一次写脚本时采用的镜头生成设置，页面据此提示脚本可能不匹配。RenderVideoRequestSchema 的 skipReview 表示用户已确认在未审核、审核已过期或审核未通过时仍然生成，否则服务端返回 PRODUCTION_REVIEW_NOT_PASSED；镜头预估（clip-preview）不要求审核。ProductionCheckRequestSchema / ProductionCheckResultSchema 用于生成前预检（`POST /video-generations/:id/production-checks`），按未保存的草稿返回 error / warning 问题。创建任务可同时提交 clipSplitMode、clipGuideMode、clipModel 与首帧图文件 firstFrame。

`VideoRevisionRequestSchema` 只接收 `script` 或 `camera`。提交时携带当前 `attempt`、评分表的 `reviewedAt`、从 1 开始的分镜编号 `shotNumbers` 和确认后的修改意见 `revisionNote`。返回的 `revisedTarget` 表示上次审核后最近一次优化的范围，复审后清除。

## 分段和画面设定

VideoEntryGuideSchema 校验段首末帧引导或指定图片 ID。智能分组遇到引导即分段。VideoEditSchema 支持可选 captionPosition。video-direction.ts 负责在全局提示词中保留用户拍摄约束。

## 对话创建脚本

新建脚本弹窗的「对话创建」方式用到的契约，设计见 [docs/video-brief-chat.md](../../docs/video-brief-chat.md)。

- `schemas/video-brief.schema.ts`
  - `VideoBriefFieldsSchema`：脚本要点，与新建生成任务表单同一套参数，全部可选（不含图片文件与企业画像）；另有 `creativeBrief` 表示对话中确认的补充要求（不含所选创意方向）。未填的字段创建时取表单默认值。
  - `VideoCreativeDirectionSchema`：创意方向，编号 `D1`–`D9`，含标题、开头钩子、2–8 个结构步骤、至多 6 个卖点顺序与预估镜头数。
  - `VideoBriefStateSchema`：要点状态，含字段值 `fields`、字段来源 `sources`、至多 3 个创意方向 `directions`、已选方向 `selectedDirectionId`，以及 `hasImage` / `hasFirstFrame`（图片文件只留在浏览器，这里只记录是否已附图）。`EMPTY_VIDEO_BRIEF_STATE` 为空状态。
  - 工具入参：`GetVideoBriefOptionsToolArgsSchema`（无参数）、`ProposeVideoBriefToolArgsSchema`（`set` 只写需要改动的字段，附 `rationale`）、`ProposeCreativeDirectionsToolArgsSchema`（2–3 个方向，附 `rationale`）。只用可转换为 JSON Schema 的基础类型。
  - 请求：`CreateVideoBriefConversationRequestSchema`（新建新建脚本会话，可选 `brief` 带入表单已填内容）、`UpdateVideoBriefRequestSchema`（保存要点卡片上的修改，不触发回答）、`ConvertAssistantConversationScopeRequestSchema`（`scope` 只能为 `video_generation`，`scopeId` 为任务 id）。
- `video-brief.ts`（纯函数，前后端共用）
  - `applyVideoBriefPatch(state, set, source)`：合并要点修改并记录来源，返回新状态与改动的字段；改为自由创作时同时清除外贸字段。
  - `findMissingVideoBriefItems(state)`：创建前缺少的内容（文案或产品原图至少一项、首帧模式需要首帧图、外贸产品需要外贸预设），空数组表示可以创建。
  - `describeCreativeDirection(direction)`：把创意方向写成多行文字。
  - `composeCreativeBrief(state)`：选定的创意方向在前、补充要求在后，截断到 `VIDEO_MAX_CREATIVE_BRIEF`；都没有时返回 `undefined`。
  - `toVideoBriefCreateFields(state)`：转为新建生成任务的字段，省略空值，由 schema 取默认值。
  - `validateVideoBrief(state)`：按 `CreateVideoGenerationRequestSchema` 校验并合并缺少的内容，返回 `{ ok: true, request }` 或 `{ ok: false, issues }`。
- `constants/video-brief.constants.ts`：`VIDEO_MAX_CREATIVE_BRIEF`（2000）、`VIDEO_BRIEF_MAX_DIRECTIONS`（3）、创意方向各部分的长度与数量上限、`VIDEO_BRIEF_RATIONALE_MAX`，以及要点卡片与 Agent 提示词共用的字段中文名 `VIDEO_BRIEF_FIELD_LABELS`。
- `enums/video-brief.enum.ts`：`VideoBriefFieldSource`（`chat` 对话提取、`user` 手动填写、`default` 默认值）。Agent 只在用户要求时改动用户手填的字段。
- `AssistantConversationScope.VIDEO_BRIEF`（`video_brief`）：新建脚本会话，只整理脚本要点与创意方向，任务创建后单向转为该任务的 `video_generation` 会话。
- 新增 3 个对话工具：`get_video_brief_options`（只读，查看创建选项与本企业的行业、角色卡 id）、`propose_video_brief`（提案级，整理脚本要点）、`propose_creative_directions`（提案级，提出创意方向）。两个提案工具直接写入会话上的要点卡片，不创建任务。`ASSISTANT_VIDEO_BRIEF_TOOLS` 列出这 3 个工具，首页会话不提供；`ASSISTANT_SCOPE_TOOLS[video_brief]` 为这 3 个工具加 `search_knowledge`、`list_audience_personas`、`list_social_videos`。
- `AssistantConversation.brief`：新建脚本会话的要点状态，其他作用范围为 `null` 或不返回。`SendAssistantMessageRequest.brief`：新建脚本会话发送消息时附带要点卡片的当前内容，服务端以它为准；其他作用范围不接受。
- `CreateVideoGenerationRequest.creativeBrief`（最多 2000 字，可省略）与 `VideoGeneration.creativeBrief`（可为 `null`）：对话创建时确认的创意方向与补充要求，写进脚本提示词，重写脚本时保留。

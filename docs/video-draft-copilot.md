# 生成前创作助手（视频草稿对话修改）实施计划

## 1. 目标

在视频生成页（脚本 → 素材与分镜 → 审核与优化）中加入一个只服务当前生成任务的对话助手。用户可以通过对话修改本次生成前的所有内容：

- 脚本：标题、正文、发布文案、Hashtag。
- 分镜：画面描述、字幕、时长、增删与排序、段首承接、是否展示主产品。
- 镜头资源：参考图、首帧图与镜头的绑定关系，素材拓展需求，产品三视图。
- 镜头设置：原生声音、字幕烧录、画质、模型、生成方式、引导方式。

付费生成（生图、生成镜头）和生成前审核门槛保持不变。

## 2. 已确定的原则

| 编号 | 原则 |
| --- | --- |
| D1 | **Agent 只提出修改。** 修改草稿时，Agent 输出结构化提案（`DraftPatch`）。用户在分镜中查看差异，逐项勾选后应用，应用即保存为新的草稿版本，可以撤销 |
| D2 | **会话按作用范围隔离。** 视频会话只在视频页打开，不进入首页会话列表；首页对话可通过跳转进入 |
| D3 | **付费操作一律按 L2 处理。** 生成素材图、继续优化素材图、重新生成三视图、生成镜头都只登记待确认单；生成镜头只能点击卡片确认 |
| D4 | **不绕过审核。** 任何应用都会让 `productionReviewCurrent` 失效；生成镜头仍要求当前版本已审核 |
| D5 | **复用现有基础设施。** 沿用首页助手的工具循环、待确认单与 `assistant` 队列，不新建 Agent 运行框架 |
| D6 | **图片使用别名。** 上下文中只出现别名（R1、F、V、M1），真实图片 id 由服务端映射，延续“图片 id 不进入助手上下文”的规则 |

## 3. 原型

原型源文件在 `docs/prototypes/video-draft-copilot/`（HTML 与截图）。

| 截图 | 场景 |
| --- | --- |
| `01-chat-proposal.png` | 视频生成页右侧的“创作助手”抽屉：上下文标签、工具轨迹和提案卡片 |
| `02-diff-review.png` | 分镜差异模式：逐项勾选、删除与新增对照、冲突项的处理 |
| `03-confirm-tickets.png` | 素材生图与生成镜头的 L2 待确认单，附费用与失效提示 |
| `04-history-undo.png` | 应用后的撤销提示与草稿历史版本 |

## 4. 关键设计

### 4.1 草稿与草稿版本（补上缺失的保存接口）

现状：脚本和分镜只能在 `POST /video-generations/:id/production-reviews` 时保存，`attempt` 同时承担队列幂等。草稿版本必须与 `attempt` 分开，否则保存草稿会让排队中的任务被判为过期。

- `video_generations` 新增 `draft_revision int not null default 0`（草稿版本号，每次草稿变化加 1）。
- 新表 `video_draft_revisions`，每个版本保存一行完整快照，用于撤销、对比和恢复：

| 列 | 说明 |
| --- | --- |
| `id uuid` | 主键 |
| `workspace_id` | 所属企业 |
| `generation_id` | 生成任务 |
| `revision int` | 版本号，`(generation_id, revision)` 唯一 |
| `source varchar` | 来源：`script`（脚本生成 / 重写）、`revision`（定向优化）、`manual`（手动保存）、`copilot`（应用提案）、`review`（提交审核时附带的修改）、`restore`（恢复） |
| `source_ref varchar null` | 来源引用：提案的工具调用 id、定向优化 target 等 |
| `summary varchar(200)` | 改动摘要，由纯函数比较前后快照生成 |
| `snapshot jsonb` | `VideoDraft` 快照 |
| `created_at timestamptz` | 时间 |

- 写入规则：所有修改草稿的路径（脚本 worker 回写、定向优化回写、手动保存、提交审核、应用提案、恢复）都在同一事务内，先对 `draft_revision` 做条件更新（`WHERE draft_revision = :base`），再插入快照。
- 只保留最近 50 个快照，更早的版本由定时任务清理；只删快照，不删当前草稿。

`VideoDraft`（shared）包含以下字段，取自现有的 `ProductionReviewRequestSchema`：

```ts
VideoDraftSchema = z.object({
  title, script, shots /* SubmittedShotsSchema */, videoPrompt, negativePrompt,
  clipAudio, captionsEnabled, clipResolution, clipModel, clipSplitMode, clipGuideMode,
})
```

### 4.2 新接口（video 模块，`/api/v1`）

| 方法与路径 | 说明 |
| --- | --- |
| `GET /video-generations/:id/draft` | 返回 `{ draft, draftRevision, attempt, productionReviewCurrent }` |
| `PUT /video-generations/:id/draft` | 请求体 `{ draftRevision, draft, source?: manual \| copilot, sourceRef? }`。版本不符返回 409 `DRAFT_REVISION_CONFLICT`，任务执行中返回 409。只改草稿，不改 `attempt`，不投递队列 |
| `GET /video-generations/:id/draft-revisions` | 历史版本列表（不含快照），分页 |
| `GET /video-generations/:id/draft-revisions/:revision` | 单个版本快照，用于对比 |
| `POST /video-generations/:id/draft-revisions/:revision/restorations` | 把指定版本复制为新版本，请求体带当前 `draftRevision` |

兼容性：`production-reviews` 增加可选的 `draftRevision`。传入时必须等于当前版本；旧客户端不传时保持原有行为。前端改为先 `PUT draft`，再提交只带 `attempt` 与 `draftRevision` 的审核请求，不再重复发送草稿。

### 4.3 修改提案 `DraftPatch`（shared）

```ts
DraftPatchOpSchema = z.discriminatedUnion('op', [
  { op: 'script.update', title?, script?, videoPrompt?, negativePrompt? },
  { op: 'shot.update', shot /* 1 起 */, visual?, caption?, omitProductSheet?, entryGuide?, startNewGroup? },
  { op: 'shots.retime', durations: number[] },        // 一次给出全部镜头时长，合计等于任务时长
  { op: 'shot.insert', after, visual, caption, durationSec },
  { op: 'shot.remove', shot },
  { op: 'shot.move', shot, to },
  { op: 'shot.bindImage', shot, image /* R7 / F / V / M1 */ },
  { op: 'shot.unbindImage', shot, image },
  { op: 'clipSettings.update', clipAudio?, captionsEnabled?, clipSplitMode?, clipGuideMode?, clipResolution?, clipModel? },
  { op: 'materialNeed.upsert', name, purpose, shotIndexes, prompt },   // 只登记需求，不生图
])

DraftPatchSchema = z.object({
  baseRevision: z.int(),
  rationale: z.string().max(500),
  ops: z.array(DraftPatchOpSchema).min(1).max(30),
})
```

- 模型只写 `ops` 和 `rationale`。服务端在登记提案时补全每项的 `id`（`o1…`）、`before`（基础版本中被修改字段的原值）和 `baseRevision`。
- **提案中不允许出现的修改**：发布文案和 Hashtag 走已有的 L2 `update_publish_copy`；参考图上传和删除由用户在页面操作；三视图确认是 L1 工具。
- 纯函数 `applyDraftPatch(draft, patch, { selected, images, durationSec })` 放在 shared，前后端共用，逐项返回 `applied | conflict | invalid` 与原因：
  - **字段级修改**：当前值不等于 `before` 时判为 `conflict`。用户可选择保留自己的修改或用提案覆盖。
  - **结构性修改**（insert、remove、move、retime）：只在 `draftRevision === baseRevision` 时可用，否则整项标为 `stale`，提示用户让助手基于最新草稿重新提案。
  - 应用后用 `SubmittedShotsSchema` 和时间轴连续性（首尾相接、合计等于 `durationSec`）校验结果，不通过则整份提案不可应用。
- `materialNeed.upsert` 不写草稿，应用时调用现有的 `PUT /video-generations/:id/material-needs`。

### 4.4 会话作用范围（home 模块）

- `assistant_conversations` 新增 `scope_kind varchar(32) not null default 'global'` 与 `scope_id uuid null`，加索引 `(workspace_id, scope_kind, scope_id)`。
- 新接口 `PUT /api/v1/assistant-conversations/scopes/video-generations/:generationId`：取得或创建该任务的会话，同一任务只保留一个会话，返回会话详情。
- 首页列表接口默认只返回 `global` 会话。
- 发送消息前，前端先保存本地未保存的修改（`PUT draft`），保证 Agent 读到的就是屏幕上的内容。
- 回答任务按作用范围选择工具集和提示词：
  - `global` 会话保持原样。
  - `video_generation` 会话只加载 4.5 中的工具，以及 `search_knowledge`。

### 4.5 工具（视频作用范围）

工具名、分级、中文名定义在 shared 的 `AssistantToolName`、`ASSISTANT_TOOL_TIERS`、`ASSISTANT_TOOL_LABELS`，新增分级 `proposal`。

| 分级 | 工具 | 调用的 video 服务 | 说明 |
| --- | --- | --- | --- |
| read | `get_video_draft` | `VideoDraftService.getForAssistant` | 精简后的草稿：镜头编号、时间、画面、字幕、配图别名、设置 |
| read | `list_video_images` | `VideoDraftService.listImageAliases` | 别名、名称、类别、来源（上传 / AI / 素材库）、已缓存的逐图描述 |
| read | `get_production_review` | `VideoGenerationService` | 审核结论、分数、按素材 / 剧本 / 运镜分组的意见，以及是否为当前版本 |
| read | `list_material_needs` | 素材需求服务 | 需求、状态、版本 |
| read | `get_product_views` | 三视图服务 | 是否已确认、当前版本 |
| read | `preview_clip_plan` | `VideoProductionService.previewClips` | 复用 `clip-preview`，返回新生成与复用的段数及计费秒数 |
| proposal | `propose_video_draft_patch` | `VideoDraftService.validatePatch` | 校验并补全 `before`，登记为提案；同一会话中新提案会让未处理的旧提案变为 `superseded` |
| L1 | `submit_production_review` | `VideoProductionService.submitReview` | 用当前草稿版本提交生成前审核 |
| L1 | `analyze_material_needs` | 素材需求服务 | 请 Agent 分析素材需求，结果为待确认项 |
| L1 | `confirm_product_views` | 三视图服务 | 确认当前三视图，需要用户明确指令 |
| L1 | `adopt_material_version` | 素材版本服务 | 采用已生成的素材版本，不产生费用 |
| L2 | `generate_material_images` | 素材需求服务 | 生成所选需求的素材图 |
| L2 | `refine_material_image` | 素材版本服务 | 按说明继续优化某张素材图 |
| L2 | `regenerate_product_views` | 三视图服务 | 重新生成三视图 |
| L2 | `start_clip_run` | `VideoProductionService.submitClipRun` | 只能点击卡片确认；预检要求 `productionReviewCurrent`，卡片附生成计划与计费秒数；确认时再次核对 `draftRevision` 与审核版本，不符则失败并提示重新审核 |

- 工具调用状态新增 `proposed`、`applied`、`partially-applied`、`dismissed`、`superseded`、`stale`。
- 新接口 `PATCH /api/v1/assistant-messages/:id/tool-calls/:toolCallId/proposal`，请求体为 `{ decision: applied | dismissed, appliedOpIds, draftRevision }`，只记录结果；草稿的真正写入走 video 的 `PUT draft`。记录沿用 `tool_calls_revision` 乐观锁。
- 下一轮对话时，提案结果（已应用哪些项、跳过哪些项）作为工具结果回传给模型，让 Agent 知道用户的选择。

### 4.6 提示词与上下文

`assistant-prompt.ts` 新增视频作用范围的段落：

- **任务要点**：文案、时长、画幅、投放位置、市场、输出语言、内容风格与画面风格、外贸预设、角色卡名称。
- **当前草稿摘要**：每个镜头一行，最多 40 镜；超出时只列编号与时间，需要时由 Agent 调用 `get_video_draft`。
- **约束**：
  - 字幕使用输出语言。
  - 负面提示词保留 `on-screen text, subtitles, captions, watermark`。
  - 除非用户要求，不改动时间轴。
  - 外贸事实红线沿用 `script-trade-prompt.ts`。
  - 不编造参数，缺少事实时先问用户。
  - 修改只能通过 `propose_video_draft_patch` 提出。
- **审核意见与未处理建议**。
- **图片别名**：只列别名与名称，描述由工具按需读取。

### 4.7 图片别名

- `video_reference_images` 新增 `seq int`，在同一生成任务内递增，删除后不复用。为历史数据按 `created_at` 回填。
- 别名规则：
  - 普通参考图：`R{seq}`。
  - 素材拓展生成的图（`origin = ai_generated`）：`M{seq}`。
  - 首帧图：`F`。
  - 已确认的三视图：`V`。
- `VideoDraftService.resolveImageAlias(generationId, alias)` 负责校验归属，并转换为 `VideoShotResource`。别名不存在或图片已删除时，该项标为 `invalid`。
- 用户在对话里上传图片时，走现有的 `POST .../reference-images`，上传成功后前端在消息中插入 `@R10`。

### 4.8 跟进消息

- video 新增领域事件 `video.production-review.settled`（`{ generationId, draftRevision, error }`），在 worker 中审核回写后发布。
- 首页新增 `assistant-draft-follow-up.service.ts` 订阅该事件，在该任务的会话中追加审核结论摘要，以及“是否按意见修改”的建议。消息 id 由事件派生，保证只跟进一次。
- 原有的 `video.script.settled` 跟进不变：它仍然发到创建任务时所在的首页会话。如果该任务已经有视频会话，就同时发一条到视频会话。

## 5. 前端设计（apps/web）

### 5.1 组件拆分（遵守 features 不互相引用的规则）

| 位置 | 内容 |
| --- | --- |
| `components/assistant/` | 从 `features/home/components` 上移的通用组件：`ChatMessages`、`ChatComposer`、`AssistantMessageItem`、`AssistantToolTrace`、`AssistantToolTicketCard`、`assistant-tools`、`chat-placeholder`。首页改为从这里引用 |
| `features/video-studio/api/draft.api.ts` | `useVideoDraft`、`useSaveVideoDraft`、`useDraftRevisions`、`useRestoreDraftRevision` |
| `features/video-studio/api/draft-copilot.api.ts` | 获取作用范围会话、发送消息、轮询、确认待确认单、记录提案结果 |
| `features/video-studio/draft-patch-view.ts` | 纯函数：把提案转换为按镜头分组的差异行，并统计已选数、冲突数 |
| `features/video-studio/components/DraftCopilotDrawer.tsx` | 右侧抽屉（宽 440，可收起，状态记在本地存储）：上下文标签、消息、快捷指令、输入框（支持 @ 引用镜头和图片、上传图片） |
| `features/video-studio/components/ProposalCard.tsx` | 提案卡片：摘要、项数、基础版本、冲突数，以及“在分镜中查看 / 全部应用 / 放弃” |
| `features/video-studio/components/ProposalDiffBar.tsx`、`ShotDiffRow.tsx` | 分镜差异模式：顶部操作条，每项一个复选框，显示删除与新增对照，冲突项提供“保留我的 / 用提案覆盖” |
| `features/video-studio/components/DraftHistoryModal.tsx` | 历史版本：来源标签、摘要、对比、恢复 |
| `features/video-studio/hooks/useDraftEditor.ts` | 统一的本地草稿状态：加载、修改标记、保存（带 `draftRevision`）、应用提案、撤销（恢复到上一版本） |

### 5.2 交互细节

- **入口**：页头的“✦ 创作助手”按钮；在脚本、素材与分镜、审核与优化三个阶段可用。生成镜头和剪辑阶段只读显示，输入框提示“生成中不能修改草稿”。
- **发送消息**：本地有未保存的修改时，先自动保存，再发送消息。保存冲突（409）时提示用户刷新后合并。
- **查看提案**：分镜区进入差异模式，涉及的镜头置顶并高亮，其余镜头折叠。处于差异模式时禁止手动编辑分镜，避免状态交叉。
- **应用**：在本地执行 `applyDraftPatch`，保存为新版本（`source = copilot`），再记录提案结果。提示条显示“已应用 … 生成前审核已失效 [撤销]”。撤销即恢复到上一版本。
- **审核状态**：草稿版本变化后立即把审核标签显示为“已失效”，与现有的 `contentModified` 逻辑合并。
- **加载、空数据、错误三种状态**：会话加载失败时显示重试按钮；没有消息时显示快捷指令引导；回答失败时沿用现有的“重新回答”。

## 6. 分阶段实施

### P0 草稿基础（约 3 天）

1. shared：
   - `schemas/video-draft.schema.ts`：`VideoDraftSchema`、`SaveVideoDraftRequestSchema`、`VideoDraftRevisionSchema`。
   - `ErrorCode.DRAFT_REVISION_CONFLICT`。
   - 补充测试。
2. server：
   - 迁移：`draft_revision`、`video_draft_revisions`、`video_reference_images.seq` 及回填。
   - `studio/video-draft.service.ts`（读取、保存、版本、恢复、清理）、`video-draft.mapper.ts`、`video-drafts.controller.ts`。
   - 把脚本 worker、定向优化、production-reviews 的草稿写入统一改为经过 `VideoDraftService.write`。
3. web：用 `useDraftEditor` 改造现有的分镜编辑与“保存草稿 / 提交审核”，接入历史版本弹窗。
4. 测试：
   - 保存时版本冲突。
   - 执行中拒绝保存。
   - 各个写入来源都会生成快照。
   - 恢复会生成新版本。
   - 旧客户端不传 `draftRevision` 时审核行为不变。
   - 队列任务的过期判断不受草稿保存影响。

**验收**：不经过审核也能保存草稿；刷新后草稿保留；历史版本可对比、可恢复；现有生成链路的回归测试全部通过。

**实施状态（已完成）**，与上面的设计有三处调整：

- 写草稿的路径没有全部改为调用 `VideoDraftService.write`。各路径（脚本 worker、定向优化、送审、生成提交、素材与角色自动绑定）沿用各自的条件更新，在同一条 UPDATE 里用共用的 `draftRevisionBump` 让版本号加 1，写入成功后调用 `VideoDraftHistoryService.record` 保存快照。这样不改变各路径现有的状态条件与 `attempt` 过期判断。
- 送审仍然一次提交草稿内容，只是多带 `draftRevision`；没有拆成“先 PUT draft、再送审”两步，避免两次请求之间被其他写入插入。
- 图片别名所需的 `video_reference_images.seq` 推迟到 P1（只读工具首次使用别名时一起做）。

### P1 会话作用范围与只读工具（约 3 天）

1. shared：`AssistantConversationScope`、新工具名与 read 工具入参 schema。
2. server：
   - 迁移：会话增加作用范围列。
   - 作用范围会话接口；首页列表过滤。
   - `assistant-reply.service` 按作用范围选择工具集和提示词。
   - 实现 6 个 read 工具和别名解析。
3. web：上移通用对话组件；实现 `DraftCopilotDrawer`（只能问答）。
4. 测试：
   - 作用范围会话的唯一性。
   - 工具集隔离：视频会话调用全局工具时被拒绝。
   - 别名只能解析本任务的图片。
   - 提示词中不出现图片 id 和存储位置。

**验收**：在视频页可以问“第 3 镜用了哪张图”“审核扣分在哪”“现在生成要花多少秒”，并得到基于真实数据的回答。

**实施状态（已完成）**，说明与调整：

- 迁移 `1799000000000-AssistantScopesAndImageSeq`：会话增加 `scope_kind`、`scope_id` 与部分唯一索引（同一任务只有一个创作助手会话）；`video_generations.image_seq` 与 `video_reference_images.seq`（回填 + 唯一索引 + 触发器分配编号），用于 `R{seq}` 别名。
- 作用范围会话接口为 `PUT /assistant-conversations/scopes/video-generations/:generationId`（首次调用时创建，之后返回同一会话）；首页会话列表只返回首页会话。
- 视频会话的回答固定没有跳转建议（`actions` 为空）。
- 通用组件除计划中的 4 个外，还上移了 `AssistantMessageItem`、`assistant-tools`（判断回答状态、能否重新回答）和 `chat-placeholder`（输入框【…】参数）。首页的 `AssistantActionList` 留在 `features/home`。
- 抽屉发送前先保存未保存的修改；分镜页不能保存时照常发送，并提醒用户助手看到的是已保存的版本。
- mock 工具规划增加了草稿只读工具的关键词规则，不配置模型时也能在页面上看到工具轨迹。
- `preview_clip_plan` 沿用现有的生成预估规则：生成前审核没有通过时返回“请先完成审核”，助手据此说明原因，不会自行编造秒数。

界面验收（临时库、mock Agent，浏览器面板约 727px 宽）：在 `/video-production?generation=…` 打开抽屉后，3 个推荐问题分别调用了 `get_video_draft`+`list_video_images`、`get_production_review`、`get_video_draft`+`preview_clip_plan`；改动第 3 镜后直接提问，草稿先保存为版本 2，工具读到的也是版本 2；Esc 能关闭抽屉，重新打开后对话记录还在；首页会话列表里看不到这个会话；页面没有报错。

### P2 提案与应用（约 5 天）

1. shared：
   - `DraftPatchSchema` 与 `applyDraftPatch`、`diffDraft`（生成历史摘要）。
   - 测试覆盖所有 op、冲突、过期和时间轴校验。
2. server：
   - `propose_video_draft_patch`（校验、补全 `before`、标记旧提案为 `superseded`）。
   - 新增 `proposal` 分级的处理分支。
   - 提案结果接口；把提案结果回传给下一轮对话。
3. web：`ProposalCard`、差异模式、逐项勾选、冲突处理、应用与撤销。
4. 测试：
   - 模型输出越界（镜头号不存在、别名无效、时长不合计）时提案为 `invalid`，错误回传给模型。
   - 两份提案先后应用。
   - 应用期间用户在另一个标签页保存（409）。
   - 部分应用。

**验收**：原型 01 和 02 的完整流程可以走通；每次应用都生成历史版本并可撤销；审核标签同步变为已失效。

**实施状态（已完成）**，说明与调整：

- 修改项共 9 种：`script.update`、`shot.update`、`shots.retime`、`shot.insert`、`shot.remove`、`shot.move`、`shot.bindImage`、`shot.unbindImage`、`clipSettings.update`。没有实现 `materialNeed.upsert`，登记素材需求留到 P3 与素材工具一起做；`shot.update` 不包含 `entryGuide`（首帧引导仍在素材准备中设置）。
- 历史摘要沿用 P0 的草稿版本对比，没有单独实现 `diffDraft`；应用保存的版本来源为“创作助手”（`source = copilot`）。
- `stale` 不是工具调用状态，而是逐项预演结果（`applied | conflict | invalid | stale | skipped`）。草稿版本变化后，结构性修改项标为已过期、不能勾选；字段冲突项默认不勾选，用户可以选择用提案覆盖自己的修改。工具调用状态只新增 `proposed`、`applied`、`partially-applied`、`dismissed`、`superseded`。
- 同一条回答里多次提案只保留最后一份；新回答登记了提案后，同一会话中之前未处理的提案改为 `superseded`。
- 应用顺序：先保存未保存的修改，再确认提案仍为待处理，在本地执行 `applyDraftPatch`，经 `PUT /video-generations/:id/draft` 保存（保存失败时，例如 409 草稿已在别处修改，只提示原因，不记录结果），最后调用 `PATCH /assistant-messages/:id/tool-calls/:toolCallId/proposal` 记录结果。撤销调用恢复历史版本接口回到应用前的内容（生成新版本，不删除历史）。
- 差异模式没有把镜头置顶，而是用审阅面板替换分镜标签页：按镜头分组列出修改项（原值删除线、新值高亮），审阅期间不能手动编辑分镜。宽屏（xl 及以上）时抽屉与审阅面板并排；窄屏进入审阅时收起抽屉。
- mock 工具规划增加了常见修改说法（字幕、画面、标题、配图、移动、删除镜头）的规则，不配置模型时也能走通流程。

界面验收（临时库、mock Agent，浏览器面板约 727px 宽；面板不能调整宽度，宽屏并排布局未在浏览器中验证）：在 `/video-production?generation=…` 的创作助手中发送“把第 2 镜字幕改成 …，删除第 3 镜”，回答下出现 2 项提案卡片；进入差异审阅，取消“删除镜头 3”后应用所选（1），草稿保存为版本 2，提示条显示“已应用提案中的 1/2 项修改”与“生成前审核已失效”，历史版本中版本 2 来源为“创作助手”，审核标签显示“内容有变化，需要重新审核”，卡片显示“部分应用”；撤销后草稿恢复为版本 1 的内容；连续两条修改请求后前一份提案显示“已被新提案取代”；放弃与全部应用分别记为“已放弃”“已应用”；页面没有报错。

### P3 素材、审核与生成（约 4 天）

1. server：
   - 实现 L1 工具 `submit_production_review`、`analyze_material_needs`、`confirm_product_views`、`adopt_material_version`。
   - 实现 L2 工具 `generate_material_images`、`refine_material_image`、`regenerate_product_views`、`start_clip_run`，以及各自的预检和风险提示（含计费秒数）。
   - 把 `start_clip_run` 加入 `ASSISTANT_CLICK_CONFIRM_ONLY_TOOLS`。
   - 新增 `video.production-review.settled` 事件及跟进服务。
2. web：待确认单展示生成计划表；待确认单失效（草稿或审核版本已变化）时显示原因。
3. 测试：
   - L2 确认时草稿版本已变化，执行失败且不提交付费任务。
   - 重复确认只执行一次。
   - 审核完成后只跟进一次。
   - 文字回复“确认执行”不会提交生成镜头。

**验收**：原型 03 的流程可以走通；所有付费调用都有对应的待确认单记录。

### P4 打磨（约 2 天）

- 按需描述图片：图片没有缓存描述时，Agent 可调用 `describe_video_images`（read，限流，每轮最多 4 张），复用生成前审核的观察缓存。
- 日志：提案生成、应用、冲突、过期的次数，带 `generationId`，用于评估采纳率。
- 文档：更新 `apps/server/src/modules/video/README.md`、`apps/server/src/modules/home/README.md`、根目录 `README.md`、`docs/video-studio.md` 与 Swagger 注解。

## 7. 依赖边界自查

- `home → video`：只调用 video 导出的 `VideoDraftService`、`VideoGenerationService`、`VideoProductionService`，以及素材与三视图的对外服务。需要在 `video.module.ts` 的 `exports` 中补充，并同步 AGENTS.md 第 4 节表格中 `home` 一行的说明。
- `video` 不引用 `home`；跟进消息走领域事件。
- 前端 `features/video-studio` 不引用 `features/home`，通用对话组件上移到 `components/assistant`。
- 提案的纯函数在 shared，不依赖 React 或 Nest。

## 8. 风险与应对

| 风险 | 应对 |
| --- | --- |
| 模型给出的修改格式不对或越界 | 先用 shared schema 和 `applyDraftPatch` 预演，失败时把原因回传给模型重试（占用工具循环步数），不会登记到用户界面 |
| 用户和 Agent 同时修改 | 字段级比较 `before` 判断冲突，结构性修改要求版本一致；保存使用乐观锁 |
| 长片镜头很多，上下文过长 | 提示词只放摘要，详情按镜头范围通过工具读取；单份提案最多 30 项 |
| 撤销与审核状态不一致 | 审核是否有效只由草稿摘要和审核记录比对得出，撤销也是生成新版本，不需要特殊处理 |
| 付费误触发 | 生成镜头只能点击确认，确认时再次核对草稿版本和审核版本 |

## 9. 提交前检查

每个阶段完成后，在仓库根目录运行 `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`，并按 knowframe-review 流程做界面验收（原型中的四个场景各走一遍）。

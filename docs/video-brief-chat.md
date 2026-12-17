# 对话创建脚本设计

## 1. 目标

在视频生成工作台的「新建脚本」弹窗中，除表单填写外提供「对话创建」：用户与助手对话，助手把信息整理进「脚本要点」卡片（参数与新建表单相同），并提出 2～3 个创意方向。用户确认后创建生成任务，所选方向与补充要求写进脚本提示词。创建后对话不中断，转为该任务的创作助手会话，在生成工作台继续使用。

## 2. 已确定的原则

| 编号 | 原则 |
| --- | --- |
| B1 | **Agent 不创建任务。** 助手只整理要点和提出创意方向，任务只在用户点击「确认创建」后由前端调用新建接口创建 |
| B2 | **要点提案直接生效。** `propose_video_brief` 与 `propose_creative_directions` 的结果直接写入会话上的要点卡片，不需要逐项审阅；字段标注来源（对话提取 / 手动 / 默认），用户可随时在卡片上修改 |
| B3 | **新增 `creativeBrief` 字段。** 选定的创意方向在前、补充要求在后，由 `composeCreativeBrief` 组成（最多 2000 字），保存在生成任务上，写脚本和重写脚本时都保留 |
| B4 | **会话作用范围单向转换。** 新建脚本会话的作用范围为 `video_brief`；任务创建后通过 `PATCH :id/scope` 转为该任务的 `video_generation` 会话，消息保留，只能转换一次，不能转回 |
| B5 | **图片留在浏览器。** 产品原图与首帧图只保存在浏览器，要点状态只记录 `hasImage` / `hasFirstFrame`；点击「确认创建」时随 multipart 表单上传 |
| B6 | **事实红线优先。** 创意要点放在脚本提示词的事实红线之后、企业画像与爆款规律之前：不得违背事实红线，但优先于画像与爆款规律；创意方向中的产品事实必须来自用户提供的内容或知识库资料 |

## 3. 流程

1. 打开「对话创建」时调用 `POST /assistant-conversations/scopes/video-briefs` 新建会话，可带入表单已填的内容；会话 id 按企业记在当前标签页，重新打开时继续。
2. 用户发消息时附带要点卡片当前内容（`brief`），服务端以它为准；回答在队列中执行，前端轮询会话详情，回答结束后以会话详情中的要点为准。
3. 用户在卡片上的修改延迟调用 `PUT /assistant-conversations/:id/brief` 保存，不触发回答；回答执行中返回 409。
4. 「确认创建」：前端用 `validateVideoBrief` 校验，通过后组装 multipart 表单（含图片与 `creativeBrief`）调用 `POST /video-generations`，再调用 `PATCH /assistant-conversations/:id/scope` 转换会话。转换失败只提醒，不阻止进入新任务。

## 4. 接口

| 方法与路径 | 请求 | 返回 | 说明 |
| --- | --- | --- | --- |
| `POST /api/v1/assistant-conversations/scopes/video-briefs` | `{ brief? }` | 会话详情 | 新建新建脚本会话，没有消息，标题为“新建脚本”直到发送第一条消息 |
| `PUT /api/v1/assistant-conversations/:id/brief` | `{ brief }` | 会话 | 保存卡片修改，只限新建脚本会话，回答执行中返回 409 |
| `POST /api/v1/assistant-conversations/:id/messages` | `{ content, timeZone, brief? }` | 会话详情 | 发送消息；`brief` 只在新建脚本会话中接受 |
| `PATCH /api/v1/assistant-conversations/:id/scope` | `{ scope: 'video_generation', scopeId }` | 会话 | 转为任务的创作助手会话；任务不存在返回 404，该任务已有创作助手会话返回 409 |
| `POST /api/v1/video-generations` | multipart，新增 `creativeBrief` | 生成任务 | 与表单创建同一接口，`creativeBrief` 可省略 |

## 5. 数据库

迁移 `1799500000000-VideoBriefChat`（加列的表同步重建工作空间视图，`down` 删除两列）：

| 表 | 列 | 说明 |
| --- | --- | --- |
| `video_generations` | `creative_brief text null` | 对话创建时确认的创意方向与补充要求；表单创建或旧任务为空 |
| `assistant_conversations` | `brief jsonb null` | 新建脚本会话的要点状态（字段值、来源、创意方向与是否已附图片）；其他作用范围为空，转为任务会话后保留原值 |

## 6. 工具

新建脚本会话（`video_brief`）提供的工具见 `ASSISTANT_SCOPE_TOOLS[video_brief]`：

| 工具 | 级别 | 作用 |
| --- | --- | --- |
| `get_video_brief_options` | 只读 | 查看创作模板、外贸预设与选项、风格预设、投放位置、市场、语言、画幅、时长范围、镜头生成设置，以及本企业行业采集配置与角色卡的 id 和名称 |
| `propose_video_brief` | 提案 | 把字段合并到要点（来源记为对话）；自由创作时清除外贸字段；本次修改引入不合法的值时整次拒绝，结果列出改动字段与创建前缺少的内容 |
| `propose_creative_directions` | 提案 | 提出 2～3 个创意方向，替换原有方向并清空已选方向，由用户选择 |
| `search_knowledge` | 只读 | 知识库检索 |
| `list_audience_personas` | 只读 | 用户画像 |
| `list_social_videos` | 只读 | 爆款内容 |

后端实现：`apps/server/src/modules/home/tools/video-brief.tools.ts`（工具）、`apps/server/src/modules/home/assistant/video-brief.service.ts`（要点读写）、`apps/server/src/modules/home/assistant/video-brief-prompt.ts`（提示词）、`apps/server/src/modules/video/studio/video-brief-options.service.ts`（创建选项与角色校验）。

## 7. 前端

位于 `apps/web/src/features/video-studio`：

| 文件 | 职责 |
| --- | --- |
| `api/video-brief-chat.api.ts` | 新建、读取、发送消息、重新回答、保存要点与转换会话的接口与 Query hooks |
| `video-brief-view.ts` | 要点卡片的纯函数：分组、取值与默认值展示、来源标签、缺项字段、卡片修改、转为表单草稿、组装 multipart 表单、新建方式与会话 id 的浏览器记忆 |
| `hooks/useBriefChatCreate.ts` | 对话创建控制器：会话、要点本地状态、图片附件、延迟保存、确认创建与会话转换 |
| `components/BriefChatCreate.tsx` | 对话创建主体：左侧对话，右侧要点卡片、创意方向与创建操作 |
| `components/BriefChatPanel.tsx` | 对话区：开场问题、消息列表、重新回答与“重新开始” |
| `components/BriefAttachments.tsx` | 产品原图与首帧图附件（只留在浏览器） |
| `components/BriefSummaryCard.tsx` | 脚本要点卡片：按分组展示字段并高亮缺项 |
| `components/BriefFieldRow.tsx` | 要点字段行：取值、来源标签与编辑入口 |
| `components/BriefFieldEditor.tsx` | 单个字段的编辑控件，选项与新建表单一致 |
| `components/CreativeDirectionList.tsx` | 创意方向列表：选择、取消与“换一批方向” |
| `components/BriefCreateFooter.tsx` | “在表单中调整”与“确认创建” |
| `components/ScriptCreateSwitch.tsx` | 「表单填写 \| 对话创建」切换 |
| `canvas/NewScriptModal.tsx` | 工作台新建脚本弹窗，创建成功后切换到新任务 |

共享契约见 `packages/shared/README.md` 的“对话创建脚本”一节。

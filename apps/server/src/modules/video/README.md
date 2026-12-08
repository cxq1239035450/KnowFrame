# video — ③ 生成视频

模块包含两部分：**视频工作室**（`studio/`）：用户直接提交文案和参考图片，异步检索知识库、生成脚本并交给 bot 校验，编辑后渲染成片，并对成片进行多维度评分，成片可发布到社媒平台并同步数据（`publish/`）；以及**视频分析**（`analysis/`）：上传参考 / 竞品视频，抽帧交给 Agent 结构化分析，经 bot 校验后提交知识库入库审批。（原先由任务编排驱动的“脚本 → 分镜 → 镜头 → 配音 → 合成 → 质检”制作流水线已移除。）

## 结构

| 位置 | 职责 |
| --- | --- |
| `media/` | 成片渲染器（`VIDEO_RENDERER` 选择 mock / ffmpeg / remotion），FFmpeg 参数以数组传入 |
| `entities/` | 工作室实体：`video_generations`（生成任务，含关联行业 `topic_id`、发布文案与推荐 Hashtag、创作依据、参考资料引用 `citations` / `persona_citation` / `trend_citation` 与脚本校验字段）、`video_renders`（成片，`sha256` 唯一）、`video_ratings`（评分，`(render_id, rater_id)` 唯一）、`video_analyses`（视频分析，`sha256` 不唯一：同一视频可以带不同关注点多次分析）、`video_publications`（发布记录，`(render_id, placement)` 唯一，含最新数据）、`video_publication_snapshots`（每次同步的数据快照） |
| `dto/video-studio.dto.ts`、`dto/video-publication.dto.ts` | 工作室与视频发布接口 DTO，schema 来自 `@knowframe/shared` |
| `studio/script-prompt.ts`、`studio/script-normalize.ts` | 纯函数：脚本提示词（行业版位画像、爆款规律、知识库资料、投放平台说明，发布文案 / Hashtag / 创作依据要求）、Agent 输出与用户编辑的规范化（镜头时间轴、时长对齐、Hashtag 与创作依据规整） |
| `studio/rating-summary.ts`、`studio/media.util.ts` | 纯函数：评分汇总；图片 / 视频格式识别与 Range 解析 |
| `studio/video-generation.service.ts` | 生成任务的创建（可关联行业）、查询、重新生成脚本、提交渲染、修改发布文案与 Hashtag |
| `studio/video-studio-job.service.ts` | 执行脚本与渲染步骤（读取行业版位画像、爆款规律与知识库资料后由 Agent 写脚本，渲染器出片，成片按 `sha256` 去重登记） |
| `studio/video-studio.processor.ts` | `video-studio` 队列处理器（并发 1），只在 `video-worker.module.ts` 中注册 |
| `studio/video-rating.service.ts` | 成片列表与上传、成片媒体读取、评分提交（upsert）、评分列表与汇总 |
| `studio/*.controller.ts` | 工作室 HTTP 接口，只做参数接收与返回 |
| `studio/script-knowledge.ts` | 纯函数：由文案、修改意见与投放目标拼出知识库检索词，把检索结果格式化为带 `[K1]` 编号的参考资料，把行业版位画像 `[P1]` 与爆款规律 `[T1]` 格式化为带匹配说明的段落，并列出可引用的编号 |
| `studio/script-review-material.ts`、`studio/video-script-review.service.ts` | 脚本 bot 校验：组织校验材料，提交与执行 `video-review` 队列中的脚本校验 |
| `studio/media-response.ts` | 带 Range 的媒体响应（成片与分析视频共用） |
| `analysis/` | 视频分析：上传与标题（`analysis-upload`）、ffprobe / 抽帧参数与时间点（`video-frames`）、抽帧器（`video-frame-extractor`）、提示词与规范化（`analysis-prompt`、`analysis-normalize`）、校验材料与入库内容（`analysis-material`）、服务、执行服务、校验服务、处理器与控制器 |
| `review/` | `video-review` 队列：任务数据与 jobId（`video-review.jobs`）、处理器（并发 2，分派脚本校验与分析校验） |
| `overview/` | 首页概览（对外导出 `VideoOverviewService`，模块只导出这一个服务）：视频生成、成片、已发布与累计播放、视频分析数量，失败与待渲染事项，最近生成 / 分析动态与按成片合并的发布动态，近 7 天生成与发布趋势 |
| `publish/` | 视频发布：任务数据与 jobId（`video-publication.jobs`）、数据计算纯函数（`publication-metrics`）、映射、发布服务、数据同步服务、执行服务、`video-publish` 队列处理器与控制器 |

## 视频工作室

### 接口（`/api/v1`，Swagger 标签“视频工作室”）

| 方法与路径 | 说明 |
| --- | --- |
| `GET /video-studio/meta` | 当前脚本引擎、渲染引擎与发布引擎 |
| `POST /video-generations` | multipart：`inputText`、可选 `image`（PNG/JPEG/WebP）及时长、画幅、投放位置、市场、输出语言、可选的行业采集配置 `topicId`；文案与图片至少一项。返回 202，异步写脚本 |
| `GET /video-generations`、`GET /video-generations/:id` | 生成任务列表（分页）与详情，含 `running` / `interrupted` |
| `POST /video-generations/:id/script` | 重新生成脚本，可附 `revisionNote`；执行中返回 409 |
| `POST /video-generations/:id/render` | 提交渲染，可同时修改标题、脚本、镜头与提示词；没有脚本或执行中返回 409 |
| `PATCH /video-generations/:id/publish-copy` | 修改发布文案 `publishCopy` 与推荐 Hashtag `hashtags`（至少一项），返回生成任务；没有脚本或正在写脚本时返回 409 |
| `POST /video-generations/:id/script-reviews` | 重新提交脚本 bot 校验，返回 202；没有脚本或校验执行中返回 409 |
| `GET /video-generations/:id/image` | 读取参考图片 |
| `GET /video-renders` | 成片列表（分页），附评分次数与最近评分时间 |
| `POST /video-renders` | multipart 上传成片（MP4/MOV/WebM）；内容相同返回已有成片且 `created=false` |
| `GET /video-renders/:id/media` | 播放成片，支持单段 Range：200 完整、206 部分、416 无法满足 |
| `GET /video-ratings`、`POST /video-ratings` | 评分列表；提交评分，同一评分人对同一成片覆盖已有评分（`created=false`） |
| `GET /video-ratings/summary` | 评分汇总：各维度均分与分布、最强与最弱维度、高频标签、近期评语 |

### 状态流转

```text
pending → scripting → scripted → rendering → rendered
              ↘ failed（failedStage=script）  ↘ failed（failedStage=video）
```

- 不在执行中的任务都可以重新生成脚本；已有脚本时可以提交渲染。
- 每次提交一步都用条件更新 `WHERE id = ? AND attempt = <当前值>` 把状态推进到 `scripting` / `rendering` 并令 `attempt + 1`，提交成功后再投递队列；并发提交只有一个成功，其余返回 409。
- `running`：状态为 `scripting` / `rendering` 且当前 attempt 的队列任务仍在排队或执行。`interrupted`：状态为执行中但队列任务已不存在或已结束（例如 worker 中途退出），此时允许重新提交。
- worker 回写结果时带 `attempt` 与前置状态做条件更新，已被新提交取代的旧任务直接跳过，不覆盖新结果。

### 队列

- 队列 `video-studio`，任务名 `studio-script`、`studio-render`。
- `jobId = <generationId>-script-<attempt>` / `<generationId>-render-<attempt>`，任务数据为 `{ generationId, attempt, revisionNote? }`；渲染时的脚本修改在提交时已写入生成任务，不放进任务数据。
- 脚本与渲染耗时长、成本高，`attempts = 1` 不自动重试，失败后由用户决定是否重新提交；投递失败时生成任务直接标记为 `failed`。

### 存储 key

| 内容 | key |
| --- | --- |
| 参考图片 | `video-studio/generations/<generationId>/input.<ext>` |
| 渲染成片 | `video-studio/renders/<generationId>/attempt-<n>.mp4` |
| 上传成片 | `video-studio/uploads/<sha256>.<ext>` |

### 配置

| 变量 | 作用 |
| --- | --- |
| `AGENT_PROVIDER` | 脚本引擎（`mock` / `mastra`） |
| `VIDEO_SCRIPT_TIMEOUT_MS` | 单次脚本生成超时，默认 300000 |
| `VIDEO_RENDERER` | 渲染引擎（`mock` / `ffmpeg` / `remotion`），相关变量：`FFMPEG_PATH`、`FFPROBE_PATH`、`VIDEO_FONT_FILE`、`REMOTION_*` |
| `STORAGE_PROVIDER`、`STORAGE_LOCAL_DIR` | 媒体存储；`mock` 只存在进程内存中，API 与 worker 分进程运行时必须使用 `local` 等共享存储 |
| `API_RUN_WORKERS` | API 进程是否同时消费 `video-studio` 队列 |
| `VIDEO_SCRIPT_KNOWLEDGE_TOP_K` | 写脚本前检索的资料与作品条数，默认 5（视频分析另取一半）；0 表示不检索资料（画像与爆款规律仍会读取） |
| `RAKAZO_REVIEW_TIMEOUT_MS` | 单次 bot 校验超时，默认 900000（脚本校验与分析校验共用） |

### 知识库引用与行业情报

- 生成任务可关联一个行业采集配置（`topicId`）。写脚本前并行读取三类参考，任何一项读取失败都只记日志、少一份参考，不影响写脚本：
  - **行业版位画像 `[P1]`**：`KnowledgeSearchService.findPlacementPersona`，按投放位置对应的爆款版位（优先级顺序）、市场与语言，从已审批入库的画像（`kind = persona`）当前版本中挑一条；同行业优先，其次通用（未关联行业），不取其他行业的；匹配程度依次为版位 + 市场 + 语言、版位 + 市场、仅版位。
  - **爆款规律 `[T1]`**：`KnowledgeSearchService.findTrendSummary`，按同样的行业与版位规则取已审批的爆款规律总结（`kind = trend`）中最新的一条。
  - **知识库资料 `[K1]…`**：用文案、修改意见与投放目标拼出检索词，分类型检索资料与作品（`source`、`work`，取 `VIDEO_SCRIPT_KNOWLEDGE_TOP_K` 条）和视频分析（`analysis`，取一半，向上取整），按条目去重。没有文案时不检索。
- 只引用已审批入库的内容；画像与爆款规律以带匹配说明（行业、版位、市场、语言是否一致）的段落写入提示词，资料以 `[K1] 标题（来源）：摘录` 的形式写入。
- Agent 除脚本、分段与提示词外还要输出：**发布文案** `publishCopy`（不超过 150 个汉字或 300 个字符）、**推荐 Hashtag** `hashtags`（3–8 个，`#正文` 格式，规范化去重）、**创作依据** `creativeBasis`（采用的开场钩子、创作思路，以及参考的资料编号 `refs`，只保留本次提示词中实际提供的编号）。发布文案与创作依据缺失或不合法时置空，不让脚本失败。
- 本次实际参考的资料保存在 `video_generations.citations`（顺序对应 `[K1]…`）、`persona_citation`、`trend_citation`（条目 id、版本、标题、来源），随生成任务返回，满足“检索结果附带引用依据”。
- 脚本 bot 校验材料同样包含 `[P1]`、`[T1]`、`[K1]…`、发布文案、Hashtag 与创作依据。
- 发布文案与 Hashtag 可通过 `PATCH /video-generations/:id/publish-copy` 单独修改，不影响脚本、成片与脚本校验；重新生成脚本会用 Agent 的新结果覆盖。
### 脚本 bot 校验

- 脚本生成成功后、以及提交渲染时脚本有修改，都会自动提交一次校验；也可以通过 `POST /video-generations/:id/script-reviews` 手动提交。自动提交失败只记日志，不影响脚本或渲染。
- 提交时用条件更新 `WHERE id = ? AND script_review_attempt = <当前值>` 把校验置为 `pending` 并令次数 + 1（冲突时重读重试，最多 3 次），再投递 `video-review` 队列。
- 状态：`pending → running → completed`，重试耗尽后 `failed`。尚未提交过校验的生成任务对外返回 `scriptReview = null`；已提交但状态为空的历史数据按 `pending` 返回。`running` 字段表示当前次数的队列任务仍在排队或执行。
- **自动修订**：校验完成后，若 `VIDEO_SCRIPT_AUTO_REVISE_ENABLED=true`、生成任务仍处于 `scripted`、自动修订次数未达 `VIDEO_SCRIPT_AUTO_REVISE_MAX_ROUNDS`（默认 2），且评分表结论非 `pass` 或总分低于 `VIDEO_SCRIPT_AUTO_REVISE_MIN_SCORE`（默认 80），自动把评分表的总结与问题列表整理为 `revisionNote`，条件推进 `attempt + 1`、`autoRevisionCount + 1` 并投递新一轮 `studio-script` 重写任务；用户手动重新生成脚本时重置 `autoRevisionCount = 0`。

## 视频发布

成片（渲染或上传）可以一次选择多个投放位置发布到社媒平台，每个投放位置一条发布记录，发布后定期同步平台数据（播放、点赞、评论、分享、收藏、涨粉、平均观看时长、完播率、互动率）。当前只有 mock 发布能力：模拟上传耗时与按记录确定的失败，数据随发布时长确定性增长，用于演示。

### 接口（`/api/v1`，Swagger 标签“视频发布”）

| 方法与路径 | 说明 |
| --- | --- |
| `POST /video-publications` | `renderId`、`placements`（一个或多个投放位置）、可选 `caption` / `hashtags`（不传时取生成任务的发布文案与推荐 Hashtag）。返回 202：`items`、本次提交的 `submitted` 与保持不变的 `existing`（已发布或发布中） |
| `GET /video-publications` | 发布记录列表（分页），可按 `platform`、`placement`、`status`、`renderId` 筛选，`sort = recent / views / engagement` |
| `GET /video-publications/stats` | 数据汇总（筛选条件同列表）：各状态数量、播放与互动合计、互动率、按播放加权的完播率；数据只统计已发布且同步过的记录 |
| `POST /video-publications/metrics-syncs` | 同步数据：`ids` 指定记录（最多 100 条），不传时同步全部已发布记录；`staleOnly = true` 只同步超过 10 分钟未更新的。返回 `synced` / `failed` |
| `GET /video-publications/:id` | 详情，含 `running` / `interrupted` 与最近一次同步的数据 |
| `GET /video-publications/:id/trend` | 单条数据趋势：每次同步一个点，按时间正序，最多返回最近 200 个 |
| `POST /video-publications/:id/retries` | 重新发布失败或中断的记录，返回 202；已发布或发布中返回 409 |

### 状态与幂等

```text
publishing → published
     ↘ failed（重试耗尽或不可重试的错误，可重新发布）
```

- 同一成片同一投放位置只有一条记录（`(render_id, placement)` 唯一）；重复提交时已发布或发布中的保持不变，失败或中断（`publishing` 但队列中已没有对应任务）的在原记录上重新发布。
- 提交时用条件更新 `WHERE id = ? AND attempt = <当前值>` 推进到 `publishing` 并令 `attempt + 1`，成功后再投递队列；投递失败直接标记 `failed`。
- worker 只处理状态与 `attempt` 都与任务数据一致的记录，过期任务跳过；回写 `published` 时带前置状态做条件更新，随后首次同步数据作为趋势起点（失败只记日志）。
- 每次同步数据更新记录上的最新数据（`views`、`engagement_rate` 冗余存储用于排序），并追加一条 `video_publication_snapshots` 快照；同步只更新仍为已发布的记录，单条失败只计数不中断，同时请求 5 条。回写带上次同步时间做条件更新（与上次相隔不足 2 秒不写），并发或连点的同步只留一个快照。

### 队列

| 队列 | 任务名 | jobId | 说明 |
| --- | --- | --- | --- |
| `video-publish` | `publication-publish` | `<publicationId>-publish-<attempt>` | 并发 3；`attempts = 3`，指数退避；jobId 同时作为发布能力的幂等键 |

### 配置

| 变量 | 作用 |
| --- | --- |
| `PUBLISHER_PROVIDER` | 发布能力（目前只有 `mock`），`GET /video-studio/meta` 返回当前发布引擎 |
| `PUBLISHER_MOCK_DELAY_MS` | mock 模拟上传耗时，默认 4000 |
| `PUBLISHER_MOCK_FAILURE_RATE` | mock 按记录确定的不可重试失败比例（0–1），默认 0（设为大于 0 可演示失败与重新发布） |
## 视频分析

用户上传参考 / 竞品视频，worker 抽取关键帧交给 Agent 输出结构化分析，再交给 bot 校验并提交知识库入库审批。分析结果（`VideoAnalysisResultSchema`）按三个维度组织：

- **产品**：是否出现明确的产品（没有时名称、品类为空，卖点为空）、名称与品类、卖点、呈现方式、使用场景与目标人群。
- **剧本**：主题、开头钩子与手法、叙事结构（时间码段落及作用）、口播与文案要点、行动引导。
- **分镜**：根据关键帧推断的逐镜头列表（时间码、景别、运镜、画面、字幕/口播、转场），以及画面风格、声音（推断）与节奏。

另有总结、10–20 个简体中文内容标签（每个不超过 20 字，覆盖选题、形式、钩子、结构、画面风格、情绪、人群与卖点；只在详情页展示，不进列表、不参与筛选，也不写入入库正文）、可借鉴点与风险。`analysis-normalize` 规整 Agent 输出：时间码钳制到视频时长内并排序、丢弃无效段落与镜头、标签去 `#` 去重并截取上限，标签不足 10 个或缺少段落 / 镜头时分析失败。bot 校验材料中段落与镜头带 `[T0:03–0:08]` 时间码（有小数秒时精确到 0.1 秒，如 `T0:01.3–0:02.5`）并附标签；入库正文按三个维度输出可读 Markdown（分镜为表格）。

### 接口（`/api/v1`，Swagger 标签“视频分析”）

| 方法与路径 | 说明 |
| --- | --- |
| `GET /video-analyses` | 分析任务列表（分页，可按 `status` 过滤） |
| `POST /video-analyses` | multipart：`file`（MP4/MOV/WebM，按文件签名识别）、可选 `title`、`sourceUrl`、`note`（关注点）。返回 202，异步分析 |
| `GET /video-analyses/:id` | 详情，含 `running` / `interrupted`、分析结果、校验评分表与候选 id |
| `GET /video-analyses/:id/media` | 播放上传的视频，支持单段 Range |
| `POST /video-analyses/:id/runs` | 重新分析，返回 202；分析执行中返回 409 |
| `POST /video-analyses/:id/reviews` | 重新校验，返回 202；尚未完成分析或校验执行中返回 409 |

### 状态流转

```text
分析：pending → analyzing → analyzed
                    ↘ failed
校验（仅 analyzed 后）：pending → running → completed
                                     ↘ failed
```

- 提交分析用条件更新 `WHERE id = ? AND attempt = <当前值>` 推进到 `analyzing` 并令 `attempt + 1`，提交成功后再投递队列；投递失败直接标记 `failed`。
- worker 回写时带 `attempt` 与 `analyzing` 前置状态做条件更新；回写 `analyzed` 成功后自动提交校验，提交失败只记日志。
- 校验执行：bot 评分 → 把分析结果连同评分表提交知识库候选（`KnowledgeCandidateService.submit`，来源 `video-analysis`，`sourceKey = video-analysis:<analysisId>`，类型 `analysis`，分类 `video-analysis`）→ 条件回写评分表与 `candidateId`。先提交候选再标记完成：候选提交失败时任务重试，bot 与候选都按幂等键复用。是否入库由知识库模块的 Agent 评估与人工审批决定。

### 队列

| 队列 | 任务名 | jobId | 说明 |
| --- | --- | --- | --- |
| `video-analysis` | `analysis-run` | `<analysisId>-run-<attempt>` | 并发 1；`attempts = 1`，失败后由用户重新提交 |
| `video-review` | `studio-script-review` | `<generationId>-script-review-<reviewAttempt>` | 并发 2；`attempts = 2` |
| `video-review` | `analysis-review` | `<analysisId>-review-<reviewAttempt>` | 同上 |

bot 校验在外部服务中执行，单独使用 `video-review` 队列，避免排在 `video-studio`（并发 1，渲染可能长达数分钟）后面。

### 抽帧

- `analysis/video-frame-extractor.ts` 在每次分析独立的临时目录中写入视频，经 `media/process.util` 以数组参数调用 ffprobe 读取时长与尺寸，再在 `(i + 0.5) / n × 时长` 处逐帧抽取 JPEG（长边不超过 768 像素），结束后清理目录。时长未知时只取第一帧；片尾抽不到画面的帧跳过，一帧都没有时分析失败。
- 存储 key：`video-analysis/<analysisId>/source.<ext>`。

### 配置

| 变量 | 作用 |
| --- | --- |
| `VIDEO_ANALYSIS_TIMEOUT_MS` | 单次 Agent 分析超时，默认 900000 |
| `VIDEO_ANALYSIS_FRAME_COUNT` | 抽取的关键帧数（1–16），默认 8 |
| `FFMPEG_PATH`、`FFPROBE_PATH` | 抽帧使用的 ffmpeg / ffprobe |
| `MASTRA_VIDEO_ANALYSIS_ENGINE`、`RAKAZO_VIDEO_ANALYSIS_BOT` | 分析使用的 Agent 引擎、分析校验使用的 bot |

## 依赖

- 业务模块：`knowledge`（仅使用其导出的 `KnowledgeSearchService` 检索写脚本参考资料并读取行业版位画像与爆款规律、`KnowledgeCandidateService` 提交分析结果入库审批）。
- 接入能力：`storage`、`agent`（写脚本、Remotion 画面代码、分析视频）、`reviewer`（bot 校验）、`publisher`（发布与读取平台数据）。`tts`、`video-gen` 接口保留，当前没有调用方。

## 规划

接入真实 TTS 与视频生成模型后，可在视频工作室中加入自动配音与镜头生成，由 `media/` 渲染器合成成片。

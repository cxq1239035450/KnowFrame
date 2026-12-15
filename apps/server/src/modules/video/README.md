# video — ③ 生成视频

模块包含两部分：**视频工作室**（`studio/`）：用户直接提交文案和参考图片，异步检索知识库、生成脚本并交给 bot 校验，生成镜头交给视频剪辑，按选定版本与独立字幕轨合成成片，生成前可按审核意见补充素材、优化剧本或优化运镜，成片可发布到社媒平台并同步数据（`publish/`）；以及**视频分析**（`analysis/`）：上传参考 / 竞品视频或填写视频链接（含爆款内容自动拆解），按镜头抽帧交给 Agent 按剧本、运镜、产品与补充维度结构化分析，经 bot 校验后提交知识库入库审批。（原先由任务编排驱动的“脚本 → 分镜 → 镜头 → 配音 → 合成 → 质检”制作流水线已移除。）

## 长片调度与后期

- `POST /video-generations/:id/clip-runs` 可传 `parallelism`（1–3，默认 1）和 `autoEdit`。多路新提交必须有完整的 `approvedNewShotIndices`，企业预算和审核校验保持生效。先核对全部历史任务，再按 `previousClipId` 调度。失败停止取新段，等待已派发的工作收尾。企业内单任务锁、素材认领和查单去重仍然有效。
- 按章衔接由前端写入已有的 `entryGuide`。显式使用工业产品一致性设定时，智能分段和审核共用产品结构提示，独立章节不继承上一章动作。旧提示词和旧片继续按原请求匹配。
- 省略 `autoEdit` 时镜头任务按原逻辑停在待剪辑。传入对象时先保存剪辑快照并条件更新到 composing，沿用同一轮生成任务的队列锁。合成中断后只读取快照，合成失败可通过 `POST /video-generations/:id/compositions` 重试。剪辑中的 `finish` 与 `autoEdit` 都支持 titleCard、music、narration 三个可选布尔值，不改变付费素材请求。
- 包装在合成阶段执行：片头标题通过文本文件在首批次 `drawtext` 中一并烧录，免去对全片二次 `libx264` 重编码；音乐和旁白按绝对时间取样并以 `-c:v copy` 混入，开启旁白会降低原声与音乐音量。本地配音在启动视频编码前通过 `TTS_PORT` 按任务输出语种分批合成，自动跳过纯标点空句、裁去首尾冗余静音并支持 1.25 倍以内的弹性贴窗重采样，超出时快速失败返回而不空耗视频编码时间。未配置时拒绝要求配音的请求，避免先产生视频费用。自动合成不发布。

## 企业工作空间

脚本生成、视频分析、剪辑合成、成片评分和发布均使用当前企业的工作空间。创建任务时写入所属企业，队列任务携带 `workspaceId`。重试、失败回调和自动拆解沿用原企业。行业配置 `topicId` 与爆款内容 `socialVideoId` 必须在当前企业可见，否则返回 404。

上传成片按企业和文件内容哈希去重。不同企业上传同一文件时各自保存记录和文件，播放、评分与发布也各自独立。

## 结构

| 位置                                                                                     | 职责                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compose/`                                                                               | 成片合成器（`CLIP_COMPOSER`）：把 HappyWan 镜头素材按脚本时间轴裁切、缩放补边、拼接并按任务的 `captionsEnabled` 叠加字幕（关闭时不绘制字幕、不需要字体）；镜头带原生声音时保留原声，否则输出静音音轨；统一使用 FFmpeg（参数以数组传入）                                                                                                                                                                                                                                                                                             |
| `media/`                                                                                 | 旧成片渲染器（mock / ffmpeg / remotion，含静态图回退）；代码保留但不再接入渲染主链路，`process.util` 等工具仍被抽帧与合成器复用                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `entities/`                                                                              | 工作室实体：`video_generations`（生成任务，含关联行业 `topic_id`、发布文案与推荐 Hashtag、创作依据、参考资料引用 `citations` / `persona_citation` / `trend_citation` 与脚本校验字段）、`video_renders`（成片，上传的成片 `(workspace_id, sha256)` 唯一，生成任务渲染的成片 `(generation_id, sha256)` 唯一）、`video_ratings`（评分，`(render_id, rater_id)` 唯一）、`video_analyses`（视频分析，`sha256` 不唯一：同一视频可以带不同关注点多次分析）、`video_publications`（发布记录，`(render_id, placement)` 唯一，含最新数据）、`video_publication_snapshots`（每次同步的数据快照）、`video_image_observations`（生成前审核的逐图描述与素材对照缓存，`(workspace_id, kind, sha256, prompt_version)` 唯一） |
| `dto/video-studio.dto.ts`、`dto/video-publication.dto.ts`                                | 工作室与视频发布接口 DTO，schema 来自 `@knowframe/shared`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `studio/script-prompt.ts`、`studio/script-trade-prompt.ts`、`studio/script-normalize.ts` | 纯函数：脚本提示词（内容风格与画面风格、行业版位画像、爆款规律、知识库资料、投放平台说明，发布文案 / Hashtag / 创作依据要求；企业画像要点、外贸预设段落与外贸事实红线见 `script-trade-prompt.ts`）、Agent 输出与用户编辑的规范化（镜头时间轴、时长对齐、Hashtag 与创作依据规整）                                                                                                                                                                                                                                                                                                      |
| `studio/rating-summary.ts`、`studio/media.util.ts`                                       | 纯函数：评分汇总；图片 / 视频格式识别与 Range 解析                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `studio/video-generation.service.ts` | 生成任务对外入口（控制器、镜头恢复与首页对话使用）：重新生成脚本、定向优化、脚本初审与修改发布文案在此处理，创建、查询与生产提交委托下列服务 |
| `studio/video-studio-pipeline.service.ts` | 流水线推进的唯一入口：带 attempt 与审核版本条件更新到下一步骤后再投递 `video-studio`（脚本）/ `video-clips`（镜头）/ `video-compose`（手工合成）队列，投递失败标记失败 |
| `studio/video-generation-query.service.ts` | 工作室引擎信息、生成任务详情与分页列表（含 `productionReviewCurrent`）、参考图片定位与运行态查询 |
| `studio/video-generation-create.service.ts` | 创建生成任务（可关联行业与企业画像）：解析创作模板与外贸选项、识别并保存参考图片，提交脚本步骤 |
| `studio/video-production.service.ts` | 生成前审核、镜头预估、镜头 / 渲染提交与剪辑合成提交：核对草稿版本、三视图、首帧与审核后交给流水线 |
| `studio/video-studio-job.service.ts` | worker 侧 `video-studio` 队列任务入口：脚本任务交给脚本执行服务，镜头与合成任务交给渲染执行服务 |
| `studio/video-studio-job-state.service.ts` | worker 侧读取当前轮次的生成任务（过期任务跳过）与条件标记失败，脚本失败时发布 `video.script.settled` |
| `studio/video-script-job.service.ts` | 执行脚本步骤：取得参考资料后由 Agent 写脚本（长片按章节展开），或按审核意见定向优化 |
| `studio/video-script-references.service.ts` | 脚本参考资料：读取行业版位画像、爆款规律、知识库资料（资料与视频分析分开检索后去重）与企业画像，读取失败只降级不让脚本失败 |
| `studio/video-render-job.service.ts` | 执行镜头与合成步骤：复核审核版本后生成镜头、保存剪辑快照并合成成片，同一生成任务内成片按 `sha256` 去重登记，不同任务互不复用 |
| `views/`                                                                                 | 产品三视图设定图：任务数据、jobId 与存储 key（`product-view.jobs`）、映射、服务（查询 / 生成 / 上传替换 / 回选历史版本 / 确认，渲染读取已确认的设定图）、执行服务、`video-product-views` 队列处理器（并发 1）与控制器；实体 `video_product_views`（每张设定图一个版本，`(generation_id, view, round)` 唯一，`view` 固定为 `sheet`：一张图同时画出正面、侧面、背面）                                                                                                                                                                                                                   |
| `references/`                                                                            | 视频参考图：人工上传的首帧图（每个任务一张，再次上传替换）与参考图（最多 24 张）的查询、上传、改名、删除与读取；名称（可空，最多 40 字）只用于展示和关联分镜资源时的默认名称，不进入渲染快照；删除只删数据库记录，存储中的图片保留供已提交镜头的请求快照恢复；实体 `video_reference_images`（`asset_id` 记录从素材库取用的素材，取用时直接引用素材的同一存储文件）                                                                                                                                                                                                                                                                                            |
| `materials/`                                                                              | 素材拓展：任务数据、jobId、确定性参考图 id 与绑定纯函数（`material-need.jobs`）、映射、需求服务（查询 / 请 Agent 分析 / 保存待确认项 / 确认生成 / 删除）、版本服务（继续优化 / 采用版本 / 删除版本 / 读取版本图片）、需求分析、素材图与继续优化三个执行服务、`video-material-proposals` 与 `video-material-images` 队列处理器（各并发 1）与控制器；实体 `video_material_needs`（每项需求一行：目标镜头、用途、提示词、名称、来源、状态、生成次数、结果参考图 id、当前采用的版本号与只增不减的版本序号）与 `video_material_versions`（每个图片版本一行：版本号、基础版本、修改说明、状态与版本文件） |
| `clips/`                                                                                 | 镜头素材：生成计划纯函数（`clip-plan`：智能分组 / 逐镜头 / 整段三种生成方式与参考图 / 首帧两种引导方式的配图与提示词编号）、查询与复用服务、执行服务（`video-clips` 队列，提交前持久化、付费提交不重试）；实体 `video_clips`                                                                                                                                                                                                                                                                                                                                                                     |
| `studio/video-studio.processor.ts`                                                       | `video-studio` 队列处理器（并发 1），只在 `video-worker.module.ts` 中注册                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `studio/video-rating.service.ts`                                                         | 成片列表与上传（流式写入存储）、成片媒体定位、评分提交（upsert）、评分列表与汇总                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `studio/*.controller.ts`                                                                 | 工作室 HTTP 接口，只做参数接收与返回                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `studio/script-knowledge.ts`                                                             | 纯函数：由文案、修改意见与投放目标拼出知识库检索词，把检索结果格式化为带 `[K1]` 编号的参考资料，把行业版位画像 `[P1]` 与爆款规律 `[T1]` 格式化为带匹配说明的段落，并列出可引用的编号                                                                                                                                                                                                                                                                                                                                                                                                  |
| `studio/script-review-material.ts`、`studio/video-script-review.service.ts`              | 脚本 bot 校验：组织校验材料，提交与执行 `video-review` 队列中的脚本校验                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `studio/media-response.ts`、`studio/media-delivery.service.ts`                           | 媒体响应：存储可签名时 302 跳转，否则按 Range 流式写出（只读取请求范围，客户端中断时销毁读取流）；成片、分析视频、镜头素材与参考图片共用                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `studio/video-upload.ts`                                                                 | 视频上传的 multer 磁盘配置（系统临时目录）与检查：文件头识别格式、流式计算 sha256                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `analysis/`                                                                              | 视频分析：上传与标题（`analysis-upload`）、ffprobe / 抽帧参数与时间点（`video-frames`）、抽帧器（`video-frame-extractor`）、提示词与规范化（`analysis-prompt`、`analysis-normalize`）、校验材料与入库内容（`analysis-material`）、服务、执行服务、校验服务、处理器与控制器                                                                                                                                                                                                                                                                                                            |
| `video.events.ts`                                                                        | 对外发布的领域事件：`video.script.settled`（`{ generationId, error }`），脚本落定或脚本生成失败时在 worker 进程内发布，首页对话据此引导用户审核，已审版本才能创建渲染待确认单；`video.analysis.analyzed`（`{ analysisId, socialVideoId }`），视频分析写入结果时在 worker 进程内发布，供其他模块订阅跟进                                                                                                                                                                                                                                                                               |
| `review/`                                                                                | `video-review` 队列：任务数据与 jobId（`video-review.jobs`）、处理器（并发 2，分派脚本校验与分析校验）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `overview/`                                                                              | 首页概览（对外导出 `VideoOverviewService`，模块只导出这一个服务）：视频生成、成片、已发布与累计播放、视频分析数量，失败与待渲染事项，最近生成 / 分析动态与按成片合并的发布动态，近 7 天生成与发布趋势；后台任务动态（`video-task-activities.ts`：脚本 / 渲染、视频分析、发布，供首页通知铃铛）                                                                                                                                                                                                                                                                                        |
| `publish/`                                                                               | 视频发布：任务数据与 jobId（`video-publication.jobs`）、数据计算纯函数（`publication-metrics`）、映射、发布服务、数据同步服务、执行服务、`video-publish` 队列处理器与控制器                                                                                                                                                                                                                                                                                                                                                                                                           |

## 视频工作室

### 接口（`/api/v1`，Swagger 标签“视频工作室”）

| 方法与路径                                                     | 说明                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /video-studio/meta`                                       | 当前脚本引擎、渲染引擎与发布引擎                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `POST /video-generations`                                      | multipart：可选创作模板 `contentTemplate`（`trade_product` / `free`，规则见下文“外贸预设、创作模板与企业画像”）、`inputText`、可选 `image`（PNG/JPEG/WebP）及时长、画幅、投放位置、市场、输出语言、可选的内容风格 `contentStyle` 与画面风格 `visualStyle`（预设见 shared 的 `VIDEO_CONTENT_STYLE_PRESETS` / `VIDEO_VISUAL_STYLE_PRESETS`，也可手动填写，不填由 Agent 按平台习惯决定）、可选的行业采集配置 `topicId`、可选的 `clipAudio`（默认 false）与 `captionsEnabled`（成片是否烧录字幕，multipart 传 `true`/`false`，默认 true）、可选的企业画像 `enterpriseProfileId`（传入时必须为当前企业已完成的画像，否则 409，校验在存参考图片之前）与外贸预设 `presetId` 及外贸选项 `contentDirection`、`primaryFormat`、`pace`、`tone`、`cameraMotion`、`targetBuyer`、`coreMessage`、`ctaId`（没有 `presetId` 时传外贸选项返回 400，未填的选项按预设默认值补全后存入 `trade_options`）；文案与图片至少一项，成片时长最长 1800 秒。返回 202，异步写脚本 |
| `GET /video-generations`、`GET /video-generations/:id`         | 按关键词、后续操作、状态查询分页列表或查看详情，均含 `running` / `interrupted` / `productionReviewCurrent`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `POST /video-generations/:id/script`                           | 重新生成脚本，可附 `revisionNote` 和当前 `attempt`。执行中或版本过期返回 409                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `POST /video-generations/:id/revisions`                        | 按 `target`（`script` 或 `camera`）定向优化。提交 `attempt`、`reviewedAt`、`revisionNote`、`shotNumbers`（从 1 开始、不可重复），返回 202。草稿或审核版本过期、分镜不存在以及任务运行中均返回 409。                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `POST /video-generations/:id/production-reviews`               | 保存当前 `attempt` 对应的脚本、分镜和镜头设置，提交生成前审核并返回 202。任务详情返回 `scriptReview` 与 `productionReviewCurrent`。三视图未确认、版本冲突或任务执行中返回 409。此接口不接受 `regenerateClipIds`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `POST /video-generations/:id/clip-preview`                     | 只读预估，传入与 `clip-runs` 相同的设置，返回每个生成段的时长、操作和匹配的镜头编号                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `POST /video-generations/:id/clip-runs`                        | 提交已审核的分镜与生成配置，沿用 render 请求的素材字段，忽略字幕开关。成功后只保存镜头和剪辑初稿，状态为 `clips_ready`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `POST /video-generations/:id/compositions`                     | 提交当前 `attempt`、按镜头排列的 `clipIds`、`captionsEnabled`、`keepAudio` 和 `captions`。素材必须来自当前任务对应镜头，整段模式只选一条。字幕单位为秒，可有间隙，禁止重叠、越界。保存 `video_generations.edit` 并异步合成，失败可修改后重试，不触发生成                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `POST /video-generations/:id/render`                           | 兼容旧客户端与首页确认单，提交一键渲染，标题、脚本、镜头与提示词必须匹配已审版本；没有脚本或执行中返回 409，产品三视图设定图未确认返回 409 `PRODUCT_VIEWS_NOT_CONFIRMED`；渲染必定经 HappyWan 生成镜头素材再合成，没有静态图回退；可选 `clipAudio`（镜头是否生成原生声音，未传沿用任务设置）、`captionsEnabled`（成片是否烧录字幕，未传沿用任务设置）、`regenerateClipIds`、`clipResolution`、`clipModel`、`clipSplitMode`（`per_shot` 逐镜头 / `single` 整段）与 `clipGuideMode`（`reference` 参考图 / `first_frame` 首帧，首帧模式需先上传首帧图）                                                                                                                                                                                                                                                                                     |
| `GET /video-generations/:id/product-views`                     | 产品三视图设定图：当前选用的设定图（一张，同时含正 / 侧 / 背三视角）、历史版本（最多 60 条）、是否已确认与是否生成中                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `POST /video-generations/:id/product-views`                    | 生成或重新生成设定图（可附 `note` 修改意见，有当前选用时在其基础上调整），返回 202，客户端轮询到 `running=false`；生成中返回 409                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `PUT /video-generations/:id/product-views`                     | multipart 上传图片（`image`，PNG/JPEG/WebP）作为设定图并立即选用；生成中返回 409                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `PUT /video-generations/:id/product-views/selection`           | 把设定图切换为一张生成成功的历史版本 `{ viewId }`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `POST /video-generations/:id/product-views/confirmation`       | 确认当前选用的设定图（可附 `viewId`），或传入 `skipped: true` 确认本片无需产品三视图设定图；未选用或生成中返回 409 |
| `GET /video-generations/:id/product-views/items/:viewId/image` | 读取一张设定图（签名跳转或流式返回）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `POST /video-generations/:id/product-views/items/:viewId/library` | 把一个设定图版本手动存入素材库；Agent 生成的版本固定标注为 AI 生成，上传的版本按请求标注；默认名称“<任务标题> 三视图第 N 版”或“三视图上传版” |
| `GET /video-generations/:id/material-needs`                    | 素材拓展需求清单（按顺序）、`proposing`（Agent 正在分析）与 `proposalError`；队列任务已结束但仍停在排队 / 生成中超过 60 秒的项标记为失败 |
| `POST /video-generations/:id/material-needs/proposals`         | 请 Agent 按脚本分析需要的画面参考图（可附 `note`），返回 202，客户端轮询到 `proposing=false`；完成后替换未生成的 Agent 建议项，手动新增、失败与已生成项保留；没有脚本、脚本生成中或正在分析返回 409 |
| `PUT /video-generations/:id/material-needs`                    | 保存待确认需求 `{ items: [{ id?, shotIndexes, purpose, prompt, name }] }`：整体替换全部待确认与失败项（不带 id 为手动新增）；目标镜头不存在或标注【需实拍素材】、内容含实拍 / 待补充标记返回 400，修改排队或生成中的项返回 409；未完成的需求最多 8 项 |
| `POST /video-generations/:id/material-needs/generation`        | 确认生成 `{ ids }`（只能是待确认或失败项），返回 202：逐项条件推进为 `queued` 并投递；任务执行中、目标镜头已改为需实拍或参考图（含排队中）将超过 24 张返回 409 |
| `DELETE /video-generations/:id/material-needs/:needId`         | 从清单删除一项（已加入的参考图与分镜绑定保留）；排队、生成中或有版本在生成中返回 409 |
| `POST /video-generations/:id/material-needs/:needId/refinements` | 继续优化 `{ instruction }`（1–300 字，不能含实拍 / 待补充标记），返回 202：在当前采用的版本上生成新版本（`queued`），轮询 `versions`；完成后不自动采用。素材未完成、参考图已删除、已有版本排队或生成中、版本已达 6 个返回 409 |
| `POST /video-generations/:id/material-needs/:needId/versions/:versionId/adoption` | 采用一个已完成的版本：把版本文件写到该素材的参考图上（参考图 id 与分镜绑定不变），已有审核与镜头请求随内容哈希失效；重复采用同一版本幂等；任务执行中或版本未完成返回 409 |
| `DELETE /video-generations/:id/material-needs/:needId/versions/:versionId` | 删除一个未采用、不在生成中的版本（只删记录，文件保留）；当前采用或生成中返回 409 |
| `GET /video-generations/:id/material-needs/:needId/versions/:versionId/image` | 读取版本图片（签名跳转或流式返回） |
| `GET /video-generations/:id/reference-images`                  | 首帧图与参考图列表（参考图按上传时间正序）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `POST /video-generations/:id/reference-images`                 | multipart 上传图片（`image`，PNG/JPEG/WebP）与 `role`（`first_frame` / `reference`）及可选名称 `name`，返回 201；首帧图替换已有的一张，参考图最多 24 张                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `PATCH /video-generations/:id/reference-images/:imageId`       | 修改一张首帧图或参考图的名称（`{ name }`，空字符串清除）；只是图片标签，任务执行中也可修改，不改写分镜中已关联的资源名称                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `DELETE /video-generations/:id/reference-images/:imageId`      | 删除一张首帧图或参考图（只删记录，存储中的图片保留）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `GET /video-generations/:id/reference-images/:imageId/image`   | 读取一张首帧图或参考图（签名跳转或流式返回）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `POST /video-generations/:id/reference-images/from-asset` | 从素材库添加首帧图或参考图（`{ assetId, role, name? }`，名称默认取素材名称），限制与上传相同；素材已归档返回 409，超过参考图大小上限返回 400；直接引用素材的同一存储文件并记录取用次数，返回 201 |
| `POST /video-generations/:id/reference-images/:imageId/library` | 把一张首帧图或参考图手动存入素材库（可选 `name`、`description`、`tags`、`authenticity`，名称默认取图片名称）；本工作空间已有相同内容时返回已有素材且 `created=false`（已归档的会恢复） |
| `PATCH /video-generations/:id/publish-copy`                    | 修改发布文案 `publishCopy` 与推荐 Hashtag `hashtags`（至少一项），返回生成任务；没有脚本或正在写脚本时返回 409                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `POST /video-generations/:id/script-reviews`                   | 重新提交脚本 bot 校验，返回 202；没有脚本或校验执行中返回 409                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `GET /video-generations/:id/image`                             | 读取参考图片；OSS 时 302 跳转到短期签名链接，否则流式返回                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `GET /video-renders`                                           | 成片列表（分页），附评分次数与最近评分时间                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `POST /video-renders`                                          | multipart 上传成片（MP4/MOV/WebM，写入系统临时目录，请求结束后删除）；本企业已上传过相同内容时返回已有成片且 `created=false`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `GET /video-renders/:id/media`                                 | 播放成片：OSS 时 302 跳转到短期签名链接；否则流式返回，支持单段 Range：200 完整、206 部分、416 无法满足                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `GET /video-ratings`、`POST /video-ratings`                    | 评分列表；提交评分，同一评分人对同一成片覆盖已有评分（`created=false`）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `GET /video-ratings/summary`                                   | 评分汇总：各维度均分与分布、最强与最弱维度、高频标签、近期评语                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

### 长片生产

超过 45 秒的脚本按约 20 秒一章展开。定向改稿按每批最多 8 镜执行，全部成功后才保存。分章和分批审核使用稳定的子任务键，分镜保留全片绝对秒数。每批审核不超过 8 镜，按分镜材料约 16000 字符提前分批。每批成功后由同一审核器按原维度综合评审，保留各批问题。绑定了分镜资源时按段提取正文命中的绑定图（避免新增第 7 张参考图导致前序镜头哈希变化），审核保留图库原序号及实际模型图号；素材列表按分段保底返回最新记录、可用成功版本与当前剪辑选中版本。超过 45 秒或超过 8 个生成段时，省略 approvedNewShotIndices 等同空数组。

单次秒数上限 VIDEO_CLIP_MAX_NEW_SECONDS 可用 VIDEO_WORKSPACE_MAX_NEW_SECONDS 的企业 UUID 映射覆盖，预览返回 maxNewSeconds，API 与 worker 都校验。默认不设额外秒数限制。VIDEO_CLIP_WORKERS 默认 1，每个 worker 内同企业同一时间只处理一项镜头任务，忙时延后。不同 worker 进程独立计数。FFmpeg 按 VIDEO_COMPOSE_BATCH_SIZE 切批（默认 20 段），长片源文件按流写入暂存目录，分批使用 MOV 和 PCM，最终复制视频流、编码 AAC，并用 putFile 登记输出。

### 智能分组生成

- 创建服务为新任务指定 `clipSplitMode=smart`。既有任务沿用已存模式，缺失时按旧的 `per_shot` 处理，整段仍是 `single`。无需改数据库列或旧请求。分镜的手动切点 `startNewGroup` 保存在原 `shots` 数组中。
- 共享函数 `videoClipSegments` 比较可行的连续切分，目标约 10 秒，合并段上限 15 秒、分镜文字合计上限 8,000 字符。优先避免太短的尾段和拆开同一人物、道具的连续动作。已引用的场景图完全变化、手动切点或超出预算时另起一段。单个长镜头保持原时长。
- 每段对应一次生成请求，包含组内相对时间、逐镜动作、配图编号和全局画面要求。后续段附上上一段末镜描述的最后 140 个字符作为起始状态参考。首帧引导仅影响第一段中的全部分镜。可按需提取末帧续接。初稿提示词要求相邻动作衔接，并将具体时间和动作放在各分镜内，避免在每段重演全片。
- 审核指纹覆盖手动边界和智能分组结果。`video_clips.shot_index` 用各段的首镜下标，整段使用 -1。只有合并多镜时，才在请求快照 JSONB 保存末镜下标 `shotEndIndex`，提交厂商前剔除。已有素材要同时匹配首末镜下标和请求内容才可复用。
- 剪辑素材数量等于生成段数，按组首末镜头的绝对帧位置裁切音视频，字幕轨仍沿用各个原始镜头时间。切换方式、调整时间或改变分组范围后，原剪辑选择和人工字幕轨失效，已生成成片仍可预览。

### 分镜资源与长文本

- 每个分镜的 `visual` 最多 8000 字符。人工编辑保留段落和缩进，统一使用 LF 换行。可选的 `resources` 数组与分镜一起保存在 `video_generations.shots` 的 JSONB 中，不增加数据库列。每项有 `kind`（`person` 人物、`scene` 场景、`prop` 道具）、`name`、`imageId` 和可选的 `fileName`。同镜头名称唯一，每个任务最多关联 24 个名称。同名资源在各镜头共用图片、类别和显示文件名。文件名只用于展示。
- 仅可绑定当前工作空间、同一生成任务的普通参考图。三视图和首帧有独立用途。删除图片后旧绑定仍可在草稿中看到，重新选择或解除绑定后才能送审。审核和生成在提交及执行时都核对归属，定向优化保留绑定，完整重写不接受模型自填的资源 ID。
- 审核材料同时列出普通参考图序号和模型接收的图号。分镜正文按共享匹配规则识别名字，同一位置优先最长名称。未出现的资源随分镜保留，但不把绑定说明写入生成提示词。模型仅接收名称、类别和图号。参考图模式下设定图为图 1，补充参考图从图 2 开始。首段有首帧时编号顺延一位。整段生成时所有镜头共用首段编号。首帧优先时第一段仅发送首帧，不使用其他图片的绑定说明。
- `production-reviews`、`clip-preview`、`clip-runs` 、`compositions` 和兼容的 `render` 五个 POST 接口允许最大 4 MiB 的 JSON，其余接口保持默认上限。每个生成段合并正文、参考图说明、资源绑定、正负提示词和声音要求后仍不得超过 12000 字符。超限时提示缩短对应镜头或改成逐镜头生成，不截断提示词，不投递任务。

### 查找任务与预估镜头

- `GET /video-generations` 的 `keyword` 按标题或输入文案做大小写不敏感的字面子串检索，长度上限为 100。`status` 指定任务状态。`readyFor=clips` 筛选具有脚本和正向提示词的任务，`readyFor=edit` 筛选有剪辑快照或成片的任务，保留可恢复的失败任务。筛选在分页之前执行，任务按创建时间倒序。列表仅对本页送审过的任务批量加载参考图并复核审核版本。
- 通过 `POST /video-generations/:id/clip-preview` 预估镜头，提交当前 `attempt`、审核过的分镜、模型规格和可选的 `regenerateClipIds`。成功返回 200。未完成当前素材及脚本审核、三视图正在更新、版本已变化或生成服务未配置时返回 409。预估和正式生成使用相同的校验与快照匹配，不写入任务，不修改素材，不调用生成服务。
- 预估结果 `items` 按时间轴排序。`shotIndex` 从 0 开始，整段为 -1。合并多镜时附带 `shotEndIndex`，确认请求的 `approvedNewShotIndices` 只需列出允许新提交的首镜下标。`durationSec` 是请求生成的时长，至少 2 秒并向上取整。`clipId` 是匹配当前输入的最新素材编号，没有时为空。`action` 的含义见下表。

| 操作      | 后续行为                                                   |
| --------- | ---------------------------------------------------------- |
| `create`  | 新生成，包含已登记但尚未提交给服务商的待处理素材，可能计费 |
| `redo`    | 明确勾选重做已完成或已失败的素材，可能计费                 |
| `reuse`   | 复用已保存的素材                                           |
| `resume`  | 继续查询或下载已提交的素材，不重新提交                     |
| `unknown` | 结果待核对，优先查询原提交，无法确认时停止                 |
| `failed`  | 已明确失败，必须手动勾选重做才可提交                       |

- 预估只读取业务快照，无法证明存储中的媒体仍可下载。提交和 worker 执行时都会重新匹配。任一生成段处于 `failed` 时，整批拒绝执行，不先提交其他新镜头。已有外部请求优先核对，恢复失败也不会自动重做。镜头重做失败时保留上次成片和同时间轴的剪辑设置。
- 镜头匹配只在当前生成任务内进行。相同图片重新上传后，即使存储地址改变，图片哈希、格式、角色、顺序和其余生成参数仍相同的请求也会匹配到原镜头。优先处理最新一次等价提交，包含尚待核对的任务。
- `clip-runs` 和旧版 `render` 支持 `approvedNewShotIndices`，只列出用户确认的 `create` 和 `redo` 镜头序号。`[]` 只允许复用或恢复已有提交，`[-1]` 允许新提交整段。服务端提交前若发现超出范围的镜头，返回 409 并要求重新预览。worker 补边后按实际镜头计划整批复核，且每次提交模型前再次核对。45 秒以内且不超过 8 段的旧客户端和历史队列任务可省略此字段，仍执行审核、版本与失败重做校验。
- `product-views/confirmation` 可附 `viewId`，必须与页面上所见的当前设定图一致。若其他页面已更换选用版本，返回 409 并要求重新核对。旧客户端可继续提交空请求。
- 旧版 `render` 一键合成成功后，`edit` 与成片一起更新为实际使用的镜头、分镜字幕和声音设置。合成失败时保留上次成片及同时间轴上的剪辑记录。
- 重新生成脚本、预估、正式生成和兼容渲染请求可附任务版本 `attempt`。网页使用当前版本，旧页面的请求返回 409 以免覆盖新稿或重复提交。

### 状态流转

```text
pending → scripting → scripted → rendering → clips_ready → composing → rendered
              ↘ failed（script）   ↘ failed（video）       ↘ failed（compose）
```

- 生成镜头走 video-clips 队列（自动剪辑在镜头任务内完成），手工提交的合成走独立的 video-compose 队列，不排在其他长时间镜头任务之后。合成步骤只接受 composing 状态和对应轮次。失败时保留已提交的剪辑快照与上次成片，可以重新提交合成。按相同分镜时间轴及生成方式重做镜头时保留字幕和原声设置。重新生成脚本或改变分镜时间轴、生成方式后，下次制作镜头将从脚本初始化字幕。
- 不在执行中的任务都可以重新生成脚本；已有脚本、产品三视图已确认且当前版本审核完成时才可以生成镜头。剪辑只读取已保存的镜头，缺失时提示更换。原一键渲染跳过待剪辑。
- 每次提交一步都用条件更新 `WHERE id = ? AND attempt = <当前值>` 把状态推进到 `scripting` / `rendering` / `composing` 并令 `attempt + 1`，提交成功后再投递队列；并发提交只有一个成功，其余返回 409。
- `running`：状态为 `scripting` / `rendering` / `composing` 且当前 attempt 的队列任务仍在排队或执行。`interrupted`：状态为执行中但队列任务已不存在或已结束（例如 worker 中途退出），此时允许重新提交。
- worker 回写结果时带 `attempt` 与前置状态做条件更新，已被新提交取代的旧任务直接跳过，不覆盖新结果。任务若在创建记录与首次投递之间中断，保留的 `pending` 记录按中断任务处理，可重试写稿。
- `video_generations` 保持一张表，不按简报、脚本、三视图、审核、剪辑拆表：状态推进与回写都是跨这些列的单行条件更新（例如提交镜头时同时校验 `attempt`、`script_review_attempt` 与三视图轮次，脚本步骤在改状态的同一条 UPDATE 中写入脚本、引用并清空审核与剪辑快照），拆表后要么改成多表事务加行锁，要么失去这一原子性；唯一能独立出去的简报列收益很小。`enterprise_profile_id` 也要留在主表上用于工作空间过滤。

### 外贸预设、创作模板与企业画像

- 创建生成任务时传 `presetId` 进入外贸模式：`resolveVideoTradeOptions`（shared）按预设补全内容方向、呈现形式、节奏、语气、运镜与询盘动作，结果存入 `video_generations.trade_options`；自由创作该列为空。成片时长最长 1800 秒，预设的建议时长由前端预填。
- 创作模板 `contentTemplate`（shared 的 `VIDEO_CONTENT_TEMPLATES`，存入 `video_generations.content_template`）：`trade_product` 外贸产品，可选外贸预设，生成视频前必须确认三视图；`free` 自由创作，不能带外贸预设（schema 返回 400），创建时即把三视图记为已跳过，不自动生成设定图、渲染不拦截，用户仍可在素材准备中取消跳过补一张。未传模板时有 `presetId` 视为外贸产品，否则为自由创作；引入模板之前的历史任务一律回填为 `trade_product`。脚本提示词与审核口径仍按是否有外贸选项切换，自由创作没有外贸选项。
- 外贸预设与自由创作都在创建时将当前企业 ID 写入 `enterprise_profile_id`。省略 `enterpriseProfileId` 也会使用当前企业。脚本生成通过 `resolveContentOrNull` 读取本企业画像，画像暂不可用时跳过画像内容。知识库资料、视频分析、行业版位画像与爆款规律始终只从本企业检索。
- 脚本提示词（`studio/script-trade-prompt.ts`）在外贸模式下追加：`<企业画像>` 要点（只作参考，产品与卖点必须来自画像、素材或知识库）；`<外贸预设>`（预设用途、内容方向、按顺序执行的固定内容结构、最低素材要求、呈现形式 / 节奏 / 语气 / 运镜说明、目标采购商、唯一核心信息、唯一询盘动作：英文输出用英文话术、简体中文用中文话术、其他语言翻译英文话术，写进最后一个分段字幕与发布文案结尾）；需要真实实拍证据的预设要求在 `shots[].visual` 标注 `【需实拍素材】`，AI 画面不得冒充企业的工厂、设备、检测读数、出货或客户；外贸事实红线（产能、交期、认证、寿命、检测结果、客户、出口市场只能来自素材、画像或知识库，缺失写 `[待补充：…]`，不从画面推断绝对化结论，比较必须同条件）。外贸模式下 Hashtag 要求 3–5 个 B 端采购相关标签。
- bot 脚本校验材料附上预设结构、询盘动作、核心信息与实拍要求，校验结构顺序、唯一询盘动作、事实红线与 `[待补充` 占位。

### 队列

- 队列 `video-studio`，任务名 `studio-script`、`studio-render`；三视图单独使用 `video-product-views` 队列（任务名 `product-views-generate`，并发 1），避免几分钟的生图排在脚本与渲染前面。
- `jobId = <generationId>-script-<attempt>` / `<generationId>-render-<attempt>`，任务携带 `{ workspaceId, generationId, attempt }`，脚本任务可附 `revisionNote` 或 `revision`，渲染任务可附 `operation`；渲染时的脚本修改在提交时已写入生成任务，不放进任务数据。
- 脚本与渲染耗时长、成本高，`attempts = 1` 不自动重试，失败后由用户决定是否重新提交；投递失败时生成任务直接标记为 `failed`。

### 产品三视图设定图

- agy 只使用图片工具并返回原始输出。若最终回复为空，接入层会检查当前任务与其自身会话里的成图。找不到成图时保留此前的有效版本，不自动启动第二轮。可在素材准备中选择重新生成或上传三视图，无需重写脚本。
- 脚本第一次生成成功后自动生成第一版设定图（一张横向画布上从左到右画出正面、侧面、背面三个视角，Agent 能力 `product-views`，默认本机 agy CLI，可用 `MASTRA_PRODUCT_VIEW_ENGINE` 切换）；已经生成或上传过（`product_view_round` 不为 0）后不再自动生成，改写脚本不会重新生图。
- 生成任务上的 `product_view_ids.sheet` 记录当前选用的设定图，`product_view_round` 是版本号：每次生成、上传、回选都带版本号做条件更新并加 1，防止并发覆盖；生成任务 `jobId = <generationId>-views-<round>`，`attempts = 1`（本机生图耗时长，失败后由用户决定是否重新生成）。worker 发现版本号已变化时跳过过期任务；重新生成时把当前选用的设定图与用户产品照片一起交给 Agent，修改意见在其基础上调整。
- 确认时把当前选用复制到 `product_views_confirmed_ids`；只有两者一致才算已确认，换一张就自动退回未确认。未确认时提交渲染返回 409 `PRODUCT_VIEWS_NOT_CONFIRMED`。
- 渲染与镜头生成使用已确认的设定图：不开镜头生成时作为镜头画面（多张图按镜头序号轮换，首帧图与参考图优先）；开镜头生成时作为参考图生视频的设定图（图1 或图2，见下文 ComfyUI 镜头素材）。
- 脚本、镜头或合成执行期间不能更换设定图、首帧图或参考图（参考图名称仍可修改）。排队或执行中的设定图若所属任务已不在队列中（例如 worker 重启），对外显示为已中断的失败，可重新生成。

### 素材拓展（AI 画面参考图）

- 可选功能，不改变素材确认与生成门槛；页面入口在生成视频页「③ 审核与优化」。审核的素材建议由前端转换为待确认草稿（排除需实拍镜头），与已有待确认项一起经 `PUT /video-generations/:id/material-needs` 保存，没有单独的转换接口。流程：请 Agent 分析（`video-material-proposals` 队列，任务名 `material-needs-propose`，`jobId = <generationId>-materials-propose-<round>`，`round` 为 `video_generations.material_proposal_round`，提交时条件加 1）→ 用户编辑、删除或手动新增 → 确认生成（`video-material-images` 队列，任务名 `material-image-generate`，`jobId = <needId>-image-<attempt>`）。两个队列均 `attempts = 1`、并发 1：本机 Agent 耗时长，失败后由用户决定是否重试。
- 需求分析使用写脚本的执行引擎（Agent 能力 `video-script`），生图使用三视图的执行引擎（`product-views`，默认本机 agy）。生图时附上已确认的三视图设定图与用户产品照片保持外观一致。
- 硬性规则：标注 `【需实拍素材】` 的镜头永远不能作为目标镜头——保存、确认生成与 worker 执行时都在服务端校验（执行时目标镜头全部变为需实拍则直接失败，不调用 Agent；部分变为需实拍则跳过这些镜头并写入说明）；提示词、用途与名称不能含 `【需实拍素材】` 或 `[待补充：…]` 标记，提示词要求 Agent 不为待补充的事实（证书、数据、客户 Logo、工厂实景等）配图。
- 生成完成后按 `<needId>-image-<attempt>` 推导的确定性 UUID 作为参考图加入（`video_reference_images.origin = 'ai_generated'`，重复执行不重复加图；名称避开已有参考图、分镜资源与非目标镜头正文），再在任务空闲时用 `attempt` + `status` 条件更新把资源绑定到目标镜头的 `resources`（正文未提及名称时补“（画面参考：<名称>）”）。任务执行中或脚本已更新则不绑定，只在需求的 `note` 中说明。
- AI 生成的参考图存入素材库时固定标注 `ai_generated`；生成前审核的素材说明注明“由素材拓展 AI 生成，只能参考构图、场景与外观，不能作为实拍或事实依据”。
- 继续优化（版本）：首次生成完成时记录 v1（`video_material_versions`，id 由 `<needId>-version-<n>` 推导，指向参考图首次写入的文件），需求的 `adopted_version = 1`。继续优化先用 `version_seq` 条件加 1 分配版本号（删除版本后不复用），写入 `queued` 的版本（`base_version` 为提交时采用的版本）后投递同一 `video-material-images` 队列（任务名 `material-image-refine`，`jobId = <needId>-refine-<version>`，`attempts = 1`，与首次生成共用并发 1）。worker 以基础版本图片为底，附上原提示词、修改说明与设定图 / 产品照片调用 `generateMaterialImage`，结果存为 `video-studio/materials/<generationId>/<needId>/v<n>.<ext>`，不新增参考图（不占 24 张上限）、不改分镜绑定、不自动采用。每项最多 6 个版本（含 v1），同时只能有一个版本在排队或生成中。查询时把队列任务已结束但仍停在排队 / 生成中超过 60 秒的版本标记失败。
- 采用版本：任务空闲时条件更新 `adopted_version`，再把该版本的 `storage_key` / `content_type` / `sha256` 写到需求绑定的参考图（同时清除 `asset_id`，内容已不是存入素材库时的图）。参考图 id 不变，所以分镜 `resources` 不用改；生成前审核版本（`productionHash` 含参考图 `sha256`）与镜头请求快照（含图片 key 与哈希）随之变化，已有审核显示需重新审核，已生成的镜头不会被误复用。AI 生成参考图的地址带 `rev=<sha256 前 12 位>`，采用后页面会重新加载图片。旧版本文件保留，供已提交镜头的请求快照恢复时读取。迁移 `1798500000000-VideoMaterialVersions` 为已完成且参考图仍在的需求按参考图当前文件回填已采用的 v1；没有 v1 的历史项在首次继续优化或采用时补建。

### 存储 key

| 内容             | key                                                            |
| ---------------- | -------------------------------------------------------------- |
| 参考图片         | `video-studio/generations/<generationId>/input.<ext>`          |
| 产品三视图设定图 | `video-studio/generations/<generationId>/views/<itemId>.<ext>` |
| 首帧图与参考图   | `video-studio/references/<generationId>/<imageId>.<ext>`       |
| 素材图继续优化版本 | `video-studio/materials/<generationId>/<needId>/v<n>.<ext>` |
| 渲染成片         | `video-studio/renders/<generationId>/attempt-<n>.mp4`          |
| 新上传的成片     | `video-studio/uploads/<workspaceId>/<sha256>.<ext>`            |

### 配置

| 变量                                                    | 作用                                                                                                                                                                                          |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENT_PROVIDER`                                        | 脚本引擎（`mock` / `mastra`）                                                                                                                                                                 |
| `VIDEO_SCRIPT_TIMEOUT_MS`                               | 单次脚本生成超时，默认 300000                                                                                                                                                                 |
| `PRODUCT_VIEW_TIMEOUT_MS`、`MASTRA_PRODUCT_VIEW_ENGINE` | 单次三视图生成超时（默认 1200000）与生图引擎覆盖（留空沿用 `MASTRA_ENGINE`）                                                                                                                  |
| `MATERIAL_PROPOSAL_TIMEOUT_MS`、`MATERIAL_IMAGE_TIMEOUT_MS` | 素材拓展：单次需求分析超时（默认 600000）与单张素材图生成超时（默认 1200000）                                                                                                            |
| `VIDEO_GEN_PROVIDER`                                    | 镜头生成（`dashscope` / `comfyui`，留空禁用），统一用 FFmpeg 合成器；合成器使用 `FFMPEG_PATH`、`FFPROBE_PATH`（检测镜头是否带音轨）与 `VIDEO_FONT_FILE`（字幕字体） |
| `VIDEO_RENDERER`                                        | 旧渲染器选择，渲染主链路已不再读取                                                                                                                                                            |
| `STORAGE_PROVIDER`、`STORAGE_LOCAL_DIR`                 | 媒体存储；`mock` 只存在进程内存中，`NODE_ENV=production` 或 `API_RUN_WORKERS=false`（API 与 worker 分进程）时启动校验失败，必须使用 `local`（共享目录）或 `oss`                               |
| `API_RUN_WORKERS`                                       | API 进程是否同时消费 `video-studio` 队列                                                                                                                                                      |
| `VIDEO_SCRIPT_KNOWLEDGE_TOP_K`                          | 写脚本前检索的资料与作品条数，默认 5（视频分析另取一半）；0 表示不检索资料（画像与爆款规律仍会读取）                                                                                          |
| `RAKAZO_REVIEW_TIMEOUT_MS`                              | 单次 bot 校验超时，默认 900000（脚本校验与分析校验共用）                                                                                                                                      |

### 知识库引用与行业情报

- 生成任务可关联一个行业采集配置（`topicId`）。写脚本前并行读取三类参考，任何一项读取失败都只记日志、少一份参考，不影响写脚本：
  - **行业版位画像 `[P1]`**：`KnowledgeSearchService.findPlacementPersona`，按投放位置对应的爆款版位（优先级顺序）、市场与语言，从已审批入库的画像（`kind = persona`）当前版本中挑一条；只取本企业的资料，同行业优先，其次未关联行业，排除其他行业；匹配程度依次为版位 + 市场 + 语言、版位 + 市场、仅版位。
  - **爆款规律 `[T1]`**：`KnowledgeSearchService.findTrendSummary`，按同样的行业与版位规则取已审批的爆款规律总结（`kind = trend`）中最新的一条。
  - **知识库资料 `[K1]…`**：用文案、修改意见与投放目标拼出检索词，分类型检索资料与作品（`source`、`work`，取 `VIDEO_SCRIPT_KNOWLEDGE_TOP_K` 条）和视频分析（`analysis`，取一半，向上取整），按条目去重。没有文案时不检索。
- 只引用已审批入库的内容；画像与爆款规律以带匹配说明（行业、版位、市场、语言是否一致）的段落写入提示词，资料以 `[K1] 标题（来源）：摘录` 的形式写入。
- Agent 除脚本、分段与提示词外还要输出：**发布文案** `publishCopy`（不超过 150 个汉字或 300 个字符）、**推荐 Hashtag** `hashtags`（3–8 个，`#正文` 格式，规范化去重）、**创作依据** `creativeBasis`（采用的开场钩子、创作思路，以及参考的资料编号 `refs`，只保留本次提示词中实际提供的编号）。发布文案与创作依据缺失或不合法时置空，不让脚本失败。
- 本次实际参考的资料保存在 `video_generations.citations`（顺序对应 `[K1]…`）、`persona_citation`、`trend_citation`（条目 id、版本、标题、来源），随生成任务返回，满足“检索结果附带引用依据”。
- 脚本 bot 校验材料同样包含 `[P1]`、`[T1]`、`[K1]…`、发布文案、Hashtag 与创作依据。
- 旧接口的字幕烧录开关（`video_generations.captions_enabled`，默认 true，旧任务按开启处理）：关闭时脚本仍写 `shots[].caption`（作为参考字幕，供审核与切回开启时使用），脚本提示词追加“成片不烧录字幕，画面必须自明”的要求，声音也关闭时强调信息只能靠画面传达，外贸任务的询盘动作改由发布文案结尾与最后一个分段的产品或联系方式主画面承担；bot 校验材料提示不按字幕可读性与位置扣分、重点检查画面是否自明；合成时不绘制字幕。首页对话的渲染待确认单同时说明是否烧录字幕。
- 发布文案与 Hashtag 可通过 `PATCH /video-generations/:id/publish-copy` 单独修改，不影响脚本、成片与脚本校验；重新生成脚本会用 Agent 的新结果覆盖。

### 脚本初审与生成前审核

- 脚本生成后自动初审，也可通过 `POST /video-generations/:id/script-reviews` 重新初审。初审根据文案和原图描述列出拍摄需求。
- 生成前在三视图确认后保存并审核。视觉 Agent 逐图查看产品原图、已确认的设定图、首帧与参考图。Bot 结合文字证据、分镜、剧本和正负提示词，分别列出素材、剧本和运镜的问题与补充建议。模拟环境只校验文件，不声称识别图片。
- 逐图描述缓存（`studio/video-review-assets.service.ts`、`studio/review-image-evidence.ts`）：每张图片的可观察事实按 `(工作空间, 用途 kind, 图片 sha256, REVIEW_IMAGE_PROMPT_VERSION)` 存入 `video_image_observations`；素材对照结论（外观一致性、缺少的视角）按整组送审图片的用途、称呼与 sha256 摘要另存一条（`kind = comparison`）。重新审核时图片与称呼都没变则不调用 Agent；只换了某几张图时，只把这几张交给 Agent 描述，并附上产品原图与设定图供对照，其余图片以已缓存的描述参与对照；只删除图片或改名时附上原图与设定图重新对照，不重新描述。每批成功后立即写入缓存（`orIgnore`），写入前同样检查输出不含存储位置、网址或凭据。修改逐图提示词时必须提高 `REVIEW_IMAGE_PROMPT_VERSION`，旧缓存随之失效。每次审核记录缓存命中数、新描述数、Agent 调用与重试次数及耗时（带 `generationId`）。
- 素材拓展 AI 生成的参考图（`origin = ai_generated`）不送视觉 Agent。参考图服务的审核说明附上对应素材需求的名称、用途与生图提示词（截取前 200 字；需求已删除时只用参考图名称），写成“AI 生成，仅作构图/场景参考，不能作为实拍或事实依据”的文字证据。
- 视觉核验单次限时 `VIDEO_REVIEW_VISUAL_TIMEOUT_MS`（默认 5 分钟），超时或可重试的失败自动重试一次（幂等键加 `-retry1`），仍失败则审核失败并提示稍后重新审核；不可重试的错误不重试。审核任务本身仍只执行一次。
- 提交初审或生成前审核时写入 `script_review_started_at`，任务详情返回 `scriptReviewStartedAt`（ISO 时间，未提交为 null），页面据此显示审核已用时间；重写脚本时与其他审核字段一起清空。
- 生成前审核不触发自动修订。用户可选择意见、补充事实并确认重写，也可以看完建议后自行决定是否继续。审核期间、失败或版本不符时，镜头和一键渲染入口均拒绝提交。API 与 worker 都核对脚本、分镜、引导模式、声音、设定图版本和有序图片摘要（是否烧录字幕仅影响后期合成，不使生成前审核失效，同时兼容历史审核摘要）。仅剪辑已有素材不受影响。
- 补充素材沿用首帧和参考图接口。已选建议只作补拍清单，上传图片不会启动改写。
- 定向优化复用脚本队列，剧本只允许改标题、正文、发布文案和选定镜头的字幕。运镜只允许改选定镜头的画面描述及正负提示词。保留分镜时间、独立剪辑轨中手改过的字幕（同步未手改的分镜字幕）、引用和上次成片。没有实际修改或结果越界时保留原稿。
- 定向修改成功后保留原建议，在原审核记录内标记 `revisedTarget` 并清除审核版本摘要。可以沿用同一批意见继续优化其他项，最终需重新审核。定向优化不自动生成设定图、调用 ComfyUI 或触发整稿重写。
- 工作室不再展示成片评分和汇总。旧评分接口和数据保留供兼容，旧链接转入成片列表。
- 提交时同时校验 `attempt` 和 `script_review_attempt`，把审核置为 `pending` 并增加审核次数，再投递 `video-review` 队列。生成前审核同时保存草稿并增加任务版本。初审与生成前审核发生并发冲突均返回 409，不覆盖其他人提交的审核。重写脚本会阻止上一版未完成的校验回写。
- 状态：`pending → running → completed`，重试耗尽后 `failed`。尚未提交过校验的任务返回 pending 和空评分表；已提交但状态为空的历史数据按 `pending` 返回。`running` 字段表示当前次数的队列任务仍在排队或执行。
- **自动修订**（默认关闭，`VIDEO_SCRIPT_AUTO_REVISE_ENABLED` 默认 `false`，初审后由用户决定是否改稿）：校验完成后，若 `VIDEO_SCRIPT_AUTO_REVISE_ENABLED=true`、生成任务仍处于 `scripted`、自动修订次数未达 `VIDEO_SCRIPT_AUTO_REVISE_MAX_ROUNDS`（默认 2），且评分表结论非 `pass` 或总分低于 `VIDEO_SCRIPT_AUTO_REVISE_MIN_SCORE`（默认 80），自动把评分表的总结与问题列表整理为 `revisionNote`，条件推进 `attempt + 1`、`autoRevisionCount + 1` 并投递新一轮 `studio-script` 重写任务；用户手动重新生成脚本时重置 `autoRevisionCount = 0`。
- **脚本落定事件**：校验完成且不再自动修订、校验重试耗尽失败、或提交校验失败时，发布 `video.script.settled`（`error = null`，可准备素材并审核）；脚本步骤失败或自动修订下发失败时发布带失败原因的同名事件。自动修订进行中不发布。事件只在 worker 进程内发布，订阅方失败不影响视频流程。

## 视频发布

成片（渲染或上传）可以一次选择多个投放位置发布到社媒平台，每个投放位置一条发布记录，发布后定期同步平台数据（播放、点赞、评论、分享、收藏、涨粉、平均观看时长、完播率、互动率）。当前只有 mock 发布能力：模拟上传耗时与按记录确定的失败，数据随发布时长确定性增长，用于演示。

### 接口（`/api/v1`，Swagger 标签“视频发布”）

| 方法与路径                               | 说明                                                                                                                                                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /video-publications`               | `renderId`、`placements`（一个或多个投放位置）、可选 `caption` / `hashtags`（不传时取生成任务的发布文案与推荐 Hashtag）。返回 202：`items`、本次提交的 `submitted` 与保持不变的 `existing`（已发布或发布中） |
| `GET /video-publications`                | 发布记录列表（分页），可按 `platform`、`placement`、`status`、`renderId` 筛选，`sort = recent / views / engagement`                                                                                          |
| `GET /video-publications/stats`          | 数据汇总（筛选条件同列表）：各状态数量、播放与互动合计、互动率、按播放加权的完播率；数据只统计已发布且同步过的记录                                                                                           |
| `POST /video-publications/metrics-syncs` | 同步数据：`ids` 指定记录（最多 100 条），不传时同步全部已发布记录；`staleOnly = true` 只同步超过 10 分钟未更新的。返回 `synced` / `failed`                                                                   |
| `GET /video-publications/:id`            | 详情，含 `running` / `interrupted` 与最近一次同步的数据                                                                                                                                                      |
| `GET /video-publications/:id/trend`      | 单条数据趋势：每次同步一个点，按时间正序，最多返回最近 200 个                                                                                                                                                |
| `POST /video-publications/:id/retries`   | 重新发布失败或中断的记录，返回 202；已发布或发布中返回 409                                                                                                                                                   |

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

| 队列            | 任务名                | jobId                               | 说明                                                             |
| --------------- | --------------------- | ----------------------------------- | ---------------------------------------------------------------- |
| `video-publish` | `publication-publish` | `<publicationId>-publish-<attempt>` | 并发 3；`attempts = 3`，指数退避；jobId 同时作为发布能力的幂等键 |

### 配置

| 变量                          | 作用                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| `PUBLISHER_PROVIDER`          | 发布能力（目前只有 `mock`），`GET /video-studio/meta` 返回当前发布引擎              |
| `PUBLISHER_MOCK_DELAY_MS`     | mock 模拟上传耗时，默认 4000                                                        |
| `PUBLISHER_MOCK_FAILURE_RATE` | mock 按记录确定的不可重试失败比例（0–1），默认 0（设为大于 0 可演示失败与重新发布） |

## 视频分析

用户上传参考 / 竞品视频，或填写视频链接（服务端经 `video-download` 接口下载），worker 按镜头抽取关键帧交给 Agent 输出结构化分析，再交给 bot 校验并提交知识库入库审批。爆款内容采集到的新内容由 `home` 模块自动按链接发起分析（“拆解”），并附上内容的平台数据。

上传、按链接分析与爆款内容自动拆解都在创建时固定当前企业。显式传入 `profileId` 时必须是本企业已完成的画像，否则返回 409。省略时仍只读取本企业画像，暂不可用时可跳过画像内容。画像要点进入分析提示词：总结、可借鉴点与风险站在该企业角度评估；产品维度仍分析视频里实际出现的产品，不替换为画像产品。分析结果（`VideoAnalysisResultSchema`）以**剧本、运镜、产品**三个维度为主（每次都分析），分镜是逐镜头明细，另可选择补充维度：

- **剧本**：主题、开头钩子与手法、叙事结构（时间码段落及作用）、口播与文案要点、行动引导。
- **运镜**（`cameraWork`）：整体镜头语言、拍摄方式（手持、稳定器、固定机位、第一人称等）、运镜手法（名称、出现位置与作用）。早期记录没有这一维度，读取时为 `null`。
- **产品**：是否出现明确的产品（没有时名称、品类为空，卖点为空）、名称与品类、卖点、呈现方式、使用场景与目标人群。
- **分镜**：根据关键帧推断的逐镜头列表（时间码、景别、运镜、画面、字幕/口播、转场），以及画面风格、声音（推断）与节奏。
- **补充维度**（`aspects`，按分析时的选择输出）：视听包装 `audiovisual`、节奏剪辑 `pacing`、人物出镜 `performer`、爆款因素 `virality`（结合平台数据与评论样本）。每个维度给出突出程度 `prominence`（`high` 突出 / `medium` 一般 / `low` 不明显）、概述与要点；未选择的维度不输出，早期记录为空数组。

另有总结、10–20 个简体中文内容标签（每个不超过 20 字，覆盖选题、形式、钩子、结构、画面风格、情绪、人群与卖点；只在详情页展示，不进列表、不参与筛选，也不写入入库正文）、可借鉴点与风险。`analysis-normalize` 规整 Agent 输出：时间码钳制到视频时长内并排序、丢弃无效段落与镜头、标签去 `#` 去重并截取上限、补充维度只保留所选且每个维度一条，标签不足 10 个或缺少段落 / 镜头时分析失败。bot 校验材料中段落与镜头带 `[T0:03–0:08]` 时间码（有小数秒时精确到 0.1 秒，如 `T0:01.3–0:02.5`）、关键帧时间点、运镜与补充维度，爆款内容附平台数据；入库正文按维度输出可读 Markdown（分镜为表格，补充维度标注突出程度）。

### 接口（`/api/v1`，Swagger 标签“视频分析”）

| 方法与路径                         | 说明                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /video-analyses`              | 分析任务列表（分页），可按 `status`、`origin`（`upload` / `link` / `social`）过滤；`socialVideoIds`（逗号分隔，最多 100 个）查询这些爆款内容的分析任务                                                                                                                                                                  |
| `POST /video-analyses`             | multipart：`file`（MP4/MOV/WebM，按文件签名识别）、可选 `title`、`sourceUrl`、`note`（关注点）、`profileId`（结合的企业画像）、`aspects`（补充维度，逗号分隔；不传为全部，空字符串为不分析补充维度）。返回 202，异步分析；`profileId` 指定的画像未生成完成 409                                                          |
| `POST /video-analyses/links`       | JSON：`url`（http/https 视频页）、可选 `title`、`note`、`profileId`（结合的企业画像）、`aspects`（默认全部）、`socialVideoId` 与 `reference`（爆款内容的平台数据）。返回 202，视频在分析任务中下载；带 `socialVideoId` 时本企业内同一条内容只有一个分析任务，重复提交返回已有任务；`profileId` 指定的画像未生成完成 409 |
| `GET /video-analyses/:id`          | 详情，含来源、补充维度、平台数据、关键帧数、`running` / `interrupted`、分析结果、校验评分表与候选 id；按链接分析下载完成前 `mediaUrl`、`contentType`、`bytes` 为 `null`；`mediaSimulated` 为 `true` 表示视频是 mock 下载的样例视频，与链接内容无关                                                                      |
| `GET /video-analyses/:id/media`    | 播放上传或已下载的视频：OSS 时 302 跳转到短期签名链接，否则流式返回并支持单段 Range；还没有视频文件时返回 404                                                                                                                                                                                                           |
| `POST /video-analyses/:id/runs`    | 重新分析，返回 202；分析执行中返回 409。下载失败的链接分析重新分析时重新下载，已下载的复用；已有的是 mock 样例视频（`mediaSimulated`）而当前配置了真实下载时重新下载                                                                                                                                                    |
| `POST /video-analyses/:id/reviews` | 重新校验，返回 202；尚未完成分析或校验执行中返回 409                                                                                                                                                                                                                                                                    |

### 状态流转

```text
分析：pending → analyzing → analyzed
                    ↘ failed
校验（仅 analyzed 后）：pending → running → completed
                                     ↘ failed
```

- 提交分析用条件更新 `WHERE id = ? AND attempt = <当前值>` 推进到 `analyzing` 并令 `attempt + 1`，提交成功后再投递队列；投递失败直接标记 `failed`。
- worker 回写时带 `attempt` 与 `analyzing` 前置状态做条件更新；回写 `analyzed` 成功后自动提交校验，提交失败只记日志。
- 校验执行：bot 评分 → 把分析结果连同评分表提交知识库候选（`KnowledgeCandidateService.submit`，来源 `video-analysis`，第 1 次分析 `sourceKey = video-analysis:<analysisId>`，重新分析后为 `video-analysis:<analysisId>:<attempt>`，重新分析的结果作为新候选提交；类型 `analysis`，分类 `video-analysis`；候选的 `profileId` 沿用视频分析的企业，原企业不存在时跳过提交并保留校验结果）→ 条件回写评分表与 `candidateId`（条件同时要求分析次数未变且仍为 `analyzed`）。先提交候选再标记完成：候选提交失败时任务重试，bot 与候选都按幂等键复用。校验开始时或 bot 返回后发现分析已被重新提交，本次校验作废（`review_status = failed`，原因“分析已重新提交，本次校验作废”），不提交旧结果。旧一轮仍待审的候选不会自动作废，需要在审批页驳回。是否入库由知识库模块的 Agent 评估与人工审批决定。

### 队列

| 队列             | 任务名                 | jobId                                          | 说明                                         |
| ---------------- | ---------------------- | ---------------------------------------------- | -------------------------------------------- |
| `video-analysis` | `analysis-run`         | `<analysisId>-run-<attempt>`                   | 并发 1；`attempts = 1`，失败后由用户重新提交 |
| `video-review`   | `studio-script-review` | `<generationId>-script-review-<reviewAttempt>` | 并发 2；`attempts = 2`                       |
| `video-review`   | `analysis-review`      | `<analysisId>-review-<reviewAttempt>`          | 同上                                         |

bot 校验在外部服务中执行，单独使用 `video-review` 队列，避免排在 `video-studio`（并发 1，渲染可能长达数分钟）后面。

### 抽帧

- `analysis/video-frame-extractor.ts` 在每次分析独立的临时目录中写入视频，经 `media/process.util` 以数组参数调用 ffprobe 读取时长与尺寸，再用 ffmpeg `select='gt(scene,阈值)'` 检测镜头切换（检测失败按一镜到底处理），按镜头规划关键帧：每个镜头取开头与结尾两帧以便判断运镜，短镜头取中间一帧；超过上限时每个镜头一帧并均匀挑选镜头，不足下限时按时长均匀补帧。逐帧抽取 JPEG（长边不超过 768 像素），结束后清理目录。时长未知时只取第一帧；片尾抽不到画面的帧跳过，一帧都没有时分析失败。实际使用的关键帧时间点保存在 `frame_times`，校验材料与入库正文据此列出时间点。
- 按链接分析：任务还没有视频文件时，先通过 `VIDEO_DOWNLOAD_PORT` 下载，按文件签名确认是 MP4/MOV/WebM 后写入存储，再用带前置状态的条件更新写入 `storage_key`、`content_type`、`bytes`、`sha256` 与 `media_simulated`（下载适配器返回的是样例视频时为 true；任务已过期时跳过）。已有的是样例视频而当前下载适配器不是 mock 时，重新分析会重新下载并覆盖。下载失败时分析标记为 `failed`，原因写入 `error`。
- 存储 key：`video-analysis/<analysisId>/source.<ext>`（上传与下载相同）。

### 配置

| 变量                                                        | 作用                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `VIDEO_ANALYSIS_TIMEOUT_MS`                                 | 单次 Agent 分析超时，默认 900000                                                                                                                                                                                                                             |
| `VIDEO_REVIEW_VISUAL_TIMEOUT_MS` | 生成前审核视觉核验的单次超时，默认 300000，超时自动重试一次 |
| `VIDEO_ANALYSIS_FRAME_COUNT`                                | 至少抽取的关键帧数（1–16），默认 8；镜头太少时按时长均匀补足                                                                                                                                                                                                 |
| `VIDEO_ANALYSIS_MAX_FRAMES`                                 | 最多抽取的关键帧数（1–32），默认 24                                                                                                                                                                                                                          |
| `VIDEO_ANALYSIS_SCENE_THRESHOLD`                            | 镜头切换检测阈值（ffmpeg scene 分数 0.05–0.9，越小越敏感），默认 0.3                                                                                                                                                                                         |
| `VIDEO_DOWNLOAD_PROVIDER`                                   | 按链接下载视频：`mock`（内置样例视频，默认）或 `ytdlp`；相关变量 `VIDEO_DOWNLOAD_TIMEOUT_MS`（默认 600000）、`YTDLP_PATH`、`YTDLP_COOKIES_FILE`，见 `integrations/README.md`。mock 下载与真实 Agent 一起使用时启动告警，详情页与爆款内容拆解也会标出样例视频 |
| `FFMPEG_PATH`、`FFPROBE_PATH`                               | 抽帧使用的 ffmpeg / ffprobe                                                                                                                                                                                                                                  |
| `MASTRA_VIDEO_ANALYSIS_ENGINE`、`RAKAZO_VIDEO_ANALYSIS_BOT` | 分析使用的 Agent 引擎、分析校验使用的 bot                                                                                                                                                                                                                    |

## 依赖

- 业务模块：`knowledge`（仅使用其导出的 `KnowledgeSearchService` 检索写脚本参考资料并读取行业版位画像与爆款规律、`KnowledgeCandidateService` 提交分析结果入库审批）、`enterprise`（仅 `EnterpriseProfileQueryService`：校验分析任务与生成任务指定的企业画像，在分析、写脚本时取画像要点，并解析分析结果入库候选的归属企业）。
- 接入能力：`storage`、`video-download`（按链接下载待分析的视频）、`agent`（写脚本、Remotion 画面代码、分析视频）、`reviewer`（bot 校验）、`publisher`（发布与读取平台数据）。`video-gen` 用于 ComfyUI 镜头生成；`tts` 仍没有调用方。

## 规划

后续接入真实 TTS，支持自动配音；镜头生成由[百炼直连](../../integrations/README.md#百炼视频直连)或下述 ComfyUI 提供，交给 `compose/` 合成器合成成片。

## ComfyUI 镜头素材

video-clips 队列只在 VideoWorkerModule 注册，执行镜头生成及自动剪辑，不阻塞 video-studio 的脚本任务。video-compose 队列同样只在 worker 注册，由 VideoComposeProcessor 单并发执行用户提交的合成（任务编号 `<id>-compose-<attempt>`），只接受 `operation=compose`；合成运行状态先查 video-compose，再回退查本轮镜头任务（自动剪辑）。队列 attempts=1；查询与下载遇到可重试接入错误最多连续重试 3 次，耗尽后保留外部引用供下一次渲染恢复，付费提交不自动重试。

- 新增 video_clips 实体及迁移：请求快照（固定版本与服务地址）、inputHash、唯一 requestKey、状态、prompt id、可取得的厂商 task id、storageKey。外部引用不作为 API 数据返回。
- POST /video-generations/:id/render 可选 clipAudio、regenerateClipIds、clipResolution（480P/720P/1080P）与 clipModel（happywan/happywan-prime）。clipAudio、clipResolution、clipModel 未传沿用该任务设置（存于 video_generations.clip_audio / clip_resolution / clip_model，为空表示沿用服务端默认），clip_audio 默认 false。原 generateClips 开关已删除：每次渲染都生成镜头素材，提交前必须已确认三视图设定图（首帧模式还需首帧图）。未知/执行中素材不能勾选重做。渲染前检查所有镜头时长与参数，先条件更新生成任务再投递队列。
- GET /video-generations/:id/clips 返回最近 200 条素材；GET /video-generations/:id/clips/:clipId/media 提供片段预览（OSS 时 302 跳转到短期签名链接，否则带 Range 流式返回）。
- 素材状态：pending → submitting → running → generated → succeeded；明确失败为 failed，提交不确定或远端记录丢失为 unknown。恢复 submitting/unknown 时先查询关联标识，禁止直接提交。
- 同生成任务、同镜头序号、相同规范化生成输入复用素材；字幕文字不参与哈希。字幕开关只影响合成，不进入镜头提示词与哈希，切换时已有素材全部复用、不重新计费；脚本提示词要求负面提示词始终包含 `on-screen text, subtitles, captions, watermark`。明确重做创建新记录。素材路径 video-studio/clips/<generationId>/<clipId>.mp4，不绑定渲染 attempt。
- 原生声音：clipAudio 为 true 时快照写入 `audio: true`，三种 HappyWan 工作流均开启音轨，提示词追加声音要求（环境声、动作声，无旁白与背景音乐），脚本提示词同步要求画面设计可发声的动作；关闭时快照不写 audio 字段，旧素材哈希不变、继续复用。开关变化会生成新素材并再次计费。
- 首版 happywan-t2v-v1 不使用参考图，不生成音轨；当前文生视频为 happywan-t2v-v2，带首帧图为图生视频 happywan-i2v-v1，带参考图为参考图生视频 happywan-r2v-v1（HappyWan Preview Reference To Video，参考图按顺序经 LoadImage 节点 10、11… 接到动态输入 image_01、image_02…）。HappyWan 只接受宽高比 0.4～2.5 的图片，提交前 `clips/clip-image-fitter` 把超出范围的设定图、参考图、首帧图居中补白边（ffmpeg）存到 `video-studio/clip-inputs/<生成任务 id>/<原图哈希>`，快照引用补边后的图；补边图按原图哈希缓存，重试不会改变请求哈希。画质与模型按任务选择，未选择时画质取 COMFYUI_VIDEO_RESOLUTION（默认 720P）、模型取 happywan；两者与配图（首帧 / 参考图的存储 key 与 sha256）写入素材请求快照，任一变化会生成新素材并再次计费，默认模型不写入快照以复用旧素材，旧快照按 720P 与 happywan 恢复；短于 2 秒的生成段请求 2 秒再裁切，其他小数时长向上取整，每段不超过 45 秒（智能分组时为一个生成段、逐镜头时为单个镜头、整段时为整条时间轴）。
- 合成（`compose/`）：按投放比例输出 720x1280 / 1280x720 / 720x720、30fps；每个片段等比缩小后补黑边，不足时用末帧补齐、超出时裁到该段覆盖的分镜总时长，整段片段（WHOLE_VIDEO_SHOT_INDEX）铺满全片、字幕仍按镜头时间段切换。开启声音时逐片段保留原声（ffprobe 检测不到音轨的片段补静音并记警告），关闭时整片为静音 AAC 音轨。开启字幕烧录时用 drawtext 叠加在画面下方，关闭时不绘制字幕、不查找字体；不加水印。镜头生成失败则渲染失败，不再用首帧图、参考图或三视图设定图拼静态画面。
- 结果未知时在 ComfyUI 核对原任务；history 为实例内历史，清理/重启可能使自动恢复失效。厂商 task id 仅在工作流输出可取得时保存。已输出 task_id 且仅保存节点失败时，适配器通过 ComfyUI 的 HappyWan Query Task 查询原结果并由 KnowFrame 下载，恢复工作流不包含付费生成节点。

验证：单测覆盖响应丢失、恢复、下载失败耗尽、显式重做与跨渲染复用；RUN_CLIP_RENDER_SMOKE=1 可运行 clip-render.smoke.spec.ts（旧渲染器）与 clip-compose.smoke.spec.ts（新合成器：有声 / 静音两种输出），以本地素材检查，不提交云任务。

### OSS 存储归属

所有参考图片、抽帧、分析视频、生成镜头与成片均通过 STORAGE_PORT 读写；选择 oss 后业务模块和媒体 HTTP 接口无需改变。新 happywan-t2v-v2 工作流仅返回结果链接，由 KnowFrame 下载保存；v1 请求快照仍可恢复，升级不改变旧镜头复用规则。现有本地媒体迁移见 [存储说明](../../integrations/storage/README.md)。

## 跨段衔接、恢复和字幕

生成前审核、预览和执行使用共同的段首设置。分镜的可选 entryGuide 保存于原 shots JSON。tail 表示上段末帧起拍，context 表示末帧追加到已有参考图末尾，UUID 仅允许本任务的普通参考图。未设置沿用历史请求。上游版本与实际裁切时长参与匹配，预估不取媒体。worker 通过本模块 FFmpeg 封装抽取 PNG，按任务、来源版本及截点缓存，提交时使用真实文件哈希。新引导请求必须显式授权付费范围。素材响应可含 previousClipId 和 updatedAt。

ClipRecoveryService 在 worker 逐企业检查失活的镜头任务。原队列记录缺失或仍在执行时跳过。计划为空、缺少镜头 ID 或包含不可自动恢复的动作时，仅将对应渲染轮次标记为视频阶段失败，并提示用户重新确认后渲染。恢复使用空授权和旧轮次条件更新。此外，执行中（running / generated）且已有厂商任务号、超过 5 分钟无人查单的镜头，只要所属生成任务没有存活的渲染任务（不论生成任务当前是 scripted、failed 还是其他状态），巡检都会按原快照查一次单：完成则下载入库并标记成功，明确失败则标记失败，仍在执行或网络异常则留待下次巡检；只查询不提交，不产生新费用，也不推进生成任务状态，下次预览会把它识别为可复用。人工渲染和巡检在查单前及查单异常后读取同一外部任务的本地状态。已入库的素材直接复用，已确认生成的镜头无需再次查单。双方按镜头 ID 与外部任务号锁行取回，等待方读取已保存的文件。进程中断后数据库释放事务锁，后续执行器可接手 generated 镜头。

轮询查单或下载出现可重试错误（网络中断、超时、5xx、限流）时继续重试，连续失败至少 3 次且持续超过 VIDEO_GEN_POLL_ERROR_TOLERANCE_MS（默认 600000）才判定本轮失败；每次失败都会记录带底层网络原因的警告日志。合成可选 captionPosition，仅作用于字幕滤镜，默认位置保持兼容。

FFmpeg 合成字幕按 30 fps 输出帧序号烧录，起点包含、终点排除；跨批字幕先换算全片帧号再按批次裁切。默认临时根目录为系统临时目录下的 knowframe-clip-compose，每次尝试按 worker PID、任务键与 UUID 隔离。启动时仅回收超过 24 小时且可确认所属进程已退出的尝试目录。旧版散落在系统临时目录的文件不在扫描范围内。

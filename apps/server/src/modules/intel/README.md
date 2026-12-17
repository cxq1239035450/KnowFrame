# intel — ① 情报中心

情报中心有四部分，都以**行业采集配置**（垂直行业的关键词、Hashtag、版位、目标市场与内容语言）为组织单位：

- **热点资讯**：按采集批次从外部采集行业动态（优先最近 30 天的热点；来源类型只采 `industry`，竞品、宣传片等类型保留在枚举中用于展示历史资料），完成清洗、去重和溯源标注后保存；由 bot（Rakazo）校验整批结果并生成评分表，再把新资料提交为知识库的**入库候选**。
- **爆款内容**：由 Agent 按行业关键词 / Hashtag 联网采集 TikTok、YouTube、Instagram、Facebook 共 7 个版位的爆款内容（链接、账号、时长、开场钩子、原帖 Hashtag、中文内容标签、可选的播放与互动数据、评论样本、爆款原因）。打开内容页面与资讯原文时优先用 crawler-hub 的 `fetch_page`（Agent 注册了 hub MCP 时，见 `docs/crawler-hub-integration.md`）。平台页面常因登录或反爬打不开，此时允许使用搜索结果中直接给出的链接与页面摘录，并用数据依据 `dataSource` 区分 `page`（打开页面核对）与 `search`（搜索摘录）；拿不到的互动数据留空，绝不估算。bot 校验整批结果。内容本身不入库，只作为用户画像与爆款规律总结的依据。批次首次采集到的内容会发布 `intel.social.collected` 事件，由首页 worker 自动发起**视频拆解**（按链接下载视频后分析剧本、运镜、产品与所选补充维度，经 bot 校验后进入入库审批，见 `video` 与 `home` 模块）。
- **用户画像**：爆款内容批次校验通过后，为批次中每个有内容的版位生成一个画像版本（行业采集配置 × 版位 × 市场 × 语言），由 Agent 根据评论与互动**推断**受众画像，完成后提交为入库候选（`kind = persona`），并在正文与元数据中标明是推断结果，不是平台统计数据。
- **爆款规律总结**：爆款内容批次采集到内容后（不等 bot 校验），由 Agent 归纳整批内容的选题方向、前 3 秒钩子、高频内容标签、文案建议、推荐 Hashtag、发布时间规律与版位差异，完成后提交为入库候选（`kind = trend`）。审批入库后，视频工作室写脚本时按行业、版位、市场与语言取最新一条作为参考。

情报模块不直接写入知识库：候选经 Agent 评估、人工审批通过后才入库。可按各行业采集配置自己的定时设置（频率、每天 1–3 个执行时刻、采集内容）定时采集热点资讯与爆款内容。

## 企业工作空间

手动、助手和定时创建的批次在写入时就固定所属企业。行业配置、资讯内容、爆款链接、画像版本和定时批次按企业独立去重。各企业可使用相同的配置名，也可分别采集同一链接。

创建批次省略 `profileId` 时使用当前企业。显式传入时必须与当前企业一致且画像已生成完成，否则返回 409。采集时只读取本企业画像。画像暂不可用时，仍可按批次条件采集。画像要点（企业、产品、目标客户、想要 / 不想要的内容等）进入采集提示词，让 Agent 优先采集与企业相关的内容；爆款内容采集后还会用画像“不想要的内容”做确定性的关键词过滤，命中的内容直接丢弃（记录日志）。定时器逐个进入企业工作空间，仅读取该企业启用的配置。每个批次及后续任务都保留原企业，单个企业的派发失败不影响其他企业。

## Agent 调用反馈

只有成功更新批次状态的执行才向对应的 Agent 调用写入一条 `output`。热点资讯和爆款内容分别关联 `collectIntel` 与 `collectSocialVideos`，爬虫批次不参与。指标 `itemCount` 为本批有效条数，`newItemCount` 为首次采到的条数。完整结束时 `partial=0`，爆款采集中断后保留已落库的部分结果时 `partial=1`。中途进度不重复计数，完整空批次也记录零条。

评分表保存成功后按校验轮次记录 `review` 与分数。重试复用已保存评分表时不重复记分。热点资讯候选保留原批次 ID 和采集方式，以便审批完成后追溯采集调用。批次评分和单条候选审批分开统计。

## 爆款内容检索策略

爆款内容采集有三项**检索策略**（`searchStrategies`，枚举 `SocialSearchStrategy`），用来减少与以往批次重复、扩大召回。行业采集配置保存默认取值（新建默认全部启用），手动采集可以改选，不传时取配置的取值，没有配置时全部启用；定时批次沿用配置的取值，批次记录本次实际使用的策略：

- `exclude-seen` 排除已采内容：把同一配置（未关联配置时为同一市场）在本次版位上、批次创建之前首次采集到的最近 50 条链接写进提示词，要求 Agent 不再返回。
- `rotate-angles` 轮换搜索角度：按批次 id 确定性选 3 个搜索角度（测评、教程、对比、工厂、案例等），并轮换关键词与 Hashtag 的顺序。
- `profile-terms` 画像扩充搜索词：从企业画像的产品名、产品类别、应用场景、关键词与 Hashtag 中取最多 12 个与批次检索词不重复的词，作为额外搜索词。

三项都只依赖批次 id 与批次创建之前的数据，同一批次重试时提示词不变。采集成功但没有内容的批次直接完成，不做 bot 校验；前端显示“未搜到内容”和原因，不显示“待校验”。

## 结构

| 位置                                                                  | 职责                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `topics/intel-topic.service.ts`                                       | 行业采集配置的列表、详情、新建、部分修改、关联数据统计与删除；由企业画像生成配置建议并创建配置；同一企业内未删除的配置名称不区分大小写唯一。删除为软删除（`deleted_at`）：历史批次、资讯、内容与画像保留，企业画像上的关联解除，删除后可同名重建                                                                                                                                                                                  |
| `topics/topic-names.ts`                                               | 按 id 批量读取配置名称（含已删除的配置，名称后标注“（已删除）”），供批次、内容与画像的对外结构展示                                                                                                                                                                                                                                                                                                                                |
| `collections/intel-collection.service.ts`                             | 采集批次的创建与下发（手动 / 定时；热点资讯或爆款内容；热点资讯固定只采行业动态 `NEWS_SOURCE_TYPES`）、查询、重新校验、重新生成爆款规律总结；创建时校验并记录批次指定的企业画像 `profileId`                                                                                                                                                                                                                                       |
| `collectors/intel-collector.service.ts`                               | 热点资讯按批次记录的采集方式获取原始文档：`agent`（Mastra Agent 搜索并抓取网页）或 `crawler`（`CRAWLER_PROVIDER` 指定的爬虫）                                                                                                                                                                                                                                                                                                     |
| `collectors/intel-collect-prompt.ts`                                  | 纯函数：组织交给 Agent 的热点资讯采集要求（关键词、来源类型、近 30 天优先、条数上限、真实可验证的 URL、原始发布时间、不得编造）；可注入企业画像要点（优先采集与企业相关、明显属于“不想要的内容”不返回）                                                                                                                                                                                                                           |
| `pipeline/`                                                           | 纯函数管线：`clean`（清洗）→ `dedupe`（按内容哈希去重）→ `provenance`（校验并标注来源与时间）                                                                                                                                                                                                                                                                                                                                     |
| `intel-collect.service.ts`                                            | 采集任务：热点资讯走 采集 → 管线 → 保存新资料；爆款内容交给 `SocialCollectService`；随后批次进入校验或直接完成 → 下发校验任务（爆款内容同时下发总结任务），整体幂等。执行时按批次 `profileId` 解析企业画像要点（显式画像异常或没有画像时记日志并继续不结合）                                                                                                                                                                      |
| `social/social-collect-prompt.ts`                                     | 纯函数：爆款内容采集提示词（逐版位搜索方法、近期内容不足时逐级放宽时间范围）与输出 JSON Schema（`placement` 限定为本次要求的版位）；可注入企业画像要点（优先“想要的内容”、明显不想要或明显无关不返回），按检索策略附上近期已采集链接、本批次搜索角度与画像扩充搜索词                                                                                                                                                              |
| `social/social-search-strategy.ts`                                    | 纯函数：检索策略的计算——按批次 id 确定性选搜索角度、轮换关键词顺序，由企业画像整理扩充搜索词；不访问数据库                                                                                                                                                                                                                                                                                                                        |
| `social/social-normalize.ts`                                          | 纯函数：逐条校验 Agent 返回的内容（版位以链接形态为准、互动数据只接受整数否则为 null、内容标签不足下限的丢弃），去重并截断条数                                                                                                                                                                                                                                                                                                    |
| `social/social-url.ts`                                                | 纯函数：链接归一化（去跟踪参数）、去重键 `url_key`、YouTube 链接改写为 Shorts 链接                                                                                                                                                                                                                                                                                                                                                |
| `social/social-profile-filter.ts`                                     | 纯函数：企业画像“不想要的内容”关键词过滤（标题、描述、内容标签、Hashtag 的不区分大小写子串匹配），返回命中的关键词                                                                                                                                                                                                                                                                                                                |
| `social/social-labels.ts`                                             | 版位链接形态、搜索站内限定与数据依据的中文说明                                                                                                                                                                                                                                                                                                                                                                                    |
| `social/social-collect.service.ts`                                    | 爆款内容采集：Agent 联网采集（提示词可带企业画像要点，按批次检索策略查询近期已采集链接、轮换搜索角度、扩充搜索词）→ 规范化 → 画像“不想要的内容”过滤（命中的丢弃并记日志）→ 按 `url_key` 写入新内容、合并已有内容（只用非空新数据覆盖）→ 批次记录 `videoIds` → 有首次采集到的内容时发布 `intel.social.collected`；Agent 边采边交的内容随时写入并记到采集中的批次上（页面采集中即可看到），重试耗尽或 worker 反复中断时按已写入内容结束采集（`completeWithPartial`，原因记在 `error`）                                                                                                                   |
| `social/social-video.service.ts`                                      | 爆款内容查询（版位、平台、行业采集配置、标签、市场、语言、批次、时间过滤，最近 / 播放量排序）                                                                                                                                                                                                                                                                                                                                     |
| `personas/audience-persona-prompt.ts`                                 | 纯函数：挑选依据内容（播放量优先）、画像推断提示词与输出 JSON Schema（依据链接限定为提供的内容链接）                                                                                                                                                                                                                                                                                                                              |
| `personas/audience-persona-normalize.ts`                              | 纯函数：规整 Agent 返回的画像，依据只保留提供的内容链接                                                                                                                                                                                                                                                                                                                                                                           |
| `personas/persona-knowledge.ts`                                       | 纯函数：画像入库候选的槽位键、标题与 Markdown 正文（开头声明为推断结果）                                                                                                                                                                                                                                                                                                                                                          |
| `personas/audience-persona.service.ts`                                | 画像的生成（批次触发 / 手动重新生成）、推断任务、提交入库审批与查询                                                                                                                                                                                                                                                                                                                                                               |
| `summaries/trend-summary-prompt.ts`                                   | 纯函数：爆款规律总结提示词、高频内容标签统计（服务端计算，不交给 Agent）与输出 JSON Schema                                                                                                                                                                                                                                                                                                                                        |
| `summaries/trend-summary-normalize.ts`                                | 纯函数：规整 Agent 返回的总结（Hashtag 规范化去重、版位说明只保留批次版位、依据只保留提供的内容链接），写入高频内容标签                                                                                                                                                                                                                                                                                                           |
| `summaries/trend-knowledge.ts`                                        | 纯函数：总结入库候选的标题与 Markdown 正文（开头声明为 Agent 归纳结果）                                                                                                                                                                                                                                                                                                                                                           |
| `summaries/trend-summary.service.ts`                                  | 总结任务：Agent 总结 → 规范化 → 条件保存 → 提交入库审批                                                                                                                                                                                                                                                                                                                                                                           |
| `review/intel-review-material.ts`、`review/social-review-material.ts` | 纯函数：把批次组织为交给 bot 的 Markdown 材料，条目带序号 `[n]`                                                                                                                                                                                                                                                                                                                                                                   |
| `review/intel-review.service.ts`                                      | 校验任务：bot 生成评分表 → 保存 → 热点资讯把每篇新资料连同评分表提交为入库候选；爆款内容为每个有内容的版位创建画像并投递推断 → 批次完成                                                                                                                                                                                                                                                                                           |
| `schedule/topic-schedule.ts`                                          | 定时规则纯函数：按频率、执行时刻与每周执行日在 `INTEL_SCHEDULE_TZ` 下计算到期时刻与下一次执行时间                                                                                                                                                                                                                                                                                                                                 |
| `schedule/intel-schedule.service.ts`                                  | 定时采集：启动时注册 / 移除每分钟一次的检查器，找出各配置已到期的执行时刻并创建批次；提供状态与各配置下一次执行时间                                                                                                                                                                                                                                                                                                               |
| `intel.events.ts`                                                     | 对外发布的领域事件：`intel.social.collected`（`{ collectionId, newVideoIds, analysisAspects }`），爆款内容批次推进状态后在 worker 进程内发布；同一批次的重复执行（过期任务）不再发布                                                                                                                                                                                                                                              |
| `intel.processor.ts`                                                  | `intel` 队列处理器（采集、校验、画像推断、爆款规律总结、定时采集），只在 `intel-worker.module.ts` 中注册                                                                                                                                                                                                                                                                                                                          |
| `intel.service.ts`                                                    | 资料分页查询                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `overview/intel-overview.ts`、`overview/intel-overview.service.ts`    | 首页概览（对外导出 `IntelOverviewService`）：采集批次、资料、爆款内容、启用配置的数量，失败事项，最近采集批次动态与近 7 天新增资料 / 爆款内容趋势；`overview/intel-task-activities.ts` 把采集批次、爆款规律总结与用户画像推断映射为后台任务动态                                                                                                                                                                                   |
| `entities/`                                                           | `intel_topics`（行业采集配置，`name_key` 在企业内唯一，含自动拆解的补充维度 `analysis_aspects`）、`intel_collections`（采集批次，含校验与总结状态、自动拆解的补充维度 `analysis_aspects`）、`intel_items`（资料，`content_hash` 在企业内唯一）、`intel_social_videos`（爆款内容，`url_key` 在企业内唯一）、`intel_audience_personas`（用户画像，按配置 × 版位 × 市场 × 语言分版本，批次触发时 `(collection_id, placement)` 唯一） |

## 依赖

- 业务模块：`knowledge`（仅 `KnowledgeCandidateService` 及其导出的幂等键函数 `sourceKeyOfIntel`）、`enterprise`（仅 `EnterpriseProfileQueryService`：由企业画像生成行业采集配置、按批次指定的画像取提示词要点、解析入库候选的归属企业）。自动拆解不 import `video`：通过 `intel.social.collected` 事件交给 `home` 派发。
- 接入能力：`agent`（`collectIntel`、`collectSocialVideos`、`inferAudiencePersona`、`summarizeSocialTrends`）、`crawler`、`reviewer`（bot 校验）。

## 接口

| 方法   | 路径                                           | 说明                                                                                                                                                                                                                                                                                                      |
| ------ | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/intel-items`                          | 资料列表（`sourceType`、`collectionId`、`topicId`、`market`、`language`、`keyword` 标题与正文包含匹配、分页）                                                                                                                                                                                             |
| GET    | `/api/v1/intel-topics`                         | 行业采集配置列表（`enabled`、分页）                                                                                                                                                                                                                                                                       |
| POST   | `/api/v1/intel-topics`                         | 新建配置（`name`、`keywords`、`hashtags`、`placements`、`market`、`language`、`enabled`、`analysisAspects`（新内容自动拆解的补充维度，默认全部，可为空）、`searchStrategies`（爆款内容检索策略，默认全部，可为空）；关键词与 Hashtag 至少一个），返回 201；名称重复 409                                   |
| GET    | `/api/v1/intel-topics/from-profile/:profileId` | 由已完成的企业画像生成行业采集配置建议                                                                                                                                                                                                                                                                    |
| POST   | `/api/v1/intel-topics/from-profile/:profileId` | 按确认后的建议创建配置并关联画像；画像已有关联且配置仍存在时 409                                                                                                                                                                                                                                          |
| GET    | `/api/v1/intel-topics/:id`                     | 配置详情                                                                                                                                                                                                                                                                                                  |
| PATCH  | `/api/v1/intel-topics/:id`                     | 部分修改（停用传 `enabled: false`）；改名重复 409                                                                                                                                                                                                                                                         |
| GET    | `/api/v1/intel-topics/:id/usage`               | 删除前查看关联的历史数据数量（采集批次、热点资讯、爆款内容、用户画像）                                                                                                                                                                                                                                    |
| DELETE | `/api/v1/intel-topics/:id`                     | 软删除配置：不再出现在列表、定时采集与新建采集中，历史数据保留，解除企业画像关联；不存在 404                                                                                                                                                                                                              |
| GET    | `/api/v1/intel-collections`                    | 采集批次列表（`status`、`kind`、`trigger`、`topicId`、分页，按创建时间倒序）                                                                                                                                                                                                                              |
| POST   | `/api/v1/intel-collections`                    | 手动发起热点资讯采集（`keywords`、可选 `topicId`、`profileId`、`market`、`language`；只采行业动态），返回 202 与批次；`profileId` 指定的画像未生成完成 409                                                                                                                                                |
| POST   | `/api/v1/intel-collections/social-videos`      | 手动发起爆款内容采集（可选 `topicId`、`keywords`、`hashtags`、`placements`、`market`、`language`、`profileId`、`analysisAspects`、`searchStrategies`；不传 `analysisAspects` / `searchStrategies` 时取配置的取值，没有配置时全部），返回 202 与批次；配置不存在 404；`profileId` 指定的画像未生成完成 409 |
| GET    | `/api/v1/intel-collections/:id`                | 批次详情（含评分表与 `review.running`、爆款规律总结 `trendSummary` 与 `summaryStatus` / `summaryRunning` / `summaryError` / `summaryCandidateId`）                                                                                                                                                        |
| POST   | `/api/v1/intel-collections/:id/reviews`        | 重新校验，返回 202；校验中、无资料（爆款内容为无内容）或已完成时返回 409                                                                                                                                                                                                                                  |
| POST   | `/api/v1/intel-collections/:id/summaries`      | 重新生成爆款规律总结，返回 202（`summaryAttempt + 1`，提交为新的入库候选）；不是爆款内容批次、采集未成功完成、没有内容或总结执行中返回 409                                                                                                                                                                |
| GET    | `/api/v1/social-videos`                        | 爆款内容列表（`placement`、`platform`、`topicId`、`tag`、`market`、`language`、`collectionId`、`since`、`sort=recent\|views`、分页）                                                                                                                                                                      |
| GET    | `/api/v1/social-videos/:id`                    | 爆款内容详情                                                                                                                                                                                                                                                                                              |
| GET    | `/api/v1/audience-personas`                    | 用户画像列表（`topicId`、`placement`、`platform`、`market`、`language`、`latest`（默认 true，只返回每个槽位的最新版本）、分页）                                                                                                                                                                           |
| POST   | `/api/v1/audience-personas`                    | 重新生成画像（`topicId`、`placement`、`market`、`language`），返回 202 与 `generating` 的新版本；没有内容或已在生成中 409                                                                                                                                                                                 |
| GET    | `/api/v1/audience-personas/:id`                | 用户画像详情                                                                                                                                                                                                                                                                                              |
| GET    | `/api/v1/intel-schedule`                       | 定时采集状态（总开关、时区、最早的 `nextRunAt`、`lastRunAt`、参与定时的配置数）                                                                                                                                                                                                                           |

## 状态机

采集批次 `status`：

```text
collecting ─┬─► reviewing ─► completed
            ├─► completed（没有新资料 / 没有采集到内容，跳过校验）
            └─► failed（采集重试耗尽或下发失败；爆款内容批次已边采边写入内容时改为按已有内容进入 reviewing）

completed（校验失败 / 提交候选或生成画像失败）─► reviewing（重新校验，reviewAttempt + 1）
```

bot 校验 `review.status`：`pending` → `running` → `completed`（评分表已保存）；重试耗尽为 `failed`。

- 热点资讯没有新资料时批次直接 `completed`，`review.status` 保持 `pending`（`newItemCount = 0` 表示未执行校验），不能重新校验。爆款内容只要采集到内容（含之前采集过的）就进入校验，以 `itemCount` 判断。
- 校验重试耗尽：评分表未保存时 `review.status = failed`；评分表已保存、只是后续步骤失败时保留评分表，在批次 `error` 上记录“提交入库审批失败”（热点资讯）或“生成用户画像失败”（爆款内容）。两种情况都可以重新校验。
- `review.running`：当前 `reviewAttempt` 的队列任务仍在排队或执行；批次停在 `reviewing` 但没有对应任务时视为中断，可以重新校验。

爆款规律总结 `summaryStatus`（只有爆款内容批次）：

```text
none ─► generating ─┬─► completed（已保存总结并提交入库候选）
                    └─► failed（重试耗尽或结果不可用）
completed / failed / 中断的 generating ─► generating（重新生成，summaryAttempt + 1）
```

- 采集到内容时与 bot 校验同时开始（`summaryAttempt = 1`）；没有采集到内容时保持 `none`。总结与校验互不等待，校验失败不影响总结。
- `summaryRunning`：当前 `summaryAttempt` 的队列任务仍在排队或执行；停在 `generating` 但没有对应任务时视为中断，可以重新生成。

用户画像 `status`：`generating` → `completed`；推断重试耗尽或结果不可用为 `failed`。重新生成总是创建新版本（`version + 1`），不覆盖历史版本。

## 队列任务

| 任务             | jobId                                             | 说明                                                                                                                                                                                                     |
| ---------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `collect`        | `<collectionId>-collect`                          | 数据 `{ workspaceId, collectionId, keywords, sourceTypes }`；Agent 幂等键：热点资讯 `<collectionId>-collect`，爆款内容 `<collectionId>-social`                                                           |
| `intel-review`   | `<collectionId>-review-<reviewAttempt>`           | 数据 `{ workspaceId, collectionId, attempt }`；attempt 与批次不一致的任务直接跳过；bot 幂等键与 jobId 相同；爆款内容批次使用评分对象 `intel-social`                                                      |
| `intel-persona`  | `<personaId>-persona`                             | 数据 `{ workspaceId, personaId }`；只处理 `generating` 的画像（已完成但未提交候选时只补做提交）；Agent 幂等键与 jobId 相同                                                                               |
| `intel-summary`  | `<collectionId>-summary-<summaryAttempt>`         | 数据 `{ workspaceId, collectionId, attempt }`；只处理 attempt 一致且 `generating` 的批次（已完成但未提交候选时只补做提交）；Agent 幂等键与 jobId 相同，超时 `INTEL_SUMMARY_TIMEOUT_MS`                   |
| `intel-schedule` | 由 job scheduler `intel-schedule-tick` 每分钟生成 | 以计划触发时刻（`job.opts.prevMillis`）为准，为到期的执行时刻创建 `<本地日期>-<HHmm>-<配置 id>-news` / `-social` 批次（`schedule_key` 在企业内唯一）；不保留成功记录、不重试，避免挤掉采集任务的去重记录 |

入库候选沿用来源批次的企业。手动重新生成用户画像时，沿用当前工作空间。若 `EnterpriseProfileQueryService.resolveKnowledgeOwner` 无法确认原企业仍存在，任务会跳过提交并记录告警。

- 资料：`source = intel`、`sourceRef = 资料 id`、`sourceKey = intel:<内容哈希>`、`kind = source`、`category = 来源类型`，元数据 `{ provenance, contentHash, collectionId }`，附本批次评分表。
- 用户画像：`source = audience-persona`、`sourceRef = 画像 id`、`sourceKey = audience-persona:<画像 id>`、`kind = persona`、`category = persona`，元数据 `{ slotKey, placement, platform, market, language, topicId, topicName, personaId, personaVersion, collectionId, confidence, evidence, inferred: true }`；槽位键 `persona:<配置 id 或 general>:<版位>:<市场>:<语言或 any>` 让同一槽位的各版本写入同一知识条目。附触发批次的评分表（手动重新生成为空）。提交成功后记录 `candidateId` 并累加批次的 `candidateCount`。
- 爆款规律总结：`source = intel-social-summary`、`sourceRef = 批次 id`、`sourceKey = intel-social-summary:<批次 id>-<summaryAttempt>`、`kind = trend`、`category = trend`，元数据 `{ topicId, topicName, placements, market, language, collectionId, summaryAttempt, collectedAt, confidence, hashtagSuggestions, evidence, inferred: true }`，附批次当时的评分表（可能为空）。每轮总结是独立条目，提交成功后记录 `summaryCandidateId` 并累加批次的 `candidateCount`。

## 定时采集

- `INTEL_SCHEDULE_ENABLED` 是总开关：打开时 API 与 worker 启动时注册每分钟一次的检查器 `intel-schedule-tick`，关闭时移除；启动时总会移除旧的 `intel-daily`。
- 每个配置自己设置频率（每天 / 工作日 / 每周指定几天 / 仅手动）、每天 1–3 个执行时刻（HH:mm，按 `INTEL_SCHEDULE_TZ`）和定时采集的内容（热点资讯、爆款内容可分别关闭）。停用或仅手动的配置不参与。
- 错过的执行时刻（服务停止、任务排队）在 2 小时内补跑，超过即放弃；配置创建之前的时刻不补跑。补跑窗口内的重复检查复用已有批次，仍在采集中的批次按 jobId 重新投递，已结束的不再处理。
- 每个到期时刻按勾选的内容创建一批热点资讯（关键词为配置的关键词，没有关键词时用 Hashtag 正文）与一批爆款内容（配置的关键词、Hashtag 与版位），批次沿用配置的市场与语言；爆款内容批次记录配置的补充维度用于自动拆解，热点资讯批次为空。
- 一个批次下发失败不影响其他批次，下一分钟的检查会在补跑窗口内重新派发。

## 配置

`INTEL_COLLECTOR`（`agent` / `crawler`，只影响热点资讯；爆款内容固定由 Agent 采集）、`INTEL_MAX_ITEMS`、`INTEL_COLLECT_TIMEOUT_MS`、`INTEL_SOCIAL_MAX_VIDEOS`、`INTEL_SOCIAL_TIMEOUT_MS`、`INTEL_PERSONA_MAX_VIDEOS`、`INTEL_PERSONA_TIMEOUT_MS`、`INTEL_SUMMARY_TIMEOUT_MS`、`INTEL_SCHEDULE_ENABLED`、`INTEL_SCHEDULE_TZ`、`RAKAZO_REVIEW_TIMEOUT_MS`（bot 校验超时）；Agent 引擎可按能力用 `MASTRA_INTEL_ENGINE`、`MASTRA_INTEL_SOCIAL_ENGINE`、`MASTRA_PERSONA_ENGINE`、`MASTRA_INTEL_SUMMARY_ENGINE` 覆盖。

## 约束

- 每条资料必须带来源 URL、来源名称、`fetchedAt`、`publishedAt`（可为空）与内容哈希。
- 爆款内容的链接必须属于所在版位；播放与互动数据只记录页面上实际显示的数字，拿不到时为 null，不估算。
- 用户画像与爆款规律总结都是 Agent 的推断，不是平台统计数据；依据只能引用已采集的内容链接。
- 先提交批次状态，再投递队列任务；状态回写都是带前置状态与轮次的条件更新。
- 接入真实爬虫后遵守目标站点的 robots 规则与访问频率限制。

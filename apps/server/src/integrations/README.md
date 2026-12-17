# integrations — 外部能力接入层

所有外部能力都以“接口（port）+ 适配器（adapter）”的形式接入。业务模块只依赖接口，具体用哪个服务由配置决定，可以随时替换或后续再接。规则详见 `AGENTS.md` 第 5 节。

本地自动配音可在 Windows 设置 `TTS_PROVIDER=sapi` 并安装任务输出语言对应的系统语音（如 `zh-CN`、`en-US`）。通过 PowerShell 非交互调用 System.Speech，按任务输出语言精确或前缀匹配已安装语音包，固定命令只从标准输入接收文本，不执行字幕中的指令。每批最多 12 句，超时 90 秒，返回 22050 Hz 单声道 PCM。默认 mock 不提供定时配音。API 与 worker 使用同一配置。

## 能力清单

| 能力     | 目录              | 注入 token            | 使用方                                    | 用途                                                                                                                                                                        | 当前适配器                                         | 后续可接入             |
| -------- | ----------------- | --------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------- |
| Agent    | `agent/`          | `AGENT_PORT`          | intel、knowledge、video、home、enterprise、asset | 短视频脚本编写、Remotion 画面代码编写、情报采集、爆款内容采集、用户画像推断、爆款规律总结、视频分析、入库评估、首页助手问答、企业画像生成、产品三视图与角色设定图生成（每项能力可选 agy / codex）       | mock、mastra                                       | 其他 Agent 框架        |
| bot 校验 | `reviewer/`       | `REVIEWER_PORT`       | intel、video                              | 校验采集结果、视频分析与视频脚本，生成结构化评分表                                                                                                                          | mock、rakazo                                       | 其他 bot 平台          |
| 大模型   | `llm/`            | `LLM_PORT`            | knowledge、home                           | 向量化（入库与检索）；首页助手 `ASSISTANT_DRIVER=llm` 时的原生工具调用对话 `chatWithTools`；`generateText` 当前没有调用方。接入真实向量模型见 `modules/knowledge/README.md` | mock、openai-compatible                            | 各类大模型 API         |
| 采集     | `crawler/`        | `CRAWLER_PORT`        | intel                                     | 网页与平台内容采集                                                                                                                                                          | mock、firecrawl、crawler-hub                       | 其他爬虫服务、平台 API |
| 配音     | `tts/`            | `TTS_PORT`            | video（剪辑合成）                | 文本转语音                                                                                                                                                                  | mock、sapi                                         | TTS 服务               |
| 视频生成 | `video-gen/`      | `VIDEO_GEN_PORT`      | video                                     | 镜头生成                                                                                                                                                                    | dashscope、comfyui                                               | 视频生成模型           |
| 存储     | `storage/`        | `STORAGE_PORT`        | video                                     | 媒体与附件存储                                                                                                                                                              | mock（进程内存）、local（本地磁盘）、oss（阿里云私有对象）                | MinIO / S3             |
| Wiki     | `wiki/`           | `WIKI_PORT`           | knowledge                                 | 归档作品发布为 Wiki 页面（当前没有调用方，保留；页面读取接口也暂无调用方）                                                                                                  | mock、wikijs                                       | 其他 Wiki 系统         |
| 发布     | `publisher/`      | `PUBLISHER_PORT`      | video                                     | 成片发布到社媒平台（幂等键为队列 jobId）、读取已发布视频的累计数据                                                                                                          | mock（模拟上传耗时、确定性失败与随时间增长的数据） | 各平台开放 API         |
| 媒体探测 | `media-probe/`    | `MEDIA_PROBE_PORT`    | asset                                     | 读取上传背景音乐的时长与是否含音轨（`MEDIA_PROBE_PROVIDER`，探测失败时调用方按时长未知处理）                                                                              | mock（只解析 WAV 文件头）、ffprobe（本机 `FFPROBE_PATH`，默认） | 云端媒体处理服务       |
| 视频下载 | `video-download/` | `VIDEO_DOWNLOAD_PORT` | video                                     | 按视频页链接下载视频文件（按链接分析、爆款内容自动拆解）                                                                                                                    | mock（内置 3 秒两镜头样例视频）、ytdlp             | 平台开放 API、下载服务 |

## 已接入的真实服务

### Mastra（Agent）

通过 `AGENT_PORT` 调用时，mock 与 Mastra 都由 [traceAgent](agent/trace-agent.ts) 统一记录。一次接口调用对应一次尝试，适配器内部轮询不额外计数。Mastra 查询已有运行后仅上报运行键摘要和复用标记，未确认时保留空值。脚本的 `trace` 字段只用于本地关联知识版本及业务对象。详见[调用记录与归因](../modules/agent-trace/README.md)。

- 配置：`AGENT_PROVIDER=mastra`、`MASTRA_API_URL`（必填，`mastra dev` 默认 `http://localhost:4111`）、`MASTRA_API_KEY`（Mastra 开启鉴权时填写，作为 Bearer token 发送）、`MASTRA_AGY_WORKFLOW_ID`（默认 `agy-task`）、`MASTRA_CODEX_WORKFLOW_ID`（默认 `codex-task`）、`MASTRA_ENGINE`、各能力的 `MASTRA_*_ENGINE`、`MASTRA_REQUEST_TIMEOUT_MS`、`MASTRA_POLL_INTERVAL_MS`。
- 引擎（CLI）按能力选择：`MASTRA_ENGINE=agy|codex`（默认 `agy`）为默认值，下列变量可单独覆盖，留空沿用默认值。`engineOf(能力)` 返回 `{ id: 'agy'|'codex', label: 'Mastra（<workflow> → <cli>）' }`；`engine` 为 `{ id: 'mastra' }`，label 展示默认引擎。

  | 能力                                  | 覆盖变量                           | 调用方式                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
  | ------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | 短视频脚本 `video-script`             | `MASTRA_VIDEO_SCRIPT_ENGINE`       | `outputFormat: 'json'` + 调用方给出的 JSON Schema，可带一张参考图片                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
  | Remotion 画面代码 `video-composition` | `MASTRA_VIDEO_COMPOSITION_ENGINE`  | `mode: 'accept-edits'`、`cwd` 为 Remotion 项目目录；运行成功后检查目标文件存在                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
  | 情报采集 `intel-collect`              | `MASTRA_INTEL_ENGINE`              | `mode: 'plan'`（只读）、`webSearch: true`、`outputFormat: 'json'` + `{ documents: [{ url, sourceName, title, content, sourceType, publishedAt }] }`（`maxItems` 条）；逐篇 Zod 校验（url 必须是 http(s)，`publishedAt` 统一转 ISO 8601，无法解析为 null），不合格的丢弃并记录警告，全部不合格时报错，结果截断到 `maxItems`                                                                                                                                                                                                                                     |
  | 爆款内容采集 `intel-social`           | `MASTRA_INTEL_SOCIAL_ENGINE`       | `mode: 'plan'`（只读）、`webSearch: true`、`outputFormat: 'json'` + 调用方给出的 JSON Schema；返回未经业务校验的对象，由情报模块逐条校验（平台域名、互动数据只接受整数）                                                                                                                                                                                                                                                                                                                                                                                       |
  | 用户画像推断 `audience-persona`       | `MASTRA_PERSONA_ENGINE`            | `mode: 'plan'`（只读）、`webSearch: true`（可打开给定视频链接查看更多评论）、`outputFormat: 'json'` + 调用方给出的 JSON Schema；返回未经业务校验的对象                                                                                                                                                                                                                                                                                                                                                                                                         |
  | 爆款规律总结 `intel-social-summary`   | `MASTRA_INTEL_SUMMARY_ENGINE`      | `summarizeSocialTrends`：同用户画像推断（只读、`webSearch: true`、调用方给出的 JSON Schema）；返回未经业务校验的对象，由情报模块规范化                                                                                                                                                                                                                                                                                                                                                                                                                         |
  | 视频分析 `video-analysis`             | `MASTRA_VIDEO_ANALYSIS_ENGINE`     | `mode: 'plan'`、`outputFormat: 'json'` + 调用方给出的 JSON Schema；关键帧写为 `frame-01.<ext>`…，按时间顺序在提示词中列出；返回未经业务校验的对象                                                                                                                                                                                                                                                                                                                                                                                                              |
  | 首页助手 `assistant-chat`             | `MASTRA_ASSISTANT_ENGINE`          | `answerAssistant`（首页助手多步工具循环中的一步，幂等键 `<jobId>-step-<步数>`）：`mode: 'plan'`（只读）、不联网、`outputFormat: 'json'` + 调用方给出的 JSON Schema（`{ reply, toolCalls: [{ name, arguments }], actions }`，可调用的工具名在 `toolCalls.items.properties.name.enum` 中，`maxItems: 0` 表示本步不能再调用工具）；Agent 只给出要调用的工具，由后端执行并把结果写入下一步提示词；返回未经业务校验的对象，由首页模块规范化。mock 按问题关键词确定性地选择工具（与 llm mock 共用 `mock-tool-planner.ts`；创作助手会话按镜头、图片、审核、生成预估等关键词选择草稿只读工具），工具用完后返回确定性的回答与一个跳转建议 |
  | 企业画像 `enterprise-profile`         | `MASTRA_ENTERPRISE_PROFILE_ENGINE` | `profileEnterprise`：`mode: 'plan'`（只读）、`webSearch: true`（阅读企业官网的产品与应用页面）、`outputFormat: 'json'` + 调用方给出的 JSON Schema；返回未经业务校验的对象，由企业画像模块规范化（依据只保留官网同域链接）。mock 从提示词的“官网：”一行取官网，返回确定性的阀门企业画像（置信度 low）                                                                                                                                                                                                                                                           |
  | 产品三视图 `product-views`          | `MASTRA_PRODUCT_VIEW_ENGINE`       | `generateProductViews`：`mode: 'accept-edits'`、`cwd` 为本次调用的临时工作目录，提示词给出产品说明（标题、用户文案、参考图片描述）并要求生成一张“三视图设定图”（同一张横向画布上从左到右画出正面、侧面、背面），可附用户产品照片与当前设定图（有修改意见时在其基础上调整）。agy 只使用图片查看与生成工具，直接返回生图工具给出的原始路径，不执行终端命令或复制文件。codex 仍可另存 `sheet.png`；`outputFormat: 'json'` + `{ image: string | null }`（生成图片的本机路径）。agy 生图会写到自己的会话目录（`~/.gemini/antigravity-cli/brain/`），适配器先读工作目录中的另存副本与回复的路径，只读取 realpath 位于本次工作目录或 agy 信封中 `conversation_id` 对应的真实会话子目录内、不超过 20 MB、文件头为 PNG/JPEG/WebP 的图片。拒绝共享根目录、其他会话及跨会话链接。codex 和缺少有效会话编号的 agy 只能使用本次工作目录；agy 最终回复不是 JSON（常见于反复重画后只回复进度说明）时，只在该会话目录顶层和 `artifacts` 取最新的有效成图。首次未找到时再等 100、300 毫秒各检查一次，不额外调用模型。排除 `product.*`、`previous-sheet.*`、`base-image.*`、用户上传、系统目录与目录联接。终端命令受阻且无图时提示重新生成或上传。超时 `PRODUCT_VIEW_TIMEOUT_MS`（默认 1200000）。mock 返回一张确定性的纯色 PNG（颜色由产品说明与修改意见的哈希决定）。角色卡的 `generateCharacterSheet` 共用同一引擎与成图读取逻辑：提示词给出角色说明（名称、外观、服装、性格、说话语气），要求在同一张横向画布上从左到右画出同一角色的正面、侧面、背面全身像（身高一致、脚底对齐、纯白背景、不要文字与水印），角色已有图片（最多 3 张）写成工作目录中的 `reference-<N>.<ext>`，当前已确认的设定图写成 `previous-sheet.<ext>`，有修改意见时“在当前设定图的基础上按以下意见调整，其余保持不变”；参考图不会被当作成图读回，超时由调用方传入（`PRODUCT_VIEW_TIMEOUT_MS`）；mock 返回一张确定性的 192×96 纯色 PNG（颜色由角色说明、修改意见与幂等键的哈希决定）。素材拓展的 `generateMaterialImage` 共用同一引擎与成图读取逻辑：提示词给出画面描述、画幅与参考图（已确认的设定图、产品照片），要求不画文字、Logo、证书与数据，超时 `MATERIAL_IMAGE_TIMEOUT_MS`（默认 1200000）；继续优化时传入 `refine: { baseImage, instruction }`，当前版本写成工作目录中的 `base-image.<ext>` 排在参考图最前，提示词改为“在当前版本上按修改要求调整，未提到的构图、主体、视角、光线与色调保持不变”，仍禁止文字与 Logo；mock 按画幅返回确定性的纯色 PNG（继续优化时颜色再随基础图哈希与修改说明变化） |
  | 素材需求分析（沿用 `video-script`） | `MASTRA_VIDEO_SCRIPT_ENGINE`       | `proposeMaterialNeeds`：与写脚本同一引擎，只读、不联网、`outputFormat: 'json'` + `{ items: [{ shotIndexes, purpose, prompt, name }] }`（`maxItems` 由调用方给出）；提示词标出需实拍与含 `[待补充：…]` 的镜头，要求不为它们建议 AI 图；结果按共享 schema 逐条校验，不合格条目丢弃，业务规则由视频模块再次校验。超时 `MATERIAL_PROPOSAL_TIMEOUT_MS`（默认 600000）。mock 为前 3 个非需实拍、无待补充占位的镜头各建议一张，名称避开已有参考图 |
  | 审核经验整理 `review-lessons`       | `MASTRA_REVIEW_LESSON_ENGINE`      | `summarizeReviewLessons`：只读、不联网、`outputFormat: 'json'` + 调用方给出的 JSON Schema（`{ lessons: [{ title, rule, group, issueRefs }] }`，`issueRefs` 限定为本次问题编号）；超时 `VIDEO_REVIEW_LESSON_TIMEOUT_MS`（默认 600000），返回未经业务校验的对象，由视频模块规范化。mock 按问题分组归纳，同组出现两次以上才成为经验，结果确定 |

| 入库评估 `knowledge-assess` | `MASTRA_KNOWLEDGE_ASSESS_ENGINE` | `mode: 'plan'`、`outputFormat: 'json'` + `{ recommendation: accept                                                                                                                                                                                                                                                         | reject, score: 0–100 整数, reasons: 1–10 条, suggestedTitle: string | null }`，Zod 校验（空标题视为 null） |

- 两个 workflow 的输入相同：`{ task, timeoutMs(≤1800000), outputFormat?, mode?: plan|accept-edits|auto, cwd?, addDirs?(≤10), jsonSchema?, webSearch? }`，`codex-task` 另有 `images?`（绝对路径，≤10，对应 `codex exec -i`）；输出均为 `{ output, engine, durationMs }`。
- 联网提示词共用 `agent/agent-web-tools.ts` 的 `CRAWLER_HUB_TOOLS_HINT`：hub 的 MCP 工具注册在 Mastra 侧的 codex / agy 上，KnowFrame 不直接连接 MCP，提示词写成“有就优先用、没有就用自带工具”。
- 图片（参考图片、关键帧）写入 `<系统临时目录>/knowframe-agent/<幂等键>/`，路径附在提示词中，调用结束后删除。agy 通过 `addDirs` 授权读取该目录；codex 额外通过 `images` 附带图片（超过 10 张时均匀抽取，提示词中仍列出全部路径）。因此 Mastra 必须与 KnowFrame 运行在同一台机器上。
- agy 只能从命令行参数（`--print`）接收提示词，而 Windows 整条命令行最长 32767 个字符，超长会以 `spawn ENAMETOOLONG` 失败（首页助手多步工具循环的后续步骤最容易触发）。因此提示词超过 `AGY_INLINE_TASK_MAX_CHARS`（8000 字符）时，适配器把完整提示词写入 `<系统临时目录>/knowframe-agent-task/<幂等键>/task.md`，`task` 只传读取该文件的说明并通过 `addDirs` 授权该目录，调用结束后删除。codex 通过 stdin 接收提示词，不受影响。
- `outputFormat: 'json'` 的结果解析：
  - agy 输出 JSON 信封 `{ status?, response?, structured_output?, denied_actions? }`：`status` 存在时必须为 `SUCCESS`；优先使用 `structured_output`，否则把 `response` 当作 JSON 解析（允许外层包裹 json 代码块）。通用解析器缺少结果时报告 `denied_actions` 中被拒绝的操作，不能据此推断任务的运行模式。联网任务在 `plan` 模式下使用专用网页工具。三视图在 `accept-edits` 下也可能遇到命令被拒，先按本次任务范围回收已生成的图片，再决定是否报错。
  - codex 输出最后一条消息本身（JSON 文本，没有信封，允许外层包裹 json 代码块）。
  - codex 按 OpenAI 严格结构化输出规则校验 JSON Schema：每个对象都要 `additionalProperties: false` 且 `required` 列出全部属性。适配器内置的 schema 已满足；调用方传入的 `outputSchema`（脚本、视频分析、爆款内容、用户画像、爆款规律总结）需自行满足。
- 幂等运行协议（runId 即调用方的幂等键；运行属于能力当前引擎对应的 workflow）：
  1. `GET /api/workflows/:id/runs/:runId?fields=result,error`：404 时 `POST /create-run?runId=` + `POST /start?runId=`（body `{ inputData }`）；`pending`（已创建未启动）时补发 start；`success` 直接复用结果；`running` 继续轮询。
  2. 每隔 `MASTRA_POLL_INTERVAL_MS` 轮询一次，直到终态。超过调用方超时 + 60 秒仍未结束时 `POST /runs/:runId/cancel`（尽力而为）并报超时。
  3. 边做边交（`StructuredTaskInput.onPartialItems`，目前用于爆款内容采集，仅 codex）：以 `accept-edits`（workspace-write）在 `<tmp>/knowframe-agent-partial/<runId>` 里运行，提示词末尾追加说明，要求 codex 每确认一条就把它作为一行 JSON 追加到 `partial-items.jsonl`；每次轮询读取新增的完整行交给调用方，结束后读完剩余行并删除目录。目录按 runId 确定，worker 中途重启后重试仍读到同一个文件；agy 不启用，只返回最终结果。
- 网络错误、请求超时、HTTP 408/429/5xx、轮询中运行记录消失（Mastra 内存存储重启）视为可重试；其他 4xx、运行终态不是 `success`、整体超时、返回格式不符视为不可重试。`create-run` 返回 404 说明 Mastra 中没有该 workflow，需检查 `MASTRA_AGY_WORKFLOW_ID` / `MASTRA_CODEX_WORKFLOW_ID`。

### OpenAI 兼容接口（大模型）

- 配置：`LLM_PROVIDER=openai-compatible`、`LLM_API_URL`（必填，形如 `https://api.openai.com/v1`，不含 `/chat/completions`）、`LLM_CHAT_MODEL`（必填）、`LLM_API_KEY`（作为 Bearer token 发送，本地服务未开鉴权可留空）、`LLM_EMBEDDING_MODEL`（留空时向量化沿用 mock 的哈希向量，改为真实向量模型后需要重新生成知识库向量）、`LLM_REQUEST_TIMEOUT_MS`（单次 HTTP 请求上限，调用方给出的超时更短时以调用方为准）。适用于 OpenAI、Gemini、DeepSeek 与本地 vLLM、Ollama 等兼容实现。
- `chatWithTools`：调用 `POST /chat/completions`，传入 `tools`（`type: 'function'`，参数为 JSON Schema）与 `tool_choice: 'auto'`；返回 `{ content, toolCalls: [{ id, name, arguments }], engine: <模型名>, durationMs }`，`arguments` 缺省或为 null 时按 `{}` 处理。工具结果作为 `role: 'tool'` 消息回传。
- `embed`：调用 `POST /embeddings`（带 `dimensions`），按 `index` 排序并归一化，数量或维度不符时报错。
- 网络错误、请求超时、HTTP 408/429/5xx、响应不是合法 JSON 视为可重试；其他 4xx 与返回格式不符视为不可重试。日志与错误中不输出 API Key。
- mock：`chatWithTools` 与 agent mock 共用确定性的工具选择（`mock-tool-planner.ts`），`embed` 为哈希向量。创作助手会话中，“第 N 镜字幕/画面改成…”“标题改成…”“第 N 镜配图 R2”“把第 N 镜移到第 M”“删除第 N 镜”会提出对应的修改提案，不配置模型时也能在页面上走通提案审阅与应用。

### Rakazo（bot 校验）

- 配置：`REVIEWER_PROVIDER=rakazo`、`RAKAZO_URL`、`RAKAZO_API_KEY`（均必填，key 在 Rakazo“设置 → API keys”中创建）、`RAKAZO_INTEL_BOT`（默认 `KnowFrame 情报校验`，热点资讯与爆款内容批次共用）、`RAKAZO_VIDEO_ANALYSIS_BOT`（默认 `KnowFrame 视频分析校验`）、`RAKAZO_VIDEO_SCRIPT_BOT`（默认 `KnowFrame 视频生成校验`）、`RAKAZO_REQUEST_TIMEOUT_MS`、`RAKAZO_POLL_INTERVAL_MS`（≥1000）、`RAKAZO_REVIEW_TIMEOUT_MS`（由业务模块作为 `ReviewInput.timeoutMs` 传入）。
- 每类校验对象使用不同的 bot（名称或 id），bot 需先在 Rakazo 中创建；`reviewerOf(对象)` 返回 `{ id: <bot>, label: 'Rakazo · <bot>' }`，写入评分表的 `reviewer`。
- 调用 Rakazo bot API（`${RAKAZO_URL}/api/v1`，`Authorization: Bearer <key>`，每个 key 每分钟 60 次请求）：
  1. `POST /tasks` body `{ bot, input }`（不使用 `callback_url`），`input` 为适配器组织的中文评分提示词：评分维度（key、名称、说明）、评分规则、要求的 JSON 格式，以及 `<待审材料>` 中的业务材料。
  2. 每隔 `RAKAZO_POLL_INTERVAL_MS` 调用 `GET /tasks/:id`，直到 `completed`、`failed`、`cancelled` 或超过 `timeoutMs`。
  3. `needs_input` 时补发一次 `POST /tasks/:id/messages`（要求不要提问、直接回复 JSON），并跟随返回的任务 id（任务已结束时 Rakazo 会新建任务）；再次 `needs_input` 时报不可重试错误并带上 bot 的问题。
- 评分表解析：从 `output` 中提取最后一个顶层 JSON 对象（允许说明文字与 json 代码块），Zod 校验 `verdict`、`score`（0–100，小数四舍五入）、`dimensions`（必须与给定维度的 key 完全一致，不多不少不重复，名称按 shared 中的维度补全）、`issues`、`summary`，超长文字截断到 shared 中的上限，最后用 `ScorecardSchema` 校验。
- 归属核对：提示词要求 bot 原样回传 `reviewToken`（幂等键 sha256 的前 16 位）。同一 bot 并发处理多份材料时 Rakazo 曾返回另一份材料的评分表；回传的口令不一致时丢弃结果、忘记该任务并重建一次，仍不一致时报可重试错误；未回传口令时记录警告后照常接受。
- 幂等：同一进程内以幂等键记住已创建的任务（最多 500 个），重试时复用进行中或已完成的任务，并发的同键调用共用一次执行；记住的任务已不存在（404）时重新创建。进程重启后会重新创建任务。
- 错误：网络错误、请求超时、HTTP 408/429/5xx、任务 `failed`、整体超时（Rakazo 没有取消接口，任务保留，重试时继续等待）视为可重试；轮询中遇到 429 按 `Retry-After` 等待后继续。HTTP 401/403（检查 `RAKAZO_API_KEY`）、创建任务返回 404 或提到 bot 的 400（`Rakazo 中没有 bot「<名称>」，请先创建`）、任务 `cancelled`、坚持追问、回复中没有合规评分表视为不可重试。
- 日志只记录任务 id、状态、结论、分数与耗时，不输出 API Key 与 bot 回复全文。
- 只读检查：`RakazoReviewerAdapter.listBots()` 调用 `GET /models`，返回当前 key 可用的 bot（`{ id, name }`）。

### yt-dlp（视频下载）

- 配置：`VIDEO_DOWNLOAD_PROVIDER=ytdlp`、`YTDLP_PATH`（默认 `yt-dlp`，Windows 可用 `winget install yt-dlp.yt-dlp` 安装）、`YTDLP_COOKIES_FILE`（可选，Netscape 格式；抖音等平台需要登录态时填写）。音视频合并使用 `FFMPEG_PATH`（配置为路径时以 `--ffmpeg-location` 传入，为命令名时由 yt-dlp 在 PATH 中查找）。下载超时由业务模块传入（`VIDEO_DOWNLOAD_TIMEOUT_MS`）。
- 接口的 `simulated`：mock 为 `true`（任何链接都返回同一段样例视频），yt-dlp 为 `false`；业务模块据此标记分析记录，切换到真实下载后重新下载。mock 下载与真实 Agent（`AGENT_PROVIDER` 不是 mock）一起使用时启动告警。
- 每次下载在 `<系统临时目录>/knowframe-download-<jobKey>-<随机串>/` 中执行，参数以数组传入、不经过 shell：`--no-playlist`、画面不超过 1080p、合并为 MP4、`--max-filesize` 为调用方给出的上限，输出为 `video.<ext>`；读回文件后删除目录。连接被重置等瞬时网络错误在总超时内自动重跑，默认最多 2 次。超时时结束整个进程树（Windows 用 `taskkill /T`）。
- 错误：不支持的链接、视频不存在或私密、需要登录或 cookies、超过大小上限（yt-dlp 跳过下载但正常退出，按输出判断）、找不到 yt-dlp 视为不可重试；其他失败（网络等）与超时视为可重试。错误消息附 yt-dlp 输出中的 ERROR 行。
- mock：任何链接都返回内置的 3 秒竖屏 MP4（1.5 秒处切换镜头），域名以 `.invalid` 结尾时报“视频不存在”。

### ffprobe（媒体探测）

- 配置：`MEDIA_PROBE_PROVIDER=ffprobe`（默认）、`FFPROBE_PATH`（与视频合成共用）。素材库上传背景音乐时，把文件写入临时目录后以参数数组调用 `ffprobe -v error -show_entries format=duration:stream=codec_type -of json`，输出经 Zod 校验，结束后删除临时文件；超时 30 秒。
- 错误：找不到 ffprobe、超时、退出码非 0 或输出不符时抛 `IntegrationError`。素材库把探测失败当作时长未知，只有明确探测到没有音轨时才拒收。
- mock：只解析 WAV 文件头计算时长，其余格式返回时长未知，输出确定。

### 本地磁盘（存储）

- 配置：`STORAGE_PROVIDER=local`、`STORAGE_LOCAL_DIR`（默认 `storage`，相对 `apps/server` 或绝对路径）。
- key 以 `/` 分隔映射为根目录下的子目录（如 `video-studio/renders/<id>/attempt-1.mp4`）；绝对路径、`..`、`.`、空段、反斜杠、冒号等越出或可能越出根目录的 key 一律拒绝（不可重试）。
- 写入先落 `<文件>.tmp-<随机串>` 再重命名，读取不存在的 key 返回 `null`。仅适用于单机部署，多实例部署需改用对象存储。
- 流式能力：`stat` 返回文件大小，`getStream` 以 `fs` 读取流按闭区间字节范围读取，`putFile` 把本地文件（如上传临时文件）复制到 key（同样先写临时文件再重命名，源文件保留，源文件不存在时不可重试）。local 与 mock 不支持签名链接，媒体接口改为流式返回。

### 存储接口与媒体播放

- `StoragePort` 同时提供 Buffer 读写（`put` / `get`，只给抽帧、合成、发布等确实需要完整字节的调用方）与流式能力：`stat(key)`、`getStream(key, range?)`、`putFile({ key, filePath, contentType })`，以及可选的 `createReadUrl(key)`（返回 `null` 表示该对象不能通过链接访问）。
- 媒体接口（成片、分析视频、镜头素材、参考图片）先用 `stat` 确认存在与大小；存储能签名时 302 跳转到短期 GET 链接（有效期 `OSS_SIGNED_URL_TTL_SEC`，默认 900 秒，响应 `Cache-Control: no-store`），否则按 Range 流式写出（200 / 206 / 416，HEAD 只写头），不把整个对象读入内存，客户端中断时销毁读取流。
- 上传视频（成片、视频分析）由 multer 写入 `<系统临时目录>/knowframe-uploads/`（上限沿用 `VIDEO_MAX_UPLOAD_BYTES`），流式计算 sha256 后经 `putFile` 写入存储；请求结束后无论成功失败都由 `UploadCleanupInterceptor` 删除临时文件。
- mock 存储只在单个进程内存中：`NODE_ENV=production` 或 `API_RUN_WORKERS=false`（API 与 worker 分进程）时启动校验直接失败。worker 进程使用同一套校验，共用同一份 `.env` 时同样拒绝；若给 worker 单独配置环境且未设 `API_RUN_WORKERS=false`，校验无法发现分进程，仍需自行保证使用 local（共享目录）或 oss。

### Firecrawl（采集）

- 配置：`CRAWLER_PROVIDER=firecrawl`、`FIRECRAWL_API_URL`（必填）、`FIRECRAWL_API_KEY`（官方云必填，自部署未开鉴权可留空）、`FIRECRAWL_TIMEOUT_MS`、`FIRECRAWL_MAX_CONTENT_CHARS`。
- 调用 `POST /v2/search`，同时抓取结果页正文（markdown）。查询词为“关键词 + 来源类型后缀”（行业动态 / 竞品 评测 / 宣传片 案例；热点资讯目前只采行业动态）。
- 网络错误、超时、HTTP 408/429/5xx 视为可重试；其他 4xx、`success: false`、返回格式不符视为不可重试。
- 自部署实例的搜索依赖 SearXNG：Firecrawl 服务端未配置 `SEARXNG_ENDPOINT` 时会退回 DuckDuckGo，经常返回空结果（`data: {}`）。适配器会记录“Firecrawl 搜索无结果”警告日志，遇到时先检查 Firecrawl 服务端配置。

### intel-crawler-hub（采集）

- 配置：`CRAWLER_PROVIDER=crawler-hub`、`CRAWLER_HUB_URL`、`CRAWLER_HUB_API_KEY`（均必填，以 `X-API-Key` 发送）、`CRAWLER_HUB_TIMEOUT_MS`（单个关键词搜索 + 抓取正文的总超时，默认 120000）、`CRAWLER_HUB_MAX_CONTENT_CHARS`（默认 20000）。所有请求带 `X-Client-Name: knowframe`，便于在 hub 面板按调用方筛选。
- hub 本身没有搜索能力。每个关键词（逐个串行，hub 的 Firecrawl 并发池与其他系统共用）分两步：
  1. `POST /api/raw/firecrawl/v2/search` 透传到 hub 的 Firecrawl，查询词与 Firecrawl 适配器相同（关键词 + 来源类型后缀），只取链接、标题、摘要与元数据；无结果时记录“crawler-hub 搜索无结果”警告并跳过抓取。
  2. 把搜索到的链接作为一个批次提交 `POST /api/firecrawl/tasks`（`mode: 'scrape'`、markdown、只取正文、hub 内部最多重试 1 次），同步等待最多 60 秒；未完成时按 `GET /api/batches/{id}?include_results=true&wait=` 轮询，剩余时间不足时 `DELETE /api/batches/{id}` 取消剩余任务（尽力而为），只用已完成的结果。
- 映射：正文优先用 scrape 结果，抓取失败或未完成的链接退回搜索摘要，两者都为空的结果丢弃；标题、站点名、发布时间先取 scrape 元数据再取搜索元数据，与 Firecrawl 适配器共用 `crawl-metadata.ts`。
- 错误：网络错误、超时、HTTP 408/429/5xx、响应不是合法 JSON 视为可重试；其他 4xx（401 检查 `CRAWLER_HUB_API_KEY`）、搜索 `success: false`、返回格式不符视为不可重试。日志与错误中不输出 API Key。
- 搜索结果取决于 hub 侧 Firecrawl 配置的搜索后端（SearXNG / Serper）。未配置时透传搜索恒返回 `data: {}`，crawler 模式采集不到资料；Agent 采集（`INTEL_COLLECTOR=agent`）不受影响。
### Wiki.js（Wiki）

- 配置：`WIKI_PROVIDER=wikijs`、`WIKIJS_API_URL`、`WIKIJS_API_KEY`（均必填）、`WIKIJS_LOCALE`、`WIKIJS_TIMEOUT_MS`；发布行为由 `WIKI_ARCHIVE_PATH_PREFIX`、`WIKI_PUBLISH_ENABLED` 控制。
- 使用 Wiki.js 2.x GraphQL（`POST /graphql`，`Authorization: Bearer <API Key>`）：`pages.list` / `pages.single` / `pages.singleByPath` 读取，`pages.create` / `pages.update` 写入。
- API Key 在后台“管理 → API 访问”中创建，并且必须点击“启用 API”，否则所有请求都返回 HTTP 500 `API is disabled`。
- `WIKIJS_LOCALE` 必须是 Wiki.js 已安装的语言（后台“管理 → 语言”，默认只装了 `en`）。
- 无效的 API Key 不会报 401，而是被当作匿名访客：能读公开页面，写入时返回 `Forbidden`。
- 网络错误、超时、非 JSON 的 5xx 响应视为可重试；GraphQL 错误（含 `Forbidden`）、`responseResult.succeeded=false`、返回格式不符视为不可重试，knowledge 队列遇到时直接判定失败，不按次数重试。

## 每个能力的目录结构

```text
<能力>/
├── <能力>.port.ts        # interface、输入输出类型与 Symbol token
├── <能力>.module.ts      # 按 <能力>_PROVIDER 环境变量选择适配器
└── adapters/
    ├── mock.adapter.ts
    ├── <服务名>.adapter.ts
    └── <服务名>/         # 复杂适配器按协议客户端、输出解析与领域提示词拆分子模块（如 agent/adapters/mastra/）
```

## 新增适配器步骤

1. 在 `adapters/` 下新建 `<服务名>.adapter.ts`，实现对应的 port 接口。
2. 处理超时、错误转换（`IntegrationError`，标明是否可重试）和返回数据的 Zod 校验。
3. 在 `configs/env.config.ts` 的 provider 可选值中加入服务名，在 `<能力>.module.ts` 的 switch 中注册，并在 `.env.example` 中补充所需变量。
4. 编写适配器测试（mock 外部 HTTP）。
5. 更新本文件的能力清单。

## 百炼视频直连

VIDEO_GEN_PROVIDER=dashscope 启用 [HappyWan 异步 API](https://help.aliyun.com/zh/model-studio/happywan-video-generation-api-reference)。设置同地域 DASHSCOPE_API_KEY 和 DASHSCOPE_VIDEO_ENDPOINT（如 https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com，不带尾斜杠）。留空 VIDEO_GEN_PROVIDER 时禁用生成。两种通道均要求持久化存储，成片使用 FFmpeg。

文生视频、首帧、按序多参考图共用一个适配器。提交前核对图片哈希，以 Base64 发送，较大的请求需注意网关体积限制。DASHSCOPE_VIDEO_RESOLUTION 默认 720P，DASHSCOPE_VIDEO_TIMEOUT_MS 默认 120000（提交与查单），DASHSCOPE_VIDEO_DOWNLOAD_TIMEOUT_MS 默认 600000（结果视频存放在百炼 OSS，跨区下载可能只有几十 KB/s，单独放宽），DASHSCOPE_MAX_VIDEO_BYTES 默认 209715200。查单网络失败时错误信息附带底层原因（如连接被重置、域名解析失败），并标记为可重试。两种通道沿用 COMFYUI_POLL_INTERVAL_MS 和 COMFYUI_GENERATION_TIMEOUT_MS。

切换前建议排空待提交任务。保留两端配置可按原快照查询和下载已提交任务，不会跨通道重提。通道不同的快照不共用生成哈希。百炼 task_id 可查询 24 小时，缺失任务号时无法按本地请求号反查，需在控制台核对计费和任务记录。密钥不写入快照。

## ComfyUI 视频生成（已接入）

video-gen 现由 video 模块调用，通过 prepare / submit / findSubmission / getStatus / getResult 分离输入快照、付费提交、核对与下载。VIDEO_GEN_PROVIDER=comfyui 选择 ComfyUI 适配器；不经 Mastra 转发。

适配器通过 `capabilities` 声明单次生成的上限（`maxSegmentSec` 单段秒数、`maxReferences` 参考图张数、`maxPromptChars` 提示词字符数），video 模块的镜头生成计划（送审、预估与执行）按此校验并在报错中写出实际上限。HappyWan 两条通道都使用 `HAPPYWAN_CAPABILITIES`（45 秒、6 张、12000 字符）。脚本分章与前端智能分组仍按 shared 的 `VIDEO_SEGMENT_MAX_SEC` / `VIDEO_SEGMENT_REFERENCES` 编排，新适配器只能收紧、不能放宽这两项；提示词长度同时是快照 schema 的硬上限。

当前工作流 happywan-t2v-v2：HappyWan Preview Text To Video → PreviewAny（结果 URL），另由 PreviewAny 输出厂商 task id。历史 v1 保留恢复能力。画质（480P/720P/1080P）与模型（happywan/happywan-prime）由调用方按任务传入，未传时画质取 COMFYUI_VIDEO_RESOLUTION（默认 720P）、模型取 happywan；两者写入持久化请求快照，恢复时使用快照（旧快照缺省按 720P、happywan）。适配器通过 defaults 暴露默认规格。音轨由请求快照的 `audio` 决定：为 true 时三种工作流均开启 HappyWan 原生声音，未传或 false 时关闭且快照中不写该字段（旧快照哈希不变）；mock 遵循相同规则。时长 2–45 秒。节点与映射固定在 happywan-workflow.ts，运行时不读取可变 userdata 模板。修改节点需保留旧版本恢复能力并发布新版本。

配置：COMFYUI_API_URL（不含凭据的 HTTP(S) 地址）；COMFYUI_REQUEST_TIMEOUT_MS 默认 120000；COMFYUI_POLL_INTERVAL_MS 默认 5000；COMFYUI_GENERATION_TIMEOUT_MS 默认 3900000；COMFYUI_MAX_VIDEO_BYTES 默认 209715200。真实生成要求持久化 storage 和本机 ffmpeg / ffprobe（video 模块 `compose/` 合成成片）。百炼生成凭据保留在 ComfyUI 插件端；长期 Bucket 由 KnowFrame 后端配置；ComfyUI 临时 Bucket 在插件端配置，凭据不写入工作流、任务或日志。

POST /prompt 不重试，使用 extra_data.knowframe_request_id 关联持久化请求键。恢复时查队列和最近 200 条历史；未找到不代表未执行。GET /history/{promptId} 校验状态及节点 3 的 text 结果链接；v2 由 KnowFrame 下载，链接过期时查询原任务刷新。历史 v1 校验 images 文件并从配置实例 /view 下载；若已输出 task_id、仅保存节点失败，则查询原任务结果。恢复下载仅允许 HTTPS 的 dashscope-<字母数字>.oss-accelerate.aliyuncs.com MP4 地址，不跟随重定向，不记录签名链接；两条路径均限制体积并校验 MP4 文件头。HTTP 400 拒绝提交标为明确失败，网络与不完整提交响应标为未知。厂商错误正文与堆栈不会透传业务页面。

图生视频工作流 `happywan-i2v-v1`：输入快照带 `firstFrame { key, sha256, extension }` 时选择 HappyWan Preview Frame To Video，首帧图（人工上传的首帧图）在付费提交前通过 `POST /upload/image` 上传到 ComfyUI，并按 sha256 校验上传内容，由 LoadImage（节点 5）读取；首帧图读取或上传失败抛 `VideoGenAssetError`（尚未付费提交，镜头退回 pending 可安全重试）。首帧进入 `inputHash`，更换首帧图会生成新素材，相同首帧与规格的素材继续复用。`validateRequest` 要求 i2v 快照与首帧一致。没有首帧与参考图时仍使用文生视频 `happywan-t2v-v2`。

参考图生视频工作流 `happywan-r2v-v1`：输入快照带 `references: [{ key, sha256, extension }]`（1–50 张，与首帧互斥）时选择 HappyWan Preview Reference To Video（`reference_task_type: 'reference'`），全部参考图在付费提交前按顺序通过 `POST /upload/image` 上传并校验 sha256，由 LoadImage 节点 10、11… 读取，依次接到节点的动态输入 `image_01`、`image_02`…（提示词中称为 图1、图2…，编号与图片顺序一致）。任一参考图缺失、数量不符或哈希不一致抛 `VideoGenAssetError`（不可重试，镜头退回 pending）。参考图进入 `inputHash`，增删或换图会生成新素材。`validateRequest` 要求 r2v 快照必须带参考图。

mock 只返回确定性任务和文件头供离线测试，付费素材入口在 mock 下不启用。

## KnowFrame 统一 OSS 存储

`STORAGE_PROVIDER=oss` 选择官方 SDK 的 V4 签名适配器，统一保存所有视频模块媒体。KnowFrame 的 `OSS_*` 仅配置独立长期 Bucket 及其 RAM 凭据；ComfyUI 插件需要的临时 OSS 使用另一 Bucket，在插件端配置；建议使用独立 RAM 用户隔离权限，当前用户提供的两套配置仍共用 RAM 凭据。配置、迁移、回退与验收见 [storage/README.md](./storage/README.md)。所有媒体 URL 与数据库对象 key 保持不变，配置不完整时启动校验失败，默认仍为 mock。媒体接口在 OSS 下 302 跳转到短期签名链接，由浏览器直接按 Range 读取 OSS；上传使用 SDK 按文件路径流式上传；`stat` 使用 GetObjectMeta（HeadObject 可能因 gzip 丢失真实大小），`getStream` 使用带 Range 头的流式 GET。

新任务使用 `happywan-t2v-v2`，节点 3 改为仅输出厂商结果 URL 的 PreviewAny；ComfyUI 不下载保存视频。KnowFrame 从受限百炼下载域名获取内容并交存储层保存；临时链接过期只查询原 task id。以上 v1 保存节点说明仅适用于历史任务恢复，旧素材在 v2 下继续复用，升级本身不触发付费重做。

模拟脚本按镜头编号描述内容。分镜时间由视频模块按任务时长规范化，脚本文字不预设固定的片尾时间。

视频生成前审核复用 AgentPort.analyzeVideo 核对产品原图、三视图、首帧与补充参考图。视觉证据以文字交给 ReviewerPort，视频脚本审核按素材、剧本和运镜三个维度返回分析、分段编号和补充建议，总分与结论由视频模块按维度分重新计算。审核过程不提交 ComfyUI 生成。

剧本和运镜优化复用 `AgentPort.draftVideoScript`，分别约束剧本文字和分镜画面的输出。模拟适配器按所选镜头返回确定性的字幕或画面，保留全局字段。

## 长视频

单次视频模型请求仍限 2–45 秒。长片脚本由视频模块传入按章的相对时长与输出 schema，mock 按相同时长返回确定性分镜。真实合成器使用存储流读取镜头，成片通过 putFile 上传。

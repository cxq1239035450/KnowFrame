# integrations — 外部能力接入层

所有外部能力都以“接口（port）+ 适配器（adapter）”的形式接入。业务模块只依赖接口，具体用哪个服务由配置决定，可以随时替换或后续再接。规则详见 `AGENTS.md` 第 5 节。

## 能力清单

| 能力     | 目录         | 注入 token       | 使用方                                 | 用途                                                                                                      | 当前适配器                          | 后续可接入             |
| -------- | ------------ | ---------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------- | ---------------------- |
| Agent    | `agent/`     | `AGENT_PORT`     | intel、knowledge、video、home          | 短视频脚本编写、Remotion 画面代码编写、情报采集、爆款内容采集、用户画像推断、爆款规律总结、视频分析、入库评估、首页助手问答（每项能力可选 agy / codex） | mock、mastra                        | 其他 Agent 框架        |
| bot 校验 | `reviewer/`  | `REVIEWER_PORT`  | intel、video                           | 校验采集结果、视频分析与视频脚本，生成结构化评分表                                                        | mock、rakazo                        | 其他 bot 平台          |
| 大模型   | `llm/`       | `LLM_PORT`       | knowledge、home                        | 向量化（入库与检索）；首页助手 `ASSISTANT_DRIVER=llm` 时的原生工具调用对话 `chatWithTools`；`generateText` 当前没有调用方。接入真实向量模型见 `modules/knowledge/README.md` | mock、openai-compatible             | 各类大模型 API         |
| 采集     | `crawler/`   | `CRAWLER_PORT`   | intel                                  | 网页与平台内容采集                                                                                        | mock、firecrawl                     | 其他爬虫服务、平台 API |
| 配音     | `tts/`       | `TTS_PORT`       | 无（当前没有调用方，保留）             | 文本转语音                                                                                                | mock                                | TTS 服务               |
| 视频生成 | `video-gen/` | `VIDEO_GEN_PORT` | 无（当前没有调用方，保留）             | 镜头生成                                                                                                  | mock                                | 视频生成模型           |
| 存储     | `storage/`   | `STORAGE_PORT`   | video                                  | 媒体与附件存储                                                                                            | mock（进程内存）、local（本地磁盘） | MinIO / S3             |
| Wiki     | `wiki/`      | `WIKI_PORT`      | knowledge                              | 归档作品发布为 Wiki 页面（当前没有调用方，保留；页面读取接口也暂无调用方）                                | mock、wikijs                        | 其他 Wiki 系统         |
| 发布     | `publisher/` | `PUBLISHER_PORT` | video                                  | 成片发布到社媒平台（幂等键为队列 jobId）、读取已发布视频的累计数据                                        | mock（模拟上传耗时、确定性失败与随时间增长的数据） | 各平台开放 API         |

## 已接入的真实服务

### Mastra（Agent）

- 配置：`AGENT_PROVIDER=mastra`、`MASTRA_API_URL`（必填，`mastra dev` 默认 `http://localhost:4111`）、`MASTRA_API_KEY`（Mastra 开启鉴权时填写，作为 Bearer token 发送）、`MASTRA_AGY_WORKFLOW_ID`（默认 `agy-task`）、`MASTRA_CODEX_WORKFLOW_ID`（默认 `codex-task`）、`MASTRA_ENGINE`、各能力的 `MASTRA_*_ENGINE`、`MASTRA_REQUEST_TIMEOUT_MS`、`MASTRA_POLL_INTERVAL_MS`。
- 引擎（CLI）按能力选择：`MASTRA_ENGINE=agy|codex`（默认 `agy`）为默认值，下列变量可单独覆盖，留空沿用默认值。`engineOf(能力)` 返回 `{ id: 'agy'|'codex', label: 'Mastra（<workflow> → <cli>）' }`；`engine` 为 `{ id: 'mastra' }`，label 展示默认引擎。

  | 能力                                  | 覆盖变量                          | 调用方式                                                                                                                                                                                                                                                                                                                   |
  | ------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | 短视频脚本 `video-script`             | `MASTRA_VIDEO_SCRIPT_ENGINE`      | `outputFormat: 'json'` + 调用方给出的 JSON Schema，可带一张参考图片                                                                                                                                                                                                                                                        |
  | Remotion 画面代码 `video-composition` | `MASTRA_VIDEO_COMPOSITION_ENGINE` | `mode: 'accept-edits'`、`cwd` 为 Remotion 项目目录；运行成功后检查目标文件存在                                                                                                                                                                                                                                             |
  | 情报采集 `intel-collect`              | `MASTRA_INTEL_ENGINE`             | `mode: 'plan'`（只读）、`webSearch: true`、`outputFormat: 'json'` + `{ documents: [{ url, sourceName, title, content, sourceType, publishedAt }] }`（`maxItems` 条）；逐篇 Zod 校验（url 必须是 http(s)，`publishedAt` 统一转 ISO 8601，无法解析为 null），不合格的丢弃并记录警告，全部不合格时报错，结果截断到 `maxItems` |
  | 爆款内容采集 `intel-social`           | `MASTRA_INTEL_SOCIAL_ENGINE`      | `mode: 'plan'`（只读）、`webSearch: true`、`outputFormat: 'json'` + 调用方给出的 JSON Schema；返回未经业务校验的对象，由情报模块逐条校验（平台域名、互动数据只接受整数） |
  | 用户画像推断 `audience-persona`       | `MASTRA_PERSONA_ENGINE`           | `mode: 'plan'`（只读）、`webSearch: true`（可打开给定视频链接查看更多评论）、`outputFormat: 'json'` + 调用方给出的 JSON Schema；返回未经业务校验的对象 |
  | 爆款规律总结 `intel-social-summary`   | `MASTRA_INTEL_SUMMARY_ENGINE`     | `summarizeSocialTrends`：同用户画像推断（只读、`webSearch: true`、调用方给出的 JSON Schema）；返回未经业务校验的对象，由情报模块规范化 |
  | 视频分析 `video-analysis`             | `MASTRA_VIDEO_ANALYSIS_ENGINE`    | `mode: 'plan'`、`outputFormat: 'json'` + 调用方给出的 JSON Schema；关键帧写为 `frame-01.<ext>`…，按时间顺序在提示词中列出；返回未经业务校验的对象                                                                                                                                                                          |
  | 首页助手 `assistant-chat`             | `MASTRA_ASSISTANT_ENGINE`         | `answerAssistant`（首页助手多步工具循环中的一步，幂等键 `<jobId>-step-<步数>`）：`mode: 'plan'`（只读）、不联网、`outputFormat: 'json'` + 调用方给出的 JSON Schema（`{ reply, toolCalls: [{ name, arguments }], actions }`，可调用的工具名在 `toolCalls.items.properties.name.enum` 中，`maxItems: 0` 表示本步不能再调用工具）；Agent 只给出要调用的工具，由后端执行并把结果写入下一步提示词；返回未经业务校验的对象，由首页模块规范化。mock 按问题关键词确定性地选择工具（与 llm mock 共用 `mock-tool-planner.ts`），工具用完后返回确定性的回答与一个跳转建议 |
| 入库评估 `knowledge-assess`           | `MASTRA_KNOWLEDGE_ASSESS_ENGINE`  | `mode: 'plan'`、`outputFormat: 'json'` + `{ recommendation: accept                                                                                                                                                                                                                                                         | reject, score: 0–100 整数, reasons: 1–10 条, suggestedTitle: string | null }`，Zod 校验（空标题视为 null） |

- 两个 workflow 的输入相同：`{ task, timeoutMs(≤1800000), outputFormat?, mode?: plan|accept-edits|auto, cwd?, addDirs?(≤10), jsonSchema?, webSearch? }`，`codex-task` 另有 `images?`（绝对路径，≤10，对应 `codex exec -i`）；输出均为 `{ output, engine, durationMs }`。
- 图片（参考图片、关键帧）写入 `<系统临时目录>/knowframe-agent/<幂等键>/`，路径附在提示词中，调用结束后删除。agy 通过 `addDirs` 授权读取该目录；codex 额外通过 `images` 附带图片（超过 10 张时均匀抽取，提示词中仍列出全部路径）。因此 Mastra 必须与 KnowFrame 运行在同一台机器上。
- `outputFormat: 'json'` 的结果解析：
  - agy 输出 JSON 信封 `{ status?, response?, structured_output? }`：`status` 存在时必须为 `SUCCESS`；优先使用 `structured_output`，否则把 `response` 当作 JSON 解析（允许外层包裹 json 代码块）。
  - codex 输出最后一条消息本身（JSON 文本，没有信封，允许外层包裹 json 代码块）。
  - codex 按 OpenAI 严格结构化输出规则校验 JSON Schema：每个对象都要 `additionalProperties: false` 且 `required` 列出全部属性。适配器内置的 schema 已满足；调用方传入的 `outputSchema`（脚本、视频分析、爆款内容、用户画像、爆款规律总结）需自行满足。
- 幂等运行协议（runId 即调用方的幂等键；运行属于能力当前引擎对应的 workflow）：
  1. `GET /api/workflows/:id/runs/:runId?fields=result,error`：404 时 `POST /create-run?runId=` + `POST /start?runId=`（body `{ inputData }`）；`pending`（已创建未启动）时补发 start；`success` 直接复用结果；`running` 继续轮询。
  2. 每隔 `MASTRA_POLL_INTERVAL_MS` 轮询一次，直到终态。超过调用方超时 + 60 秒仍未结束时 `POST /runs/:runId/cancel`（尽力而为）并报超时。
- 网络错误、请求超时、HTTP 408/429/5xx、轮询中运行记录消失（Mastra 内存存储重启）视为可重试；其他 4xx、运行终态不是 `success`、整体超时、返回格式不符视为不可重试。`create-run` 返回 404 说明 Mastra 中没有该 workflow，需检查 `MASTRA_AGY_WORKFLOW_ID` / `MASTRA_CODEX_WORKFLOW_ID`。

### OpenAI 兼容接口（大模型）

- 配置：`LLM_PROVIDER=openai-compatible`、`LLM_API_URL`（必填，形如 `https://api.openai.com/v1`，不含 `/chat/completions`）、`LLM_CHAT_MODEL`（必填）、`LLM_API_KEY`（作为 Bearer token 发送，本地服务未开鉴权可留空）、`LLM_EMBEDDING_MODEL`（留空时向量化沿用 mock 的哈希向量，改为真实向量模型后需要重新生成知识库向量）、`LLM_REQUEST_TIMEOUT_MS`（单次 HTTP 请求上限，调用方给出的超时更短时以调用方为准）。适用于 OpenAI、Gemini、DeepSeek 与本地 vLLM、Ollama 等兼容实现。
- `chatWithTools`：调用 `POST /chat/completions`，传入 `tools`（`type: 'function'`，参数为 JSON Schema）与 `tool_choice: 'auto'`；返回 `{ content, toolCalls: [{ id, name, arguments }], engine: <模型名>, durationMs }`，`arguments` 缺省或为 null 时按 `{}` 处理。工具结果作为 `role: 'tool'` 消息回传。
- `embed`：调用 `POST /embeddings`（带 `dimensions`），按 `index` 排序并归一化，数量或维度不符时报错。
- 网络错误、请求超时、HTTP 408/429/5xx、响应不是合法 JSON 视为可重试；其他 4xx 与返回格式不符视为不可重试。日志与错误中不输出 API Key。
- mock：`chatWithTools` 与 agent mock 共用确定性的工具选择（`mock-tool-planner.ts`），`embed` 为哈希向量。

### Rakazo（bot 校验）

- 配置：`REVIEWER_PROVIDER=rakazo`、`RAKAZO_URL`、`RAKAZO_API_KEY`（均必填，key 在 Rakazo“设置 → API keys”中创建）、`RAKAZO_INTEL_BOT`（默认 `KnowFrame 情报校验`，热点资讯与爆款内容批次共用）、`RAKAZO_VIDEO_ANALYSIS_BOT`（默认 `KnowFrame 视频分析校验`）、`RAKAZO_VIDEO_SCRIPT_BOT`（默认 `KnowFrame 视频生成校验`）、`RAKAZO_REQUEST_TIMEOUT_MS`、`RAKAZO_POLL_INTERVAL_MS`（≥1000）、`RAKAZO_REVIEW_TIMEOUT_MS`（由业务模块作为 `ReviewInput.timeoutMs` 传入）。
- 每类校验对象使用不同的 bot（名称或 id），bot 需先在 Rakazo 中创建；`reviewerOf(对象)` 返回 `{ id: <bot>, label: 'Rakazo · <bot>' }`，写入评分表的 `reviewer`。
- 调用 Rakazo bot API（`${RAKAZO_URL}/api/v1`，`Authorization: Bearer <key>`，每个 key 每分钟 60 次请求）：
  1. `POST /tasks` body `{ bot, input }`（不使用 `callback_url`），`input` 为适配器组织的中文评分提示词：评分维度（key、名称、说明）、评分规则、要求的 JSON 格式，以及 `<待审材料>` 中的业务材料。
  2. 每隔 `RAKAZO_POLL_INTERVAL_MS` 调用 `GET /tasks/:id`，直到 `completed`、`failed`、`cancelled` 或超过 `timeoutMs`。
  3. `needs_input` 时补发一次 `POST /tasks/:id/messages`（要求不要提问、直接回复 JSON），并跟随返回的任务 id（任务已结束时 Rakazo 会新建任务）；再次 `needs_input` 时报不可重试错误并带上 bot 的问题。
- 评分表解析：从 `output` 中提取最后一个顶层 JSON 对象（允许说明文字与 json 代码块），Zod 校验 `verdict`、`score`（0–100，小数四舍五入）、`dimensions`（必须与给定维度的 key 完全一致，不多不少不重复，名称按 shared 中的维度补全）、`issues`、`summary`，超长文字截断到 shared 中的上限，最后用 `ScorecardSchema` 校验。
- 幂等：同一进程内以幂等键记住已创建的任务（最多 500 个），重试时复用进行中或已完成的任务，并发的同键调用共用一次执行；记住的任务已不存在（404）时重新创建。进程重启后会重新创建任务。
- 错误：网络错误、请求超时、HTTP 408/429/5xx、任务 `failed`、整体超时（Rakazo 没有取消接口，任务保留，重试时继续等待）视为可重试；轮询中遇到 429 按 `Retry-After` 等待后继续。HTTP 401/403（检查 `RAKAZO_API_KEY`）、创建任务返回 404 或提到 bot 的 400（`Rakazo 中没有 bot「<名称>」，请先创建`）、任务 `cancelled`、坚持追问、回复中没有合规评分表视为不可重试。
- 日志只记录任务 id、状态、结论、分数与耗时，不输出 API Key 与 bot 回复全文。
- 只读检查：`RakazoReviewerAdapter.listBots()` 调用 `GET /models`，返回当前 key 可用的 bot（`{ id, name }`）。

### 本地磁盘（存储）

- 配置：`STORAGE_PROVIDER=local`、`STORAGE_LOCAL_DIR`（默认 `storage`，相对 `apps/server` 或绝对路径）。
- key 以 `/` 分隔映射为根目录下的子目录（如 `video-studio/renders/<id>/attempt-1.mp4`）；绝对路径、`..`、`.`、空段、反斜杠、冒号等越出或可能越出根目录的 key 一律拒绝（不可重试）。
- 写入先落 `<文件>.tmp-<随机串>` 再重命名，读取不存在的 key 返回 `null`。仅适用于单机部署，多实例部署需改用对象存储。

### Firecrawl（采集）

- 配置：`CRAWLER_PROVIDER=firecrawl`、`FIRECRAWL_API_URL`（必填）、`FIRECRAWL_API_KEY`（官方云必填，自部署未开鉴权可留空）、`FIRECRAWL_TIMEOUT_MS`、`FIRECRAWL_MAX_CONTENT_CHARS`。
- 调用 `POST /v2/search`，同时抓取结果页正文（markdown）。查询词为“关键词 + 来源类型后缀”（行业动态 / 竞品 评测 / 宣传片 案例；热点资讯目前只采行业动态）。
- 网络错误、超时、HTTP 408/429/5xx 视为可重试；其他 4xx、`success: false`、返回格式不符视为不可重试。
- 自部署实例的搜索依赖 SearXNG：Firecrawl 服务端未配置 `SEARXNG_ENDPOINT` 时会退回 DuckDuckGo，经常返回空结果（`data: {}`）。适配器会记录“Firecrawl 搜索无结果”警告日志，遇到时先检查 Firecrawl 服务端配置。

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
    └── <服务名>.adapter.ts
```

## 新增适配器步骤

1. 在 `adapters/` 下新建 `<服务名>.adapter.ts`，实现对应的 port 接口。
2. 处理超时、错误转换（`IntegrationError`，标明是否可重试）和返回数据的 Zod 校验。
3. 在 `configs/env.config.ts` 的 provider 可选值中加入服务名，在 `<能力>.module.ts` 的 switch 中注册，并在 `.env.example` 中补充所需变量。
4. 编写适配器测试（mock 外部 HTTP）。
5. 更新本文件的能力清单。

# KnowFrame

KnowFrame 是一个内容生产平台。它把“外部情报采集 → 知识沉淀 → 视频生成 → 发布与数据”串成一个闭环：采集到的资料、用户画像与爆款规律经审批进入知识库，成为生成短视频脚本的依据。

平台本体由 **React（Ant Design）前端 + NestJS（TypeORM、BullMQ）后端 + TypeScript** 构成，数据存 PostgreSQL（pgvector）与 Redis。Agent（如 Mastra）、大模型、爬虫、bot 校验等外部能力不写死在业务代码里，统一**以接口的形式接入**，可以按需替换或后续再接。

## 核心能力

- **[Agent 调用记录](apps/server/src/modules/agent-trace/README.md)** 位于「审核与知识」，路径为 `/agent-calls`。可按企业内的业务 ID、能力或状态筛选，查看每次尝试、知识版本、审核结果、作品评分及助手提案采纳情况。新环境先运行 `pnpm db:migrate`。后续开发与验收见[Agent 优化待办](docs/agent-optimization-backlog.md)。

**[企业工作空间](./docs/enterprise-workspaces.md)** 将一家企业画像作为一个独立工作空间。首次打开时，只有一家企业会自动进入，有多家时先选择。顶部切换企业后，情报、知识图谱、审批、视频、助手和任务看板随之切换。切换前请保存正在编辑的内容。

- **首页**：以智能运营助手对话为主体，输入框上方提供按模块分组的派发任务模板（填入输入框后补全参数再发送）；右侧栏显示各模块的核心数字与待处理事项（可一键交给 Agent 处理），近 7 天闭环趋势对比图表（Recharts）及 Bot 评分健康度与入库双审一致性分布图收在“数据概览”抽屉中；可以与智能运营助手多会话对话：后端控制多步工具循环（单次回答最多 4 步），助手可调用 24 个工具查询情报、知识库与视频数据（只读自动执行），按用户明确指令直接执行重跑校验、重新生成画像、脚本创建与改写等 `L1` 低风险任务；维护采集配置、发起采集、修改发布文案、审批入库候选、渲染成片与发布成片等 `L2` 操作只生成带风险提示的待确认单，由用户点击卡片确认后才执行（只有恰好一张且不是发布成片时也可以回复“确认执行”）。视频生成页另有按任务隔离的“创作助手”会话，可使用 6 个视频草稿只读工具与知识库检索，图片以 R1、M2、F、V 等别名称呼；要求修改标题、脚本、分镜、配图或生成设置时，助手只提出修改提案，用户在分镜页逐项对比勾选后应用，每次应用保存为来源“创作助手”的历史版本并可撤销，生成前审核随之失效。
- **情报采集**：由 Agent（Mastra → agy / Codex CLI）或爬虫按关键词采集行业动态（热点资讯），清洗、去重并标注来源与时间；按行业采集配置（关键词、Hashtag、版位、市场、语言）由 Agent 采集 TikTok、YouTube、Facebook、Instagram 共 7 个版位的爆款内容，据评论与互动推断分版位用户画像，并归纳每批的爆款规律（选题、钩子、高频标签、文案与 Hashtag 建议）；可按各配置设置的频率、执行时间与采集内容定时采集。每批采集结果由 bot（Rakazo）生成评分表。热点资讯与爆款内容采集可结合当前工作空间的企业画像。提示词要求优先采集与企业相关的内容，明显属于画像“不想要的内容”的爆款内容会被过滤。
- **视频分析**：上传参考/竞品视频或填写视频链接（服务端用 yt-dlp 下载），按镜头抽取关键帧，Agent 以剧本、运镜、产品为主维度分析（含逐镜头分镜表与 10–20 个内容标签），并按需分析视听包装、节奏剪辑、人物出镜、爆款因素等补充维度、标出突出程度，给出可借鉴做法，bot 生成评分表。分析可结合企业画像：总结、可借鉴点与风险站在该企业角度评估。爆款内容采集到的新内容自动拆解（补充维度按行业采集配置），结果在爆款内容详情中查看，同样经 bot 校验后进入入库审批。
- **企业画像**：填写企业官网，由 Agent 阅读官网生成企业画像（产品、行业与应用场景、目标客户、卖点、目标市场、关键词与 Hashtag、想要与不想要借鉴的内容，附置信度与官网依据），可人工编辑、提交入库审批，并可由画像生成行业采集配置建议（用户确认后创建）。画像要点供热点资讯与爆款内容采集、视频分析结合：创建批次或分析任务时沿用当前企业。
- **入库审批**：采集资料、用户画像、爆款规律总结与视频分析结论先成为入库候选，由 Agent 评估入库价值，再在审批页人工通过后才写入知识库。
- **知识管理**支持资料入库、分类与版本管理，语义检索返回引用依据。通过“审核与知识 → 知识图谱”或 `/knowledge?tab=graph` 打开 AntV G6 交互式图谱，在当前企业内按标题和类型筛选后展示最近更新的 160 条知识及匹配总数。实线表示分组归属，虚线表示同一来源网站，箭头表示当前版本记录的图内引用。单击节点查看关联，双击条目阅读原文。局部图可探索 1 到 3 层关联。图谱采用 AntV G6 与 d3-force，默认拖动时带动邻居，松手后重新排布并逐渐停稳。可重播入场、按创建时间回放，或在右侧开启持续漂浮与流光，调整分组颜色、文字淡出和力导向参数。
- **[脚本创作](./docs/video-studio.md)** 支持从文案或图片生成脚本，按标题、原始文案和状态查找任务。可选择产品展示、公司实力共 17 个外贸预设或自由创作，可填写 2–1800 秒，超过 45 秒自动分章编写。智能分组按段生成，完成后在视频剪辑中合成。脚本结合当前企业画像、已审批的行业资料与知识库引用，附发布文案和审核建议。工作台新建脚本时也可选择[对话创建](./docs/video-brief-chat.md)：与助手对话整理脚本要点并选择创意方向，确认后创建任务，对话转为该任务的创作助手会话。
- **视频生成工作台**（`/video-canvas`）按脚本与视觉资产、分段与运镜、生成前审核与镜头版本、合成预览四列展示。选定镜头版本后可按顺序合成并下载，剪辑与发布保留在各自页面。分段可关联已有视频分析，将选区建议带入创作助手，原片不传给生成模型。
- **视频生成** 按确认素材、核对分镜、审核与优化、生成结果四个环节组织。三视图生成失败时可以单独重试或上传，不影响已完成的脚本。第一步只确认三视图并补充实拍素材、首帧和参考图；「审核与优化」按“审核 → 按建议优化 → 重新审核 → 生成镜头”循环，素材 / 剧本 / 运镜建议逐条标记待处理、已处理或忽略，素材建议可上传真实素材或转为素材需求草稿，也可在同一环节的「素材拓展」让 Agent 按分镜提出 AI 图片素材需求，人工修改并确认后生成，结果自动加入参考图并绑定目标分镜，不满意时可填写修改说明「继续优化」生成新版本、保留全部版本并选择采用哪一版（标注 `【需实拍素材】` 的分镜不生成 AI 图，AI 图也不用于补全 `[待补充：…]` 事实）。调整镜头时间与生成参数。在[分镜大屏](./docs/video-studio.md#分镜大屏与参考图)选中人物、道具或场景名称即可关联图片，其他分镜可沿用同名参考图。新任务默认使用[智能分组](./docs/video-studio.md#选择生成方式)，把连续短镜头合成一次模型请求，按场景参考图和手动切点分段。实际提交前按段列出镜头范围、时长、新生成、复用、重做与待核对的请求。
- **视频生成** 从脚本页的「进入视频生成」打开同一任务。确认三视图后核对分镜并提交审核，点击「查看生成计划」核对，最终确认才提交。
- **成片与发布**（`/video-publishing`）集中管理成片列表与发布数据。脚本创作、视频生成、视频剪辑和成片与发布共用顶部的任务步骤条，每个状态只显示一个主操作按钮。旧地址 `/video-studio?tab=videos|publish` 会自动跳转到新页面。
- **视频剪辑** 支持选择镜头版本、校对独立字幕轨、撤销与重做、切换原声和预览。FFmpeg 合成后可发布到多个投放位置并同步数据，默认模拟发布。脚本输入、分镜和剪辑草稿可在当前标签页恢复。

### 连续拍摄和剪辑

在「视频生成 → 分镜」打开「全局拍摄设定」，为当前企业在本机保存常用风格。把相邻片段设为末帧起拍、末帧参考或独立画面，也可以从本任务的参考图指定后段关键帧。先核对生成计划中的受影响段和计费时长。剪辑页可以对照切点和调整字幕位置。详见[操作说明](./docs/video-studio.md#片段衔接)。

`pnpm dev` 默认把 API 与队列 worker 分成两个进程：API 随代码改动热重载，worker 不热重载，改代码不会中断正在生成的镜头或合成。修改了队列处理逻辑时，等任务完成后重启 `pnpm dev` 让 worker 生效。也可以分两个终端运行 `pnpm dev:api` 与 `pnpm dev:worker`；需要旧的单进程模式（API 进程内消费队列、随改动重启）时使用 `pnpm dev:inline`。三种方式只选一种，避免重复启动。

## 系统分层

本地开发使用 `pnpm dev`，同一工作区只启动一组服务。后端开发产物位于 `apps/server/.dev/dist`，与生产构建的 `apps/server/dist` 隔离，构建不会删除运行中的开发入口。

```mermaid
flowchart TB
  subgraph WEB["apps/web｜React 前端"]
    W[首页 · 情报中心 · 企业画像 · 视频分析 · 脚本创作 · 视频生成 · 视频生成工作台 · 视频剪辑 · 成片与发布 · 素材库 · 角色库 · 知识库 · 知识图谱 · 入库审批 · Agent 调用记录]
  end

  subgraph SERVER["apps/server｜NestJS 后端"]
    API[REST API /api/v1 + OpenAPI 文档]
    subgraph MOD["业务模块 modules/"]
      M1[intel 情报中心]
      M2[knowledge 知识库]
      M3[video 视频生成]
      M4[home 首页]
      M5[enterprise 企业画像]
      M6[asset 素材库与角色卡]
      M7[agent-trace 调用记录]
    end
    subgraph INT["接入层 integrations/（接口 + 适配器）"]
      P1[agent]
      P0[reviewer]
      P2[llm]
      P3[crawler]
      P4[video-gen]
      P5[tts]
      P6[storage]
      P9[video-download]
      P10[media-probe]
      P7[publisher]
      P8[wiki]
    end
    API --> MOD
    MOD --> INT
  end

  EXT[外部服务：Mastra Agent（agy / Codex CLI）/ Rakazo bot / 大模型 / 爬虫 / 存储 / 社媒平台 / Wiki]
  SHARED[packages/shared｜前后端共享类型与 Zod schema]

  W -- HTTP --> API
  INT -- HTTP / SDK --> EXT
  WEB -.-> SHARED
  SERVER -.-> SHARED
```

外部 Agent 可通过工作空间访问密钥和企业 ID 调用 KnowFrame 的 REST API，例如查询知识库、提交采集结果。

## 业务流程

```mermaid
flowchart TB
  subgraph IN["① 情报中心（modules/intel）"]
    I1[Agent / 爬虫采集：热点资讯、爆款内容（手动或按配置定时）] --> I2[清洗、去重、标注来源与时间] --> I3[bot 评分表]
    I2 --> I4[用户画像推断 · 爆款规律总结]
  end

  subgraph KB["② 知识库（modules/knowledge）"]
    K0[入库候选：Agent 评估 → 人工审批] --> K1[资料入库、分类与版本管理] --> K2[语义检索（附引用依据）]
  end

  subgraph VD["③ 视频（modules/video）"]
    VA[视频分析：上传 / 链接 / 爆款内容自动拆解 → bot 评分表]
    V1[取行业画像与爆款规律、检索知识 → 脚本与发布文案] --> V2[确认素材与分镜 → 生成前审核 → 生成镜头并剪辑合成] --> V3[预览成片、发布到社媒平台、同步数据]
  end

  subgraph EN["⑤ 企业画像（modules/enterprise）"]
    E1[Agent 阅读官网生成画像 · 人工编辑]
  end

  I2 -- 新爆款内容（经 home 自动拆解） --> VA
  E1 -- 企业画像 --> K0
  E1 -- 当前工作空间的画像要点 --> I1
  E1 -- 画像要点 --> VA
  E1 -- 行业采集配置建议（确认后创建） --> I1
  I3 -- 资料及来源 --> K0
  I4 -- 画像与爆款规律 --> K0
  VA -- 分析结论 --> K0
  K2 -- 画像、爆款规律、资料与引用依据 --> V1
```
## 模块划分

### 后端业务模块（`apps/server/src/modules`）

| 编号 | 模块 | 目录 | 职责 | 用到的接入能力 |
| --- | --- | --- | --- | --- |
| ① | 情报中心 | `intel` | 热点资讯采集批次（Agent 或爬虫）、清洗、去重、溯源标注；行业采集配置与爆款内容采集、用户画像推断、爆款规律总结；按配置定时采集（频率、执行时刻、采集内容）；采集可结合企业画像（画像要点进提示词、“不想要的内容”过滤）；bot 校验，资料、画像与爆款规律提交入库审批 | `agent`、`crawler`、`reviewer` |
| ② | 知识库 | `knowledge` | 入库候选（Agent 评估 + 人工审批）、资料入库、分类、版本管理、语义检索、知识图谱；Wiki 发布与作品归档能力保留但当前没有调用方 | `agent`、`llm`（向量化）、`wiki` |
| ③ | 生成视频 | `video` | 视频分析（上传或按链接下载的参考/竞品视频，剧本、运镜、产品与补充维度，可结合企业画像站在企业角度总结可借鉴点与风险）；视频工作室（结合行业画像、爆款规律与知识库写脚本和发布文案、Bot 审核、镜头生成、剪辑合成、发布到社媒平台与数据同步） | `agent`、`reviewer`、`video-gen`、`tts`、`storage`、`publisher`、`video-download` |
| ④ | 首页 | `home` | 汇总各模块导出的概览生成数据看板（含 Bot 评分健康度与双审一致性统计）与顶部通知铃铛的后台任务动态；订阅爆款内容采集事件自动发起视频拆解；与 Agent 的多会话对话（回答经队列异步执行，后端多步工具循环调用各模块导出的服务：只读自动执行、L1 按明确指令执行、L2 待确认后执行；`ASSISTANT_DRIVER=agent\|llm` 选择驱动） | `agent`、`llm` |
| ⑤ | 企业画像 | `enterprise` | Agent 阅读企业官网生成可人工编辑的企业画像，提交入库审批，由画像生成行业采集配置建议；对外只导出画像查询服务，供采集批次与视频分析结合画像 | `agent` |
| ⑥ | 素材库 | `asset` | 按工作空间保存可复用的图片素材（名称、描述、标签、实拍 / AI 生成标注）与背景音乐（必填授权说明，上传时探测时长），按内容去重，归档不删文件；只手动存入：直接上传，或由视频模块把参考图、三视图存入；视频模块取用图片作为参考图、取用背景音乐作为成片配乐，审核材料注明来源与真实性；角色卡（名称、外观、服装、性格、说话语气与最多 8 张图片，图片存为素材），Agent 生成角色设定图（正、侧、背面全身像，人工确认后使用），供视频模块写脚本与绑定分镜 | `storage`、`media-probe`、`agent` |
| ⑦ | 调用记录 | `agent-trace` | 按企业工作空间只读查询 Agent 调用尝试、引擎耗时、引用知识版本与业务反馈归因（写入能力由 `common/agent-trace` 基础设施统一提供） | 无 |

### 接入层（`apps/server/src/integrations`）

每种外部能力定义一个接口（port），具体厂商或服务以适配器（adapter）实现，业务模块只依赖接口。常规接口默认提供确定性的 `mock` 适配器，保证未接入外部服务时平台闭环可运行；付费镜头生成 `video-gen` 未配置时显式禁用（`disabled`）。

| 能力 | 用途 | 后续可接入 |
| --- | --- | --- |
| `agent` | 情报采集、爆款内容采集、用户画像推断、爆款规律总结、视频分析、入库评估、短视频脚本编写、Remotion 画面代码编写、首页助手问答、企业画像生成、产品三视图与角色设定图生成、审核经验整理 | Mastra（已接入，`agy-task` / `codex-task` workflow，每种能力可单独选择 agy 或 Codex CLI） |
| `reviewer` | bot 校验，输出评分表（采集批次、视频分析、视频脚本各用一个 bot） | Rakazo（已接入，Tasks API） |
| `llm` | 向量化（知识库入库与检索）；首页助手 `ASSISTANT_DRIVER=llm` 时的原生工具调用对话；文本生成接口保留，当前没有调用方 | OpenAI 兼容接口（`LLM_PROVIDER=openai-compatible`，已接入对话与向量接口；向量接入方法见 `modules/knowledge/README.md`） |
| `crawler` | 网页与平台内容采集 | 爬虫服务、搜索 API（已接入 Firecrawl、intel-crawler-hub） |
| `tts` | 剪辑合成按字幕时间配音 | Windows 系统语音（已接入 `TTS_PROVIDER=sapi`，默认 `mock` 不输出定时配音）、云端 TTS 服务 |
| `video-gen` | 视频工作室异步生成镜头素材，持久化进度与恢复引用（未配置 `VIDEO_GEN_PROVIDER` 时禁用） | 百炼 HappyWan 直连（`dashscope`）或 ComfyUI（`comfyui`），支持文本、首帧和多参考图 |
| `storage` | 媒体与附件存储 | 本地目录（`local`）、阿里云私有对象存储（`oss`）、MinIO / S3 |
| `video-download` | 按视频页链接下载视频（链接分析、爆款内容自动拆解） | yt-dlp（已接入，`VIDEO_DOWNLOAD_PROVIDER=ytdlp`）、平台开放 API |
| `media-probe` | 读取上传背景音乐的时长与音轨信息 | ffprobe（已接入，默认）、云端媒体探测服务 |
| `wiki` | 归档作品发布为 Wiki 页面（当前没有调用方） | Wiki 系统（已接入 Wiki.js） |
| `publisher` | 成片发布到社媒平台、读取视频数据 | 各平台开放 API（当前为 mock 模拟发布与数据） |

### 前端（`apps/web`）

侧栏按工作流程分组（首页 → 采集准备 → 情报洞察 → 内容创作 → 审核与知识），窄屏下通过抽屉打开。每个页面只有一个指向下一步的主按钮，跨页跳转带上记录编号或筛选条件：企业画像 → 行业采集配置 → 采集批次 → 本批结果（按批次过滤）→ 入库审批 → 知识库条目，热点资讯可带入脚本创作。按 Ctrl / ⌘ + K 可搜索页面。首页提供会话搜索、任务模板、运营概况与知识图谱入口。制作视频时，可沿“编写脚本 → 生成镜头 → 剪辑合成”切换页面并带上任务编号。

| 功能区 | 目录 | 内容 |
| --- | --- | --- |
| 布局 | `app/`、`features/task-center` | 可收起的两级工作流菜单、统一页头、并入顶部栏的可缓存页面页签（刷新浏览器保留）、后台任务通知铃铛（运行中任务、完成通知、未读角标） |
| 首页 | `features/home` | Agent 对话、派发任务模板、工具调用轨迹与 L2 待确认卡片，右侧核心数字与待处理事项，数据概览抽屉中的近 7 天闭环产出面积图与 Bot 双审监督柱状图（Recharts）（页面 `/`） |
| 情报 | `features/intel` | 采集批次与 bot 评分表、资料列表与来源、爆款内容（列表拆解状态、详情中的视频拆解）、行业采集配置（含自动拆解的补充维度） |
| 视频分析 | `features/video-analysis` | 上传参考/竞品视频或填写链接、选择补充维度、分析结果、bot 评分表（页面 `/video-analysis`）；结果展示组件在 `components/video-analysis`，与爆款内容详情共用 |
| 企业画像 | `features/enterprise` | 按官网新建画像、重新生成、人工编辑、提交入库审批、由画像创建行业采集配置、删除（页面 `/enterprise`）；采集与视频分析只使用当前空间的画像 |
| 入库审批 | `features/knowledge-approvals` | 入库候选、Agent 评估、人工通过/驳回，菜单角标显示待审批数（页面 `/knowledge-approvals`） |
| 知识库 | `features/knowledge` | 文档列表、语义检索、Markdown 与原文阅读、版本历史、按需加载的 AntV G6 全局与局部图谱 |
| 脚本创作 | `features/video-studio` | 选择行业与最多 3 个出镜角色，结合画像、爆款规律、知识库与角色设定生成脚本、发布文案与 Hashtag（创作依据、参考资料与 Bot 修改建议），角色图片自动加为参考图并绑定到提及角色名称的分镜，「全部任务」抽屉检索任务（页面 `/video-studio`） |
| 成片与发布 | `features/video-studio` | 成片列表与上传、发布到社媒平台与视频数据表格（页面 `/video-publishing`） |
| 视频生成 | `features/video-studio` | 产品三视图设定图生成、重新生成、上传替换、回选历史版本与人工确认，首帧图与参考图上传，保存分镜并审核素材、剧本和运镜，在「审核与优化」中逐条处理建议（补充素材或转为素材需求、优化剧本、优化运镜）并使用素材拓展（Agent 提出 AI 图片素材需求，人工确认后生成并绑定分镜、可继续优化并切换采用的版本、可存入素材库），复审后再确认生成镜头素材（页面 `/video-production`） |
| 素材库 | `features/asset-library` | 上传图片并标注名称、描述、标签与真实性，上传有授权说明的背景音乐并试听，按类型、关键词、标签、真实性、来源和状态筛选，编辑、归档与恢复（页面 `/asset-library`）；剪辑包装可从中选择配乐；视频生成页可从素材库添加首帧图 / 参考图，或把参考图、三视图手动存入素材库 |
| 角色库 | `features/character-library` | 新建与编辑角色卡（名称、外观、服装、性格、说话语气），上传或从素材库添加角色图片并设置用途与顺序，让 Agent 生成设定图（可附修改意见，生成中自动轮询）并确认，归档与恢复（页面 `/characters`） |
| 视频剪辑 | `features/video-studio` | 选择已有镜头版本、编辑字幕轨、开关字幕与原声、合成预览和发布入口（页面 `/video-editing`） |
| 视频生成工作台 | `features/video-studio` | 无限画布四列工作台（资产与设定、智能分段与分镜、双审与镜头版本、合成预览）、悬浮属性检视器与创作助手、底部联动时间轴（页面 `/video-canvas`） |
| Agent 调用记录 | `features/agent-calls` | 按企业工作空间筛选查询 Agent 执行尝试、耗时、知识版本关联与业务反馈归因（页面 `/agent-calls`） |

### 共享包（`packages/shared`）

前后端共用的 Zod schema、类型和枚举（情报、企业画像、知识条目、入库候选、视频生成与发布、bot 评分表等），保证接口两端的数据定义只有一份。

## 典型流程

1. 在情报中心手动或按行业采集配置的定时设置采集热点资讯与爆款内容；bot 生成评分表后，资料、用户画像与爆款规律提交入库候选；新采集到的爆款内容自动下载视频并拆解（剧本、运镜、产品与补充维度），拆解结果经 bot 校验后同样进入入库候选。
2. Agent 评估候选，人工在入库审批页通过后才写入知识库（版本管理，检索结果附引用依据）。
3. 在脚本创作页输入文案或拖入图片，选择预设和投放位置，可选择角色库中的出镜角色，生成脚本。核对创作依据、分镜与审核意见。
4. 在视频生成页确认产品三视图，编辑分镜，保存并审核。打开生成计划，核对每段包含的镜头和生成时长再确认。
5. 在视频剪辑页选择镜头版本、调整字幕与原声，提交合成。预览后在成片与发布页发布。详见[视频创作操作指南](./docs/video-studio.md)。
6. 在企业画像页填写企业官网生成画像，核对编辑后提交入库审批，可按画像创建行业采集配置；此后采集批次与视频分析可结合画像（限当前工作空间）：采集优先与企业相关的内容并过滤“不想要的内容”，分析结论站在企业角度给出可借鉴点与风险。
## 目录结构

```text
KnowFrame/
├── AGENTS.md                       # 代码规范与协作守则
├── README.md                       # 项目描述（本文件）
├── docker-compose.yml              # 本地 PostgreSQL（pgvector）+ Redis
├── eslint.config.mjs / .prettierrc # 统一 lint 与格式化
├── apps/
│   ├── web/                        # React + Ant Design 前端
│   │   └── src/{app,pages,features,lib,styles}
│   └── server/                     # NestJS 后端
│       └── src/
│           ├── main.ts / worker.ts # API 进程 / 队列 worker 进程入口
│           ├── common/             # 异常、过滤器、拦截器、中间件、infra 与 health 模块
│           ├── configs/            # 环境变量、TypeORM、队列、Swagger
│           ├── modules/
│           │   ├── intel/          # ① 情报中心
│           │   ├── knowledge/      # ② 知识库
│           │   ├── video/          # ③ 生成视频
│           │   ├── home/           # ④ 首页（看板与 Agent 对话）
│           │   ├── enterprise/     # ⑤ 企业画像（官网画像与爆款匹配）
│           │   ├── asset/          # ⑥ 素材库（手动存入的可复用图片与背景音乐）与角色卡
│           │   └── agent-trace/    # ⑦ Agent 调用记录与归因只读查询
│           ├── integrations/       # 外部能力接口与 mock 适配器
│           └── migrations/         # 数据库迁移
├── packages/
│   └── shared/                     # 前后端共享的 Zod schema、类型与枚举
└── tools/
    └── remotion-video/             # Remotion 渲染工程（VIDEO_RENDERER=remotion 时由 Agent 写画面代码并渲染）
```

## 技术栈

| 层 | 选型 |
| --- | --- |
| 语言 | TypeScript（strict） |
| 运行时与工程 | Node.js 22+、pnpm 10 workspace（monorepo） |
| 前端 | React 19、Vite、React Router、TanStack Query、Ant Design、Recharts |
| 后端 | NestJS 11、@nestjs/swagger（OpenAPI）、@nestjs/config、@nestjs/event-emitter、@nestjs/throttler |
| 数据库 | PostgreSQL 17 + pgvector（向量检索，HNSW 索引），TypeORM（迁移管理表结构） |
| 异步任务 | BullMQ + Redis（采集、bot 校验、渲染、发布；API 与 worker 可分开部署） |
| 数据校验 | Zod 4（`packages/shared` 中定义，前后端共用；后端通过 nestjs-zod 生成 DTO） |
| 测试 | 后端 Jest；前端与共享包 Vitest |
| 视频渲染 | FFmpeg、Remotion（`tools/remotion-video`） |
| 后续接入 | 大模型 / 向量模型、TTS、视频生成、MinIO（对象存储） |

## 快速开始

前置条件：Node.js 22+、pnpm 10、Docker。

```bash
pnpm install
pnpm db:up                                   # 启动 PostgreSQL（pgvector）与 Redis
cp apps/server/.env.example apps/server/.env # 按需修改
pnpm db:migrate                              # 执行数据库迁移
pnpm dev                                     # 同时启动 shared（watch）、server API、独立 worker、web
```

- 前端：http://localhost:5180（开发服务器把 `/api` 代理到后端）
- 后端接口：http://localhost:3100/api/v1
- 接口文档：http://localhost:3100/api/docs
- 健康检查：http://localhost:3100/api/v1/health（依赖故障时仍返回 200 并标记 `degraded`）
- 存活探针：http://localhost:3100/api/v1/health/live（只检查进程）
- 就绪探针：http://localhost:3100/api/v1/health/ready（PostgreSQL 或 Redis 不可用、超过 2 秒未响应时返回 503，详见[健康检查说明](./apps/server/src/common/modules/health/README.md)）

若 3100 已被其他项目占用，可在 `apps/server/.env` 设置 `SERVER_PORT=3110`，并在 `apps/web/.env.local` 设置 `VITE_API_PROXY_TARGET=http://127.0.0.1:3110`。重启开发服务后，前端仍使用 5180，后端直连地址相应改为 3110。

首次启动先创建企业画像。仅本机开发允许留空 `WORKSPACE_ACCESS_KEYS`。生产、局域网和多人使用需按[工作空间部署说明](./docs/enterprise-workspaces.md)配置管理员和企业访问密钥。升级已有数据库前请备份，单企业库的未归属记录会归入该企业，多企业库需核查历史归属。

默认 mock 配置可体验采集、审批、脚本编写、素材准备和审核。生成视频页会提示尚未配置镜头生成服务。真实镜头与可播放的成片需要配置下方服务。

连接 Mastra（视频工作室写脚本）：先在 Mastra 项目中运行 `mastra dev`（默认 http://localhost:4111），再在 `apps/server/.env` 中设置 `AGENT_PROVIDER=mastra`、`MASTRA_API_URL=http://localhost:4111`。要渲染可播放的成片，设置 `STORAGE_PROVIDER=local`、选择下方任一生成通道并安装 ffmpeg / ffprobe。

连接 Codex CLI：Mastra 项目需注册 `codex-task` workflow 并完成 `codex login`，在 `.env` 中设置 `MASTRA_ENGINE=codex`，或用 `MASTRA_*_ENGINE` 按能力单独切换。连接 Rakazo bot：设置 `REVIEWER_PROVIDER=rakazo`、`RAKAZO_URL`、`RAKAZO_API_KEY`，并在 Rakazo 中创建三个 bot（名称见 `RAKAZO_*_BOT`）。

详见 `apps/server/src/integrations/README.md` 与 `apps/server/src/modules/video/README.md`。

常用命令（在根目录执行）：

| 命令 | 作用 |
| --- | --- |
| `pnpm lint` / `pnpm format` | ESLint 检查 / Prettier 格式化 |
| `pnpm typecheck` | 全部包类型检查 |
| `pnpm test` | 全部包单元测试 |
| `pnpm build` | 构建 shared、server、web |
| `pnpm --filter @knowframe/server migration:generate src/migrations/<名称>` | 修改实体后生成迁移 |
| `pnpm --filter @knowframe/server start:worker` | 单独启动队列 worker（需先 build，并把 API 的 `API_RUN_WORKERS` 设为 false） |

## 当前状态

已完成工程骨架、企业工作空间多租户视图隔离与闭环能力：七个后端业务模块、十一个接入接口、数据库迁移，以及前端首页 / 情报 / 企业画像 / 视频分析 / 脚本创作 / 视频生成 / 无限画布工作台 / 视频剪辑 / 成片与发布 / 素材库 / 角色库 / 知识库 / 入库审批 / Agent 调用记录页面。采集已接入 Firecrawl、intel-crawler-hub 与 Mastra Agent，Wiki 已接入 Wiki.js（作品发布为 Wiki 页面，当前没有调用方），Agent 已接入 Mastra（agy / Codex CLI），bot 校验已接入 Rakazo，镜头生成已接入百炼 HappyWan 直连与 ComfyUI，存储已接入本地目录与阿里云私有 OSS，视频下载已接入 yt-dlp，配音已支持 Windows 系统语音（`sapi`），媒体探测默认使用 `ffprobe`，大模型已提供 OpenAI 兼容适配器（首页助手可选原生 Function Calling 驱动），社媒发布当前为 mock 适配器。下一步是配置生产向量模型、真实的社媒发布接口，以及用户账号与企业成员管理。

## HappyWan 镜头生成

推荐在 apps/server/.env 设置 VIDEO_GEN_PROVIDER=dashscope、DASHSCOPE_VIDEO_ENDPOINT（工作空间 HTTPS 域名）和 DASHSCOPE_API_KEY，使用 local 或 oss 持久化存储。API 与 worker 配置保持一致并重启。留空禁用镜头生成，旧 VIDEO_GEN_PROVIDER=mock 需要移除。详见[接入说明](apps/server/src/integrations/README.md#百炼视频直连)。

视频工作室的渲染通过百炼直连或 ComfyUI 调用 HappyWan 生成镜头（480p/720p/1080p 可配置，可选生成原生声音），经独立 video-clips 队列生成镜头，默认完成后停在“待剪辑”。确认时可选最多 3 路独立片段并发和自动合成。依赖尾帧的片段等待上游完成。FFmpeg 支持按字幕时间配音、叠加标题与配乐，失败后可从剪辑页重新合成；手工合成走独立的 video-compose 队列，不等待其他镜头任务。后端通过视频适配器提交，Mastra 继续负责脚本。

若选用 ComfyUI，先执行 pnpm db:migrate，再配置 apps/server/.env：VIDEO_GEN_PROVIDER=comfyui、COMFYUI_API_URL=http://127.0.0.1:8188、COMFYUI_VIDEO_RESOLUTION=480P（默认画质，未配置为 720P）、STORAGE_PROVIDER=local，并在本机安装 ffmpeg / ffprobe（VIDEO_RENDERER 已不再使用）。重启 API 与 worker 后，在生成视频页选择画质（480P/720P/1080P）、模型（HappyWan 标准/Prime 增强）与是否生成原生声音（新任务默认开启，可手动静音），点击“保存并审核”。审核完成后点击“查看生成计划”。核对新生成与重做范围，确认后才会提交。内容和规格相同的已有素材按哈希复用。

每个镜头保存输入快照、工作流版本、外部任务号与存储 key；改字幕或重新合成复用素材，勾选已完成/明确失败镜头才会重新生成并计费。提交超时或历史丢失进入待核对，不自动重提。详细配置与恢复限制见 [ComfyUI 接入说明](docs/comfyui-video-workflow.md#10-knowframe-代码接入第一版)。

### KnowFrame OSS 存储

参考图片、分析素材、生成镜头和成片通过统一存储接口保存，可配置 `STORAGE_PROVIDER=oss` 使用阿里云私有 Bucket。KnowFrame 长期 OSS 与 ComfyUI 临时 OSS 使用独立 Bucket，建议使用独立 RAM 用户；后端 `OSS_*` 只填写长期存储配置。新 ComfyUI v2 工作流只执行生成并返回结果链接，由 KnowFrame 下载和保存；长期 Bucket 仅配置在 KnowFrame 后端。现有本地文件可按原 key 迁移，失败可重跑，旧视频访问地址不变。填写配置、迁移及切换步骤见 [存储接入说明](./apps/server/src/integrations/storage/README.md)。临时 OSS 已接入 ComfyUI；长期 OSS 读写及签名访问实测通过，目前仍为 local，尚未迁移业务媒体。

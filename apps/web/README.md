# @knowframe/web — React 前端

KnowFrame 的操作界面，覆盖情报采集、参考视频分析、短视频生成与评分、知识库检索与入库审批。Agent（Mastra）负责执行，各模块的 bot（Rakazo）校验结果并给出评分表（结论、总分、维度分与评语、问题列表），页面统一用 `components/ScorecardCard` 展示。只通过 HTTP 调用 `apps/server` 的 `/api/v1` 接口，开发时由 Vite 把 `/api` 代理到 `http://127.0.0.1:3100`（可用 `VITE_API_PROXY_TARGET` 修改）。`pnpm dev` 刚启动时后端还在编译，前几秒的代理报错属于正常现象，后端启动后会自动恢复。

## 技术栈

React、Vite、TypeScript、React Router、TanStack Query、Ant Design。

## 页面

| 路由 | 页面 | 内容 |
| --- | --- | --- |
| `/` | — | 重定向到 `/video-studio` |
| `/intel` | 情报中心 | 五个标签页：热点资讯（按关键词采集的资料列表、来源类型筛选、来源与时间、正文）；爆款内容（按行业关键词 / Hashtag 采集 TikTok、YouTube、Instagram、Facebook 共 7 个版位的爆款内容，按版位、平台、行业采集配置、标签、市场、语言、时间范围筛选，按最新或播放量排序；列表展示版位、标题与账号、相对发布时间、时长、播放 / 点赞 / 评论（拿不到显示“—”）、内容标签与数据依据，详情抽屉含开场钩子、全部内容标签、原帖 Hashtag、描述、评论样本与 Agent 判断的爆款原因）；用户画像（每个行业采集配置 × 版位 × 市场 × 语言的最新画像卡片，未关联配置显示“通用”，标注“Agent 推断”与置信度，含开场钩子与节奏偏好，可重新生成或按条件手动生成、查看历史版本、跳转入库审批，推断中自动轮询）；采集批次（手动采集热点资讯（只采集行业动态）或爆款内容，可选行业采集配置预填参数并设置市场与语言；批次列表展示类型与触发方式、行业配置、检索词、版位或来源、采集方式、状态、数量、bot 结论与总分、入库候选数；详情抽屉展示 bot 评分表（可重新校验）、爆款规律总结（生成状态与入库候选入口，失败或中断可重新生成；内容含选题方向、钩子规律、高频标签、文案与 Hashtag 建议等）与该批次的资料或内容，采集、校验或总结中自动轮询）；行业采集配置（每日定时采集状态，配置的新增、编辑与启停：关键词、Hashtag、版位、市场、语言，名称重复时显示服务端提示）。URL 参数 `tab`、`collection`、`video`、`historyTopic`、`historyPlacement`、`historyMarket`、`historyLanguage` |
| `/video-analysis` | 视频分析 | 上传参考/竞品视频（MP4/MOV/WebM，≤100 MB，可填标题、来源链接、关注点）→ Agent 分析 → bot 校验；详情展示视频、进度/失败/中断与重新分析、分析结果（总结、内容标签，产品 / 剧本 / 分镜三个标签页：产品与卖点、主题与开头钩子、叙事结构时间码、口播与行动引导、逐镜头分镜表及画面/声音/节奏，可借鉴、风险）、评分表（可重新校验）与入库审批入口，分析或校验中自动轮询。URL 参数 `analysis` |
| `/video-studio` | 视频生成 | 页面标题“视频生成与评分”。五个标签页：生成（选择发布平台与投放位置、可选行业（选择后预填市场与语言）、文案/参考图片 → 脚本与提示词（附创作依据：开场钩子、创作思路与参考编号；参考资料：行业版位画像 P、爆款规律 T、知识库资料 K；脚本 bot 评分表，可重新校验）→ 发布文案与推荐 Hashtag（可一键复制、编辑保存）→ 编辑分段后渲染视频，执行中或脚本校验中自动轮询）、打分（5 个维度 1–5 分、预置与自定义标签、评语，同一评分人再次提交覆盖原评分）、汇总（按视频与评分时间统计均分、分布、高频标签与评语）、视频列表（预览、上传本地视频、发布）、发布与数据（数据汇总卡片、发布记录表格可筛选排序、展开查看单条数据趋势，发布中自动轮询，可单条或全部刷新数据，打开页面时超过 10 分钟未更新的数据自动刷新）。成片发布入口在生成结果与视频列表中，可一次选择多个投放位置并修改文案与 Hashtag。URL 参数 `tab`、`generation`、`render`、`summaryRender`、`publishRender` 保存当前视图 |
| `/knowledge` | 知识库 | 语义检索与引用依据、条目列表（类型含资料、作品、视频分析、用户画像、爆款规律）、版本历史 |
| `/knowledge-approvals` | 入库审批 | 按状态（默认待审批，标签附数量）与来源筛选入库候选；详情抽屉展示正文与来源、Agent 评估（建议、分数、理由，失败或卡住可重新评估）、来源对象的 bot 评分表，人工通过（写入知识库）或驳回（二次确认，可填备注）。菜单角标显示待审批数量（每 30 秒刷新，审批后立即刷新），有候选评估中时列表自动轮询。URL 参数 `status`、`source`、`candidate` |

## 目录

```text
src/
├── app/            # 根组件（Provider）、路由、布局
├── pages/          # 路由页面，只做组合
├── features/
│   ├── intel/      # api/、components/、hooks/、intel-source.ts、intel-collection.ts（采集批次）、search-terms.ts（关键词与 Hashtag 规范化）、social-labels.ts / social-video.ts / audience-persona.ts / intel-schedule.ts / intel-topic-form.ts（爆款内容、用户画像、定时采集与行业采集配置）
│   ├── video-analysis/ # api/、components/、hooks/、analysis-status.ts（状态、时间码、上传校验）
│   ├── video-studio/ # api/、components/、hooks/ 与纯函数（发布平台选项、分段、评分表单、汇总展示、脚本校验轮询、创作依据与发布文案 `creative-basis.ts`、发布记录展示与数据格式化 `video-publication.ts`）
│   ├── knowledge/  # api/、components/
│   └── knowledge-approvals/ # api/、components/、hooks/、candidate-status.ts（状态、筛选、审批请求）
├── components/     # 跨功能复用：ScorecardCard / ScorecardDetails / ScorecardTag（bot 评分表）、scorecard.ts、VideoPlayer
├── lib/            # request（统一请求客户端，支持 JSON 与 FormData 请求体）、query-client、format
└── styles/
```

## 命令

```bash
pnpm dev        # 开发服务器 http://localhost:5180
pnpm build      # 类型检查 + 生产构建
pnpm test       # Vitest
```

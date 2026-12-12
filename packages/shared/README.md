# @knowframe/shared — 前后端共享类型

前端（React）与后端（Nest）共用的 Zod schema、类型和枚举，保证接口两端的数据定义只有一份。使用 tsup 同时构建 ESM 与 CJS（后端为 CommonJS，前端为 ESM）。

## 内容

| 目录 | 内容 |
| --- | --- |
| `src/schemas` | 按业务划分的 Zod schema：`common`（分页、统一响应）、`intel` / `intel-social`（热点资讯、爆款内容、画像、爆款规律）、`knowledge` / `knowledge-candidate`（知识条目与入库审批）、`video-analysis`、`video-studio`、`video-publication`、`video`（作品交付物，供作品归档）、`bot-review`（bot 评分表） |
| `src/enums` | 情报、知识库、视频分析 / 生成 / 发布、bot 评分维度、错误码等枚举（`as const` 对象 + 同名类型） |
| `src/constants` | 前后端共用的常量与纯函数（如关键词上限、版位识别、发布平台与市场配置） |
| `src/index.ts` | 统一导出 |
| `src/__test__` | schema 测试（Vitest） |

## 约束

- 只依赖 zod 等纯 TypeScript 库，不依赖 React、Nest 或任何 `apps/*`。
- 只放数据定义和与框架无关的纯函数，不放业务逻辑。
- 修改 schema 属于前后端接口变更：需同步更新两端实现与文档，并补充 schema 测试。
- 修改后执行 `pnpm build`（根目录 `pnpm dev` 会自动 watch），两端才能拿到新类型。

ComfyUI 镜头协议：video-clip.enum.ts 与 video-clip.schema.ts 定义素材状态、进度和预览；渲染请求新增可选 generateClips / regenerateClipIds / clipResolution / clipModel（枚举 VideoClipResolution、VideoClipModel），运行信息新增 clipEngine（含 defaultResolution / defaultModel），生成任务新增 generateClips / clipResolution / clipModel，素材新增 resolution / model，旧请求默认行为不变。

## 企业工作空间

`workspace.schema.ts` 导出 `WORKSPACE_HEADER`、`WorkspaceIdSchema`、`WorkspaceSummarySchema` 和 `WorkspaceDirectorySchema`。目录仅含获授权的企业 ID、名称、状态和管理标记。请求体内的企业 ID 只能指向当前工作空间，缺省时沿用该空间。历史字段允许为空，空值不授予共享可见性。

## 知识图谱

`KnowledgeGraphQuerySchema` 提供可选的企业、条目类型和标题关键词筛选。关键词上限为 100 个字符。`KnowledgeGraphSchema` 中的 `total` 表示匹配总数，`entries` 最多包含 160 个 `KnowledgeGraphEntry`。每个节点在条目字段之外提供当前版本的 `sourceUrl` 和当前视图内的被引条目 ID 列表 `relatedIds`。没有记录的来源为 `null`，没有显式引用时返回空数组。

## 视频剪辑

`VideoGenerationStatus.CLIPS_READY` 表示镜头已就绪。`VideoEditSchema` 约定选中的镜头 ID、是否保留原声、是否烧录字幕及最多 100 条独立字幕。时间以秒为单位，按序排列，可间断，不能重叠。`ComposeVideoRequestSchema` 额外要求当前任务的 `attempt`。镜头归属和字幕总时长由服务端按任务校验。

视频工作室的 ProductionReviewRequestSchema 接收草稿与当前 attempt，不允许携带付费重做指令。任务详情的 productionReviewCurrent 只表示当前内容已完成生成前审核，具体建议由 scriptReview 返回。

`VideoRevisionRequestSchema` 只接收 `script` 或 `camera`。提交时携带当前 `attempt`、评分表的 `reviewedAt`、从 1 开始的分镜编号 `shotNumbers` 和确认后的修改意见 `revisionNote`。返回的 `revisedTarget` 表示上次审核后最近一次优化的范围，复审后清除。

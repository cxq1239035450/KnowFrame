# AGENTS.md

本文件是 KnowFrame 的代码规范与协作守则，人类开发者和 AI Agent 都必须遵守。项目背景与架构见 [README.md](./README.md)。

技术栈：**React + Ant Design（apps/web）+ NestJS + TypeORM（apps/server）+ TypeScript**，pnpm monorepo。数据存 PostgreSQL（pgvector 做向量检索），异步任务走 BullMQ + Redis。Agent（Mastra）、大模型等外部能力一律通过 `apps/server/src/integrations` 中的接口接入。

后端写法沿用 [nestadmin](https://github.com/cxq1239035450/nestadmin) 的约定：`common/` 分层目录、路径别名、统一响应 `{ code, msg, data }`、全局异常过滤器、Swagger、TypeORM 数据源与迁移、`__test__` 测试目录。

## 0. 项目阶段

当前处于**开发阶段**：尚未正式发布，也没有前端与本仓库代码之外的接口调用方。部分规则按阶段区分，以下以“发布前 / 发布后”标注；正式发布或首个外部调用方接入时，更新本节并启用“发布后”规则。

| 规则 | 发布前 | 发布后 |
| --- | --- | --- |
| 对外接口变更（§6） | 可直接修改 v1，同一次提交同步更新 shared schema、前端、测试与文档 | 破坏性变更必须升级版本号 |
| 兼容代码 | 不为旧字段、旧接口保留兼容分支，改完即删 | 按版本策略保留并标注下线时间 |
| 数据库迁移（§9.4） | 已合入 `main` 的迁移不修改，调整一律新增迁移 | 同左，另需考虑回滚与线上数据 |

## 1. 开始工作前

- 先读 `README.md` 了解整体架构，再读要修改的模块目录下的 `README.md`。
- 确认改动属于哪一层：前端、后端业务模块、接入层还是共享包。
- 涉及前后端接口的改动，先改 `packages/shared` 中的 schema，再改两端实现。
- 不确定模块归属或接口设计时，先提问，不要自行扩大改动范围。
- 工作区里不属于本次任务的未提交改动视为他人工作，不覆盖、不回退、不顺手提交。

## 2. 文件头注释（必须）

每个源码文件（`.ts`、`.tsx`、`.js`、`.mjs`，包括测试、配置和迁移文件）第一行必须是文件头注释，说明这个文件负责什么：

```ts
/**
 * @file 情报采集执行服务
 * @description 按批次关键词调用 crawler 接口采集资料，经清洗、去重、溯源后写入情报资料；不直接写知识库，入库走审批。
 */
```

- `@file`：一句话说明文件是什么（名词短语），例如“任务实体”“统一请求客户端”。
- `@description`：说明职责、边界和关键约束（谁调用它、它不负责什么、有哪些不变量），不复述代码细节。
- 文件职责变化时同步修改头注释；头注释与内容不符视为缺陷。
- CSS 文件用一行 `/* ... */` 说明用途。JSON 等不支持注释的文件不需要头注释。
- 文件中的其他注释只解释“为什么”，不复述代码在做什么。

## 3. 仓库结构与依赖规则

| 位置 | 允许依赖 | 禁止 |
| --- | --- | --- |
| `packages/shared` | zod 等纯 TS 库 | 依赖 React、Nest、任何 `apps/*` |
| `apps/web` | `@knowframe/shared` | import `apps/server` 的任何代码 |
| `apps/server` | `@knowframe/shared` | import `apps/web` 的任何代码 |

- 包名统一为 `@knowframe/<名称>`：`@knowframe/web`、`@knowframe/server`、`@knowframe/shared`。
- 前后端之间只通过 HTTP API 通信，共享的只有 `packages/shared` 里的类型、schema 和枚举。
- `packages/shared` 修改后需要重新构建（`pnpm --filter @knowframe/shared build`，`pnpm dev` 会自动 watch）。

## 4. 后端业务模块边界（apps/server/src/modules）

模块依赖方向与业务流程一致，只允许以下 import 关系：

| 模块 | 可以 import 的业务模块 |
| --- | --- |
| `intel` | `knowledge`（仅入库审批服务 `KnowledgeCandidateService`，采集结果不直接入库）、`enterprise`（仅企业画像查询服务 `EnterpriseProfileQueryService`） |
| `knowledge` | 无 |
| `video` | `knowledge`（仅检索服务 `KnowledgeSearchService` 与入库审批服务 `KnowledgeCandidateService`）、`enterprise`（仅企业画像查询服务 `EnterpriseProfileQueryService`）、`asset`（仅素材库服务 `AssetLibraryService`：手动存入、取用为参考图、读取审核说明、校验选用的角色卡并读取角色设定与主图） |
| `enterprise` | `knowledge`（仅入库审批服务 `KnowledgeCandidateService`；对外只导出企业画像查询服务 `EnterpriseProfileQueryService`，供采集批次与视频分析结合画像） |
| `asset` | 无（同时负责角色卡与角色设定图生成，设定图处理器只注册在 `asset-worker.module.ts`；对外只导出素材库服务 `AssetLibraryService`；只接受调用方交来的图片与来源说明，不反向读取生成任务） |
| `home` | `intel`、`knowledge`、`video`（看板使用各模块的首页概览服务 `*OverviewService`；对话工具只使用各模块导出的业务服务，写操作按风险分级：L1 低风险任务在用户明确指令下执行，L2 审批入库、渲染、发布只生成待确认单，用户确认后才执行；不对外导出服务） |
| `agent-trace` | 无（仅在 API 进程注册 Agent 调用记录与归因反馈的只读分页查询；写入能力位于 `common/agent-trace` 基础设施层并由 API 与 worker 共用，不对外导出业务服务） |

- 模块之间只能使用对方 Nest Module `exports` 的 Service 和对方公开的事件定义（`*.events.ts`），禁止 import 对方的 entity、repository 或内部文件。
- 写入知识库只能经过入库审批：业务模块提交候选，由 Agent 评估、人工在审批页通过（或在首页对话中确认 L2 审批待确认单）后才由 `knowledge` 写入条目。
- 需要反方向通知时通过领域事件（`@nestjs/event-emitter`）传递，不反向 import。
- 禁止使用 `forwardRef` 解决循环依赖；出现循环说明模块划分有问题，需要调整。
- 业务模块禁止直接 import 外部厂商 SDK 或直接发起外部 HTTP 请求，必须通过接入层接口。

## 5. 接入层规范（apps/server/src/integrations）

外部能力（`agent`、`reviewer`、`llm`、`crawler`、`tts`、`video-gen`、`video-download`、`media-probe`、`publisher`、`storage`、`wiki`）全部按“接口 + 适配器”的方式接入。

### 5.1 目录结构

```text
integrations/
├── integration.error.ts         # 统一的外部调用错误
└── agent/
    ├── agent.port.ts            # 接口定义 + 注入 token + 输入输出类型
    ├── agent.module.ts          # 根据 AGENT_PROVIDER 选择适配器
    └── adapters/
        ├── mock.adapter.ts      # 默认实现，用于开发与测试
        └── mastra.adapter.ts    # 具体接入
```

### 5.2 规则

- 接口用 `interface` 定义，注入 token 用 `Symbol`，命名为 `<能力>_PORT`，例如 `AGENT_PORT`。
- 业务模块只通过 `@Inject(AGENT_PORT)` 注入接口类型，不得引用任何具体适配器类。
- 接口的入参和返回值使用项目自己的类型，不暴露厂商 SDK 的类型。
- 常规能力必须提供 `mock` 适配器；在没有配置外部服务时默认使用 mock，保证本地可运行、测试可离线，且 mock 的输出必须是确定性的（同一输入同一输出）。高成本付费生成能力 `video-gen` 例外：未配置 `VIDEO_GEN_PROVIDER` 时采用显式 `disabled` 降级实现（抛出不可重试的 `IntegrationError` 并在界面明确提示未配置），避免假视频污染素材哈希复用与计费核对链路。
- 适配器通过环境变量选择，例如 `AGENT_PROVIDER=mock|mastra`，可选值在 `configs/env.config.ts` 中声明并在启动时校验。
- 适配器负责：超时控制、外部错误转换为 `IntegrationError`（标明是否可重试）、外部返回数据的 Zod 校验。
- 新增一个接入能力或适配器时，同步更新 `integrations/README.md` 和 `.env.example`。

### 5.3 示例

```ts
// integrations/agent/agent.port.ts
export const AGENT_PORT = Symbol('AGENT_PORT')

export interface AgentPort {
  collectIntel(input: CollectIntelInput): Promise<CollectIntelResult>
}

// modules/intel/collectors/intel-collector.service.ts
@Injectable()
export class IntelCollectorService {
  constructor(@Inject(AGENT_PORT) private readonly agent: AgentPort) {}
}
```

## 6. 对外 API 规范（供前端与外部 Agent 调用）

- 所有接口挂在 `/api/v1` 下，路径用复数名词和 kebab-case，例如 `GET /api/v1/intel-collections/:id`、`GET /api/v1/knowledge-entries`。文档在 `/api/docs`。
- 每个 Controller 和 DTO 都要有 `@nestjs/swagger` 注解（`@ApiTags`、`@ApiOperation`、`@ApiOkResponse`），外部 Agent 依据 OpenAPI 文档接入。
- 请求体与响应体的 schema 定义在 `packages/shared`，后端用 `nestjs-zod` 的 `createZodDto` 生成 DTO，由全局 `ZodValidationPipe` 校验。
- 成功响应由 `TransformInterceptor` 统一包裹：`{ code: 200, msg, data, requestId }`。Controller 直接返回 `data`，不要自己包裹。
- 错误响应由 `AllExceptionFilter` 统一生成：`{ code, errorCode, msg, data: null, details?, requestId, timestamp, path }`。`code` 为 HTTP 状态码，`errorCode` 为 `packages/shared` 中 `ErrorCode` 定义的稳定业务错误码。
- 业务错误抛 `BusinessException`（带 `errorCode`），不要直接抛 `Error`。
- 列表接口统一分页参数（`page`、`pageSize`）和返回结构（`items`、`total`、`page`、`pageSize`）。
- 业务接口按企业工作空间隔离：请求头带 `Authorization: Bearer <访问密钥>`（`WORKSPACE_ACCESS_KEYS` 未配置时仅允许非生产环境本机访问）与 `X-Workspace-Id`，由 `common/workspace` 的拦截器校验，详见 `docs/enterprise-workspaces.md`。外部 Agent 的独立 API Key 鉴权尚未实现，加入时放在 `common/guards`。
- 长耗时操作（采集、视频制作）接口立即返回任务，客户端轮询状态，不同步等待。
- 接口版本按 §0 的阶段执行：发布前可直接修改 v1 并同步两端；发布后破坏性变更（删除或重命名字段、收紧校验、改变语义）需要升级版本号（`/api/v2`），新增可选字段和新接口不算破坏性变更。

## 7. TypeScript 通用规范

- 开启 `strict` 与 `noUncheckedIndexedAccess`，禁止 `any`；确实无法确定类型时用 `unknown` 并在使用前收窄。
- 使用 ESM 语法（`import`/`export`），禁止 `require`。
- 只用具名导出，不用 `export default`。例外：框架要求默认导出的配置文件（`vite.config.ts`、`jest.config.ts`、`eslint.config.mjs`、TypeORM `data-source.ts`）。
- 导出的函数和类的公共方法写明返回类型。
- 来自外部的数据（HTTP 请求、外部服务响应、LLM 输出、文件内容）一律用 Zod 校验后再使用；类型通过 `z.infer` 推导，不手写重复定义。
- 状态、类型等枚举值定义在 `packages/shared/src/enums`，用 `as const` 对象 + 同名类型，不用 TS `enum`，不用魔法字符串。

## 8. 命名规范

| 对象 | 规则 | 示例 |
| --- | --- | --- |
| 普通文件、目录 | kebab-case | `intel-pipeline.ts` |
| Nest 文件 | kebab-case + 角色后缀 | `intel.module.ts`、`intel.controller.ts`、`intel.service.ts`、`intel.dto.ts`、`intel-item.entity.ts`、`intel.processor.ts`、`agent.port.ts`、`mock.adapter.ts` |
| React 组件文件 | PascalCase | `CollectionStatusTag.tsx` |
| React Hook | `use` 开头的 camelCase | `useIntelCollections` |
| 类、类型、Zod schema | PascalCase，schema 加 `Schema` 后缀，实体加 `Entity` 后缀 | `TaskSchema`、`TaskEntity` |
| 函数、变量 | camelCase，函数以动词开头 | `collectCompetitors` |
| 常量、注入 token | UPPER_SNAKE_CASE | `INTEL_MAX_KEYWORDS`、`AGENT_PORT` |
| 数据库表、列 | snake_case，表名用复数 | `knowledge_versions.entry_id` |
| 后端测试 | 放在模块的 `__test__/` 目录，`<被测文件>.spec.ts` | `intel/__test__/intel-pipeline.spec.ts` |
| 前端测试 | 与被测文件同目录，`<被测文件>.test.ts(x)` | `lib/request.test.ts` |

## 9. 后端规范（apps/server）

### 9.1 目录结构

```text
src/
├── main.ts                  # API 进程入口
├── worker.ts                # worker 进程入口（只消费队列，不启动 HTTP）
├── app.module.ts / worker.module.ts / workers.module.ts
├── common/
│   ├── dtos/  exceptions/  filters/  interceptors/  middlewares/   # decorators/ guards/ pipes/ 按需创建
│   ├── workspace/           # 企业工作空间：访问校验、上下文、数据源、队列与媒体签名
│   └── modules/             # infra（配置、TypeORM、BullMQ、事件）、health
├── configs/                 # 环境变量、ORM、队列、Swagger、常量
├── enums/                   # 仅后端使用的枚举（队列名等），前后端共用的放 shared
├── integrations/            # 外部能力接口与适配器
├── migrations/              # TypeORM 迁移
├── modules/<业务模块>/
│   ├── <模块>.module.ts
│   ├── <模块>.controller.ts # 只做参数接收与返回，不写业务逻辑
│   ├── <模块>.service.ts    # 业务逻辑
│   ├── <模块>.mapper.ts     # 实体 → shared 中的对外结构
│   ├── <模块>.processor.ts  # 队列处理器（只注册在 <模块>-worker.module.ts）
│   ├── <模块>.events.ts     # 对外发布的领域事件
│   ├── dto/  entities/  __test__/  <子目录>/
│   └── README.md
├── types/                   # 全局类型扩展
└── utils/                   # 无状态工具函数
```

### 9.2 路径别名

跨目录 import 使用别名，同一模块内部用相对路径：`@common/*`、`@configs/*`、`@decorators/*`、`@dtos/*`、`@enums/*`、`@exceptions/*`、`@filters/*`、`@guards/*`、`@integrations/*`、`@interceptors/*`、`@middlewares/*`、`@modules/*`、`@pipes/*`、`@utils/*`。新增别名时同时修改 `tsconfig.json` 和 `jest.config.ts`。

### 9.3 规则

- Controller 只负责 HTTP 层：接收参数、调用 Service、返回数据。
- 实体只在本模块内使用，对外返回前用 mapper 显式转换为 shared 中的结构，禁止把实体直接返回给前端。
- 配置通过 `ConfigService<Env, true>` 读取，启动时用 Zod 校验，缺失即报错退出；禁止在业务代码中直接读 `process.env`。
- 长耗时任务异步执行，任务状态持久化；每个执行步骤必须**幂等**（同一输入重复执行不产生重复数据），使用确定性的幂等键（如队列 `jobId = <collectionId>-collect`、知识条目 `sourceKey`），这是重试与恢复的前提。
- 状态流转使用条件更新（`UPDATE ... WHERE status = 当前状态`）或悲观锁，防止并发重复推进。

### 9.4 数据库（TypeORM + PostgreSQL）

- 实体文件放在 `modules/<模块>/entities/*.entity.ts`，按目录约定自动发现，不需要手动注册到根模块。
- 每一列都要写 `comment`；时间列用 `timestamptz`；主键用 `uuid`。
- 数据库列名由 `SnakeNamingStrategy` 自动转为 snake_case，实体属性保持 camelCase，不要手写 `name`。
- 表结构只通过迁移变更，任何环境都不开 `synchronize`。修改实体后执行 `pnpm --filter @knowframe/server migration:generate src/migrations/<名称>` 生成迁移并人工检查。
- 已合入 `main` 的迁移不再修改（其他环境可能已执行），需要调整时新增迁移；迁移必须提供可用的 `down`。
- TypeORM 无法表达的结构（pgvector 扩展、HNSW 索引）在迁移中手写，并在实体上用 `synchronize: false` 声明，防止下次生成迁移时被删除。
- 向量检索 SQL 的 `ORDER BY` 必须直接使用距离表达式（`embedding <=> $1`），才能命中 HNSW 索引。

### 9.5 队列（BullMQ + Redis）

- 队列名、任务名集中定义在 `enums/queue.enum.ts`。
- 投递任务时必须指定确定性的 `jobId`（用 `-` 连接，BullMQ 不允许 `:`），相同步骤重复投递会被去重。
- 处理器（`@Processor`）只注册在 `<模块>-worker.module.ts`，由 `WorkersModule` 汇总；API 进程是否同时消费由 `API_RUN_WORKERS` 控制，生产环境单独运行 worker。
- 处理器失败时抛出错误交给 BullMQ 重试；重试耗尽后再把对应业务记录标记为失败。
- 先提交状态变更，再投递队列任务。在事务中改状态时，必须等事务提交后再投递：worker 的回报是带前置状态的条件更新，提交前看不到新状态，回报会被丢弃。
- 投递任务使用 `workspaceJob` 携带企业 ID，处理器继承 `WorkspaceWorkerHost`，保证重试与失败回写仍在原企业范围内。

### 9.6 企业工作空间隔离

- 每个请求与队列任务都绑定一个企业工作空间；没有工作空间上下文的常规查询读不到业务数据。
- 新业务表必须声明企业归属列（`workspace-row.ts`）、企业内唯一键和 `kf_workspace` 下的对应视图；增删列时同步维护视图定义。
- 归属只由运行上下文决定，接口入参与普通更新不得写入或改写 `workspaceId`。
- 业务 SQL 禁止显式查询 `public` schema 绕开过滤。
- 本地媒体只通过工作空间签名链接对外提供，不把访问密钥写进 URL。

## 10. 前端规范（apps/web）

### 10.1 目录结构

```text
src/
├── app/            # 根组件、路由、布局
├── pages/          # 路由页面，只做组合，可以组合多个 feature
├── features/       # 按业务划分：home、intel、enterprise、knowledge、knowledge-approvals、agent-calls、task-center、video-analysis、video-studio、asset-library、character-library
│   └── intel/
│       ├── api/intel.api.ts   # 请求函数与 Query hooks
│       ├── components/
│       └── intel-collection.ts # 展示配置与纯函数
├── components/     # 跨功能复用的通用组件
├── lib/            # 请求客户端、Query 客户端、格式化工具
└── styles/
```

### 10.2 规则

- 只用函数组件和 Hooks；UI 组件使用 Ant Design，优先用主题 token，少写自定义 CSS。
- 服务端数据统一用 TanStack Query 管理，组件中禁止直接调用 `fetch` 或请求客户端，必须通过 `features/*/api` 中的 hook。
- 所有请求经过 `lib/request.ts`：处理 `/api/v1` 前缀、解包 `{ code, msg, data }`、用 shared 中的 schema 校验返回数据，错误统一为 `ApiError`。
- 请求与响应类型来自 `@knowframe/shared`，不在前端重复定义。
- `features/` 之间不互相 import；需要复用的内容上移到 `components/` 或 `lib/`。
- 组件超过约 200 行时拆分；业务逻辑抽到 hook 或纯函数中。
- 长耗时任务的进度通过轮询展示，页面需处理加载、空数据和错误三种状态。

## 11. 数据与溯源

- 情报资料必须包含：来源 URL、来源名称、采集时间 `fetchedAt`、原始发布时间 `publishedAt`（可为空）、内容哈希（用于去重）。
- 知识库条目采用版本管理，更新时新增版本，不覆盖历史版本。
- 知识库检索结果必须附带引用依据（条目 id、版本、来源）。
- 归档的作品与复盘需关联原始任务 id、使用的资料版本和审核结论。
- 时间统一使用 ISO 8601 格式，存储使用 UTC（`timestamptz`），前端按用户时区展示。

## 12. 视频处理

- FFmpeg 等外部命令只通过 video 模块内的封装调用，参数以数组传入，禁止拼接命令字符串。
- 中间产物（参考图片、抽帧、成片）按所属记录 id（生成任务、渲染、分析）组织存放，便于重试时复用。
- 媒体文件、模型权重等大文件不进 Git。
- 质检必须输出结构化结果：分数 + 问题列表（问题类型、时间码、描述）。

## 13. 日志、配置与密钥

- 后端使用 Nest `Logger` 输出结构化日志（对象），HTTP 日志带 `requestId`，队列任务相关日志带业务记录 id（如 `collectionId`、`generationId`）。
- 日志中禁止输出密钥、令牌、Cookie 及用户隐私数据。
- `apps/server/.env.example` 列出所需变量，真实的 `.env` 禁止提交。
- 外部服务密钥只在后端读取，前端代码中不得出现任何密钥。

## 14. 代码风格

- 格式化交给 Prettier（单引号、不加分号、尾随逗号、箭头函数单参数不加括号、行宽 100），lint 交给 ESLint（根目录 `eslint.config.mjs`），不手动争论格式。
- 函数保持单一职责；副作用集中在边缘层，核心逻辑写成可单测的纯函数（如 `intel/pipeline`、`video/post`）。
- 不留无用代码、调试输出和被注释掉的代码块。

## 15. 测试

- 新功能和缺陷修复都要有测试覆盖。
- 后端：Jest，Service 单元测试使用 mock 适配器和内存替身替代外部服务与数据库。
- 前端：Vitest，纯函数与 hook 优先测试，接口请求使用 mock。
- `packages/shared` 中的 schema 要有测试（Vitest），覆盖合法与非法样例。
- 异步流程至少覆盖：正常完成、步骤失败后重试、重试耗尽后标记失败。
- 修复缺陷时先写能复现问题的测试，再修改实现。
- 涉及界面的改动，除自动化测试外还要在浏览器中实际操作一遍受影响的功能。

## 16. 提交前检查

提交前必须在仓库根目录通过：

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## 17. Git 规范

- 提交信息遵循 Conventional Commits，scope 使用模块名：
  - `feat(intel): 新增竞品采集`
  - `feat(integrations): 新增 mastra agent 适配器`
  - `fix(web): 修复情报列表分页`
  - `refactor(shared): 拆分情报 schema`
- 一个提交只做一件事；改动接口或 schema 的提交需同时更新相关文档。
- 只暂存本次任务相关的文件，提交前检查 `git status` 与暂存区 diff；本地运行数据、临时文件（`storage/`、`.tmp-*`）和 `.env` 不进入提交。
- 不改写已推送的历史，不使用 `--no-verify` 跳过钩子。

## 18. 文档同步

- 新增或调整模块、接入能力、对外接口时，同步更新根目录 `README.md` 和对应目录的 `README.md`。
- 本规范如需修改，在提交信息中说明原因。

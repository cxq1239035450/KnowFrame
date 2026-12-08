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

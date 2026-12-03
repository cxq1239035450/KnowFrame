# @knowframe/web — React 前端

KnowFrame 的操作界面，覆盖需求提交、任务进度、审核返工、情报资料与知识库检索。只通过 HTTP 调用 `apps/server` 的 `/api/v1` 接口，开发时由 Vite 把 `/api` 代理到 `http://localhost:3100`（可用 `VITE_API_PROXY_TARGET` 修改）。

## 技术栈

React、Vite、TypeScript、React Router、TanStack Query、Ant Design。

## 页面

| 路由 | 页面 | 内容 |
| --- | --- | --- |
| `/tasks` | 任务编排 | 提交需求、任务列表与状态筛选，进行中的任务自动刷新 |
| `/tasks/:id` | 任务详情 | 流程进度、执行计划、成片与质检结果、审核（通过 / 打回填写问题）、审核记录 |
| `/intel` | 情报中心 | 资料列表、来源类型筛选、来源与时间、正文 |
| `/knowledge` | 知识库 | 语义检索与引用依据、条目列表、版本历史 |

## 目录

```text
src/
├── app/            # 根组件（Provider）、路由、布局
├── pages/          # 路由页面，只做组合
├── features/
│   ├── tasks/      # api/、components/、task-status.ts
│   ├── intel/      # api/、components/、intel-source.ts
│   ├── knowledge/  # api/、components/
│   └── video/      # components/（成片交付物展示）
├── lib/            # request（统一请求客户端）、query-client、format
└── styles/
```

## 命令

```bash
pnpm dev        # 开发服务器 http://localhost:5180
pnpm build      # 类型检查 + 生产构建
pnpm test       # Vitest
```

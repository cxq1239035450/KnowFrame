# orchestration — ④ 任务编排

系统的总控模块。接收需求、拆解任务，调度情报、知识库、视频模块执行，汇总结果并提交审核。是唯一可以依赖其他三个业务模块的模块。

## 结构

| 位置 | 职责 |
| --- | --- |
| `intake/intake.service.ts` | 调用 `agent` 接口把需求拆解为执行计划 |
| `scheduler/task-scheduler.service.ts` | 任务状态机：下发采集、检索资料并下发制作、进入审核；全部使用带前置状态的条件更新 |
| `review/review.service.ts` | 审核：通过则归档进知识库，打回则带问题返工，超过 `MAX_REWORK_ROUNDS` 转人工；行锁防并发 |
| `listeners/task-flow.listener.ts` | 订阅 `intel`、`video` 的领域事件，交给调度服务推进 |
| `entities/` | `tasks`（任务）、`task_reviews`（审核记录） |
| `orchestration.controller.ts` | 对外接口 |

## 状态机

```text
pending ─► collecting ─► producing ─► reviewing ─┬─► completed（通过，归档）
              │              │            ▲      ├─► producing（打回，reworkRound + 1）
              └──► failed ◄──┘            └──────┘
                                                  └─► needs_manual（超过返工上限）
```

- 先提交状态变更再下发队列任务（审核打回在事务提交后才下发返工），避免 worker 的回报早于状态变更而被丢弃；下发失败时任务标记为 failed。
- 制作完成事件按 `reworkRound` 匹配，过期轮次的结果不会覆盖最新状态。

## 依赖

- 业务模块：`intel`（`IntelService`、事件）、`knowledge`（`KnowledgeSearchService`、`KnowledgeIngestService`）、`video`（`VideoService`、事件）。
- 接入能力：`agent`。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/v1/tasks` | 提交需求，拆解并启动采集 |
| GET | `/api/v1/tasks` | 任务列表（`status`、分页） |
| GET | `/api/v1/tasks/:id` | 任务详情（含成片与质检结果） |
| GET | `/api/v1/tasks/:id/reviews` | 审核记录 |
| POST | `/api/v1/tasks/:id/reviews` | 提交审核结论 |

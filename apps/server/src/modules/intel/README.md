# intel — ① 情报中心

从外部采集行业、竞品与参考内容，完成清洗、去重和溯源标注，结果写入知识库。

## 结构

| 位置 | 职责 |
| --- | --- |
| `collectors/intel-collector.service.ts` | 按关键词调用 `crawler` 接口采集原始资料 |
| `pipeline/` | 纯函数管线：`clean`（清洗）→ `dedupe`（按内容哈希去重）→ `provenance`（校验并标注来源与时间） |
| `intel-collect.service.ts` | 执行一次采集：采集 → 管线 → 保存新资料 → 写入知识库 → 发出完成事件，整体幂等 |
| `intel.processor.ts` | `intel` 队列处理器，只在 `intel-worker.module.ts` 中注册 |
| `intel.service.ts` | 资料查询；下发采集任务（`jobId = <taskId>-collect`） |
| `intel.events.ts` | 对外事件：`intel.collect.completed`、`intel.collect.failed` |
| `entities/intel-item.entity.ts` | `intel_items` 表，`content_hash` 唯一 |

## 依赖

- 业务模块：`knowledge`（仅 `KnowledgeIngestService`）。
- 接入能力：`crawler`。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/intel-items` | 资料列表（`sourceType`、`taskId`、分页） |

## 约束

- 每条资料必须带来源 URL、来源名称、`fetchedAt`、`publishedAt`（可为空）与内容哈希。
- 接入真实爬虫后遵守目标站点的 robots 规则与访问频率限制。

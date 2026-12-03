# knowledge — ② 知识库

资料与经验的存储、版本管理和检索，是整个闭环的“记忆”。

## 结构

| 位置 | 职责 |
| --- | --- |
| `ingest/knowledge-ingest.service.ts` | 入库（对外导出）：外部资料按 `intel:<内容哈希>`、归档作品按 `task:<任务 id>` 幂等写入，生成向量与首个版本 |
| `search/knowledge-search.service.ts` | 语义检索（对外导出）：pgvector 余弦距离 + HNSW 索引，只检索各条目的当前版本，结果附引用依据 |
| `knowledge.service.ts` | 条目列表与版本历史查询 |
| `entities/` | `knowledge_entries`（条目）、`knowledge_versions`（版本 + `vector(1536)` 向量） |

## 依赖

- 业务模块：无。
- 接入能力：`llm`（向量化）。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/knowledge-entries` | 条目列表（`kind`、分页） |
| GET | `/api/v1/knowledge-entries/:id/versions` | 版本历史 |
| POST | `/api/v1/knowledge/search` | 语义检索，返回片段、相似度与引用依据 |

## 规划

分类与标签（`catalog/`）、Wiki 文档编辑（`wiki/`）、概念关系（`graph/`）在后续迭代加入。更新条目时新增版本、移动 `current_version`，不覆盖历史版本。

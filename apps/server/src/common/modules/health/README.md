# 健康探针

以下 GET 请求使用前缀 `/api/v1`，可重复调用，无需企业密钥。

| 路径 | HTTP 状态 | 响应 |
| --- | --- | --- |
| `/health` | 200 | `data` 包含 `status`、`database`、`redis`，依赖失败时标记 `degraded`。 |
| `/health/live` | 200 | `data` 为 `{"status":"ok"}`，仅检查进程能否响应。 |
| `/health/ready` | 200 或 503 | 并行执行 PostgreSQL 查询和 Redis PING，每项最多等待 2 秒。成功时两项均为 `up`；失败时从 `details` 读取状态，例如 `{"status":"degraded","database":"up","redis":"down"}`。 |

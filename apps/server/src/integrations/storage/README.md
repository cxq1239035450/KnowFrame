# KnowFrame 媒体存储

`STORAGE_PORT` 统一管理参考图、抽帧、分析视频、生成镜头与成片。数据库只保存业务对象 key，媒体仍通过现有 `/api/v1` 接口访问。`mock` 用于离线测试，`local` 保存到本地磁盘，`oss` 使用阿里云 OSS 私有对象存储。ComfyUI 只配置临时 Bucket，长期媒体由 KnowFrame 管理。

## 配置与切换

ComfyUI 临时 OSS 与 KnowFrame 长期 OSS 使用独立 Bucket，建议进一步使用独立 RAM 用户实现权限隔离。ComfyUI 插件需要上传临时输入时，仅使用插件端的临时存储配置；KnowFrame 的 `OSS_*` 变量只用于长期保存参考图、分析素材、生成镜头和成片，不填写 ComfyUI 的临时 Bucket。当前文生视频 v2 不依赖 ComfyUI 临时 OSS。长期 Bucket 不沿用临时对象的短期自动清理规则。

在 `apps/server/.env` 填写 `OSS_REGION`、`OSS_BUCKET`、`OSS_ENDPOINT`、`OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET`。Region 使用 `oss-cn-hangzhou` 这样的格式，Endpoint 使用同区域的 HTTPS 公网区域端点。凭据使用具有该 Bucket 对象读写权限的 RAM 身份；对象默认置为 private。可选 `OSS_STS_TOKEN` 为静态临时凭据，需要在到期前由运维更新。

对象位于 `OSS_PREFIX`（默认 `knowframe`）下，业务对象 key 保持不变。`OSS_REQUEST_TIMEOUT_MS` 默认 120000；`createReadUrl` 生成 GET V4 签名链接，默认 900 秒，允许 60–3600 秒，签名链接不能写入数据库或日志。前端仍只使用后端媒体接口地址；STORAGE_PROVIDER=oss 时这些接口在确认对象存在后 302 跳转到短期签名链接（`Cache-Control: no-store`），浏览器直接按 Range 读取 OSS，不再经后端转发视频。签名链接过期后，播放器需要重新请求后端媒体接口才能得到新链接。迁移兼容期（`OSS_LOCAL_FALLBACK_ENABLED=true`）只在 OSS 中存在的对象才签名，仍在旧本地的对象由后端流式返回。

RAM 自定义策略示例见 [OSS 授权策略](../../../../../docs/oss-knowframe-policy.example.json)，将示例中的 `your-knowframe-bucket` 替换为实际长期 Bucket，再绑定给 AccessKey 所属的 RAM 用户。示例限定该 Bucket 的 `knowframe/*` 对象读写和私有 ACL 设置，另允许读取 Bucket ACL 与生命周期以便启用前检查；不授予删除或修改 Bucket 配置的权限。权限名依据 [OSS 授权文档](https://www.alibabacloud.com/help/en/oss/user-guide/authorization-syntax-and-elements)。

先保持 `STORAGE_PROVIDER=local`，完成配置后在仓库根目录运行：

```bash
# 只统计本地文件，不连接 OSS，不写入；不需要 OSS 凭据
pnpm --filter @knowframe/server storage:migrate-oss
# 在没有媒体写入的时段执行上传与 SHA-256 回读校验
pnpm --filter @knowframe/server storage:migrate-oss --apply
```

迁移保持 key，不修改数据库；同内容跳过，不同内容的同 key 停止并报告冲突，失败后可以重跑。本地文件保留作为回滚副本，符号链接被拒绝，原子写入临时文件忽略。现有迁移仍按文件读入内存后用 `put` 写入（存储接口已提供流式 `putFile`，迁移命令尚未改用）。

迁移成功后将 `STORAGE_PROVIDER=oss` 并重启 API/worker。确认旧视频可读取、新上传保存成功后再自行安排本地副本清理。无需公开 Bucket 或修改媒体接口地址。

`OSS_LOCAL_FALLBACK_ENABLED=true` 可用于过渡：新写入仅进入 OSS，只有明确的 NoSuchKey 才读取本地副本；鉴权或网络故障不会被掩盖。迁移完成后建议关闭。回退 local 前应先取回切换后新增的 OSS 对象，不能假定旧本地副本包含新媒体。

## ComfyUI 边界

新 `happywan-t2v-v2` 工作流只返回厂商结果链接与 task id，由 KnowFrame 下载、校验并交 `STORAGE_PORT` 保存。无需 ComfyUI 保存节点或 ComfyUI OSS 上传配置。历史 v1 工作流保持恢复能力，同内容旧镜头不会因升级而重新付费生成。

当前仍为文生视频，参考图用于脚本理解，不调用插件的图生视频上传功能。将来接入图生视频时，应在提交时签发 OSS 输入链接，并使用接受 URL 的生成节点；不得把 AccessKey 传进工作流，也不能把短期签名链接加入持久化快照或素材哈希。

## 验证

离线测试覆盖 OSS 响应、错误分类、私有 ACL、按路径流式上传、GetObjectMeta 大小、带 Range 的流式读取、短期 GET 签名、旧本地读取兼容（旧对象不签名）、迁移冲突及失败后恢复；SDK 全部为替身。真实 Bucket 验收需要实际配置凭据后执行迁移，并检查旧媒体接口与新对象读写。未配置 OSS 时保持 local，不把离线测试称为云端验收。

SDK 使用 V4 签名，依据 [阿里云 OSS 初始化说明](https://www.alibabacloud.com/help/en/oss/initialization-10)。

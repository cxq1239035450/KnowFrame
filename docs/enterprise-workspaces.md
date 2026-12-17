# 企业工作空间

一个企业画像对应一个工作空间。进入工作空间后，首页、助手、采集、知识库、图谱、审批、视频分析、创作、剪辑、评分和发布共用同一企业 ID。

## 日常操作

1. 打开 KnowFrame。没有企业时，管理员可以按官网创建第一家企业。只有一家可访问企业时自动进入，有多家时先选择。
2. 在顶部企业名称处搜索并切换，或从菜单新建企业。企业画像仍按官网域名全局去重。已存有业务数据的企业不可删除。
3. 切换前保存编辑。切换会重新加载业务页面，清除内存缓存和表单，并移除原来链接里的任务 ID。不同浏览器标签页可分别处理不同企业。已投递的任务按投递时的企业继续执行。
4. 共用电脑时，在顶部菜单选择“退出并切换密钥”。企业选择和密钥保存在当前标签页的 `sessionStorage` 中。其他标签页要分别退出。

## 配置企业访问权限

`WORKSPACE_ACCESS_KEYS` 留空时，仅允许非生产环境的本机回环请求以管理员身份操作。此模式适合单人开发，同一台电脑上的其他使用者也能切换所有企业。开发代理会转发访问来源。生产部署、局域网访问、经过其他反向代理或多人使用时，应先配置密钥，再开放访问。生产环境未配置密钥时业务接口返回 403。

1. 管理员在可信本机访问 `GET /api/v1/workspaces`，记录各企业的 `id`。在新环境中也可以先只配置管理员密钥，建立企业后再添加受限密钥。
2. 用密码管理器为每位使用者生成不同的高熵密钥，建议使用 32 个随机字节的 Base64URL 编码。只使用不含空格的可打印 ASCII 字符。下列 PowerShell 命令交互读取密钥，只输出 SHA-256 摘要。

```powershell
$secret = Read-Host '输入工作空间访问密钥' -AsSecureString
$sha = [System.Security.Cryptography.SHA256]::Create()
try {
  $bytes = [Text.Encoding]::UTF8.GetBytes([System.Net.NetworkCredential]::new('', $secret).Password)
  [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '').ToLowerInvariant()
} finally {
  if ($bytes) { [Array]::Clear($bytes, 0, $bytes.Length) }
  $sha.Dispose()
  $secret.Dispose()
}
```

3. 在 `apps/server/.env` 填写单行 JSON。把下面所有尖括号占位符替换为实际的 64 位小写十六进制摘要和企业 UUID。每个摘要对应一个非空企业数组或管理员标记 `"*"`。管理员可以访问所有企业并新建、删除空企业。受限密钥拥有所列企业的业务读写权限，无法创建或删除企业。

```dotenv
WORKSPACE_ACCESS_KEYS={"<管理员摘要>":"*","<甲方摘要>":["<企业甲UUID>"],"<乙方摘要>":["<企业乙UUID>"]}
```

4. 重启 API 使配置生效。通过安全渠道单独交付每人的原始密钥，用户只需在登录表单中输入该密钥。移除或更改配置中的摘要并重启即可停用旧密钥。网络部署应使用 HTTPS，避免代理记录 Authorization 或媒体签名参数。该版本不提供用户账号、各企业内部的成员角色或个人操作审计。

## 接口约定

| 场景 | 行为 |
| --- | --- |
| 启用密钥 | 在请求头传 `Authorization: Bearer <原始密钥>`。健康检查可匿名访问 |
| `GET /api/v1/workspaces` | 返回 `items` 和 `canCreate`，只提供获授权的企业 ID、名称和状态 |
| 业务接口 | 在请求头传 `X-Workspace-Id: <企业 UUID>`。仅有一家可访问企业时可省略。目录与新建接口无需选择 |
| 企业参数 | 表单中的 `profileId` 和 `enterpriseProfileId` 必须与当前空间一致，缺省时使用当前企业 |
| 错误 | 密钥缺失或无效返回 401，越权返回 403，企业 ID 格式无效返回 400，无法确定企业或业务归属冲突返回 409，访问其他企业的具体记录通常返回 404 |
| 本地媒体 | 使用接口返回的完整 URL。浏览器图片与视频标签可凭签名读取指定企业的指定资源，支持 Range。链接有效期为 3 至 4 小时，持有者在有效期内可访问，请勿公开转发 |

未配置 `WORKSPACE_MEDIA_SECRET` 时，媒体签名密钥只存在当前 API 进程内存中，重启后旧链接失效，刷新业务页即可重新获取。多实例部署或希望重启后保持本地媒体链接有效时，可在 `apps/server/.env` 为所有实例配置相同的 `WORKSPACE_MEDIA_SECRET`（至少 32 个不含空白的高熵字符）。第三方存储或已对外发布的内容仍受对应平台的权限设置控制。

## 升级与核查

- 升级前备份 PostgreSQL，暂停旧版 API 和 worker 的写入，运行 `pnpm db:migrate`，再使用同一版本启动 API 和 worker。禁止同时运行未隔离的旧版服务。
- `1797900000000-EnterpriseWorkspaces` 保留已有企业归属。原库只有一家企业时，未归属数据统一归入该企业。多企业库只按明确关系回填，无法判定的记录不向任何工作空间开放。老版本 `1797700000000` 曾按业务关键词给部分知识分配企业，多企业升级仍需人工核查已有归属。`1798000000000-WorkspaceColumnDescriptions` 对齐归属列说明和默认表达式。
- 下面的只读核查在迁移管理连接中执行，列出各表中没有匹配到企业的记录数。不应直接根据最后更新时间或名称批量改归属。

```sql
SELECT t.relname AS business_table,
       (xpath('/row/n/text()', query_to_xml(
          format('SELECT count(*) AS n FROM public.%I x LEFT JOIN public.enterprise_profiles p ON p.id = x.%I WHERE p.id IS NULL',
                 t.relname, a.attname), false, true, '')))[1]::text::bigint AS unassigned
FROM pg_constraint c
JOIN pg_class t ON t.oid = c.conrelid
JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = c.conkey[1]
WHERE c.contype = 'f' AND c.confrelid = 'public.enterprise_profiles'::regclass
  AND c.conname = 'fk_' || t.relname || '_workspace'
ORDER BY t.relname;
```

- 回滚会尝试恢复原有全局唯一索引。若不同企业已使用相同业务键，回滚将失败，保留数据并使用备份与独立副本制定恢复方案。切勿删除业务记录来强行回滚。

## 开发与验证

- NestJS 拦截器先验证访问权限，再把企业 ID 绑定到异步调用链。API 和 worker 通过 `WorkspaceDataSource` 在每次取连接时设置企业范围，ORM 和原生 SQL 默认使用 `kf_workspace` 下的可更新视图。视图约束写入，父子关系用同企业校验保护。未选择企业的常规查询读不到业务数据。数据库管理账号可直接访问 `public` 基表，不得把数据库、Redis 或存储凭据交给业务用户。
- 新业务表应声明归属、企业内唯一键和相应视图。新增或删除列时同步维护视图定义。运行时启动检查覆盖全部业务实体。业务 SQL 禁止显式查询 `public` 绕开过滤，目录和旧任务恢复仅按固定表名查必要字段。
- 任务生产者使用 `workspaceJob`，处理器继承 `WorkspaceWorkerHost`。队列重试和最终失败回写沿用原企业。旧任务没有企业 ID 时根据业务主键恢复，无法可靠恢复的任务停止并记录告警。定时采集按企业分别派发。
- 在独立副本创建甲乙两家企业并各配一把受限密钥。验证乙无法访问甲的详情、版本、媒体和修改接口，两企业可分别保存同源内容，交替切换与并发查询不会串读。回归测试运行 `pnpm lint`、`pnpm typecheck`、`pnpm test` 和 `pnpm build`。

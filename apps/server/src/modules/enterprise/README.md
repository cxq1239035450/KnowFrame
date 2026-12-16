# enterprise — ⑤ 企业画像

企业画像模块负责：用户填写企业官网（可加补充说明），由 Agent 联网阅读官网的首页、产品、应用、案例与关于我们等页面，生成企业画像：名称、概述、主营行业、产品（名称、类别、说明）、应用场景、目标客户、核心卖点、目标市场、关键词与 Hashtag、想要借鉴与不想要的内容，附置信度与官网依据（依据只保留官网同域链接）。同一官网（按归一化域名）只保留一个画像。画像可人工编辑（以人工内容为准）、重新生成和提交入库审批（`kind = enterprise`）。

模块不直接写知识库：画像经入库审批（Agent 评估 + 人工通过）后才入库。由画像生成行业采集配置建议与创建配置的接口已移到情报模块，画像仅保存创建后的 `topicId` 关联。

## 企业工作空间

每个企业画像对应一个工作空间，`workspaceId` 就是画像 ID。`GET /api/v1/workspaces` 返回当前凭据可访问的企业摘要。可访问多个企业时，业务请求通过 `X-Workspace-Id` 选择其中一个。只有一个可访问企业时，服务端可以自动选择。

新建和删除企业需要管理全部工作空间的权限。创建画像时，任务使用新企业的 ID。查询、编辑、重新生成、关联行业配置与提交入库都限定在当前企业。

## 结构

| 位置                                                                        | 职责                                                                                                                                                                |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enterprise-profiles.controller.ts`                                         | HTTP 层：画像列表、新建、详情、编辑、重新生成、删除与提交入库审批                                                                                                   |
| `profiles/enterprise-profile.service.ts`                                    | 画像的新建（按域名去重）、重新生成、生成任务、人工编辑、提交入库审批、列表、详情与删除                                                                              |
| `profiles/enterprise-profile-query.service.ts`                              | 供其他业务模块解析提示词所需的画像内容，并读取、写入画像关联的行业采集配置 id                                                                                       |
| `profiles/enterprise-profile-prompt.ts` / `enterprise-profile-normalize.ts` | 纯函数：画像生成提示词与输出 JSON Schema；规整 Agent 返回的画像（去空去重、截断、Hashtag 规范化、依据只保留官网同域链接；没有名称、产品、关键词或官网依据时不可用） |
| `profiles/enterprise-website.ts`                                            | 纯函数：官网域名归一化（小写、去掉 `www.`）与同站判断                                                                                                               |
| `profiles/enterprise-knowledge.ts`                                          | 纯函数：入库候选的槽位键、标题与 Markdown 正文（开头注明是 Agent 生成还是经过人工编辑）                                                                             |
| `enterprise.processor.ts`                                                   | 消费 `enterprise` 队列，重试耗尽后把画像标记为失败（只在 worker 注册）                                                                                              |
| `enterprise.mapper.ts` / `enterprise-output.ts` / `enterprise.types.ts`     | 实体 → shared 结构、Agent 输出通用规整工具、画像队列任务数据与 jobId                                                                                                |

依赖知识库模块的 `KnowledgeCandidateService` 与接入层 `agent`。模块只导出 `EnterpriseProfileQueryService`，供情报与视频模块使用：

- `resolveContentForPrompt(profileId?: string | null): Promise<EnterpriseProfileContent | null>`：未传 ID 时读取当前企业，显式指定其他企业会被拒绝。用于提示词的画像必须已完成且有内容，否则抛出 `BusinessException`。队列任务通过 `resolveContentOrNull` 读取，当前画像不可用时可跳过画像内容。
- `resolveKnowledgeOwner(profileId: string | null): Promise<string | null>`：校验来源与当前企业一致。企业仍存在即可确定归属，无须等待画像生成完成。原企业不存在时返回 `null`，调用方跳过提交。
- `attachTopic(profileId: string, topicId: string): Promise<void>`：只能把当前企业的行业采集配置关联到本企业画像。
- `getLinkedTopicId(profileId: string): Promise<string | null>`：供情报模块在创建前检查已有配置关联，避免重复创建。
- `detachTopic(topicId: string): Promise<void>`：行业采集配置删除时，解除当前企业画像上对它的关联。

## 状态

```text
generating ─┬─► completed ─► generating（重新生成，attempt + 1，完成前保留原内容）
            └─► failed ────► generating（重新生成）
completed ─► completed（人工编辑，revision + 1，edited = true）
```

- 画像的 `revision` 在每次生成完成或人工编辑后加 1。
- 所有状态回写都是带前置状态与 `attempt`（或 `revision`）的条件更新；先提交状态再投递任务，投递失败时把画像标记为失败。
- 只能删除没有业务数据的空工作空间。若已存在关联的行业配置、入库候选或其他业务记录，删除请求返回 409。

## 接口

| 方法   | 路径                                         | 说明                                                                                 |
| ------ | -------------------------------------------- | ------------------------------------------------------------------------------------ |
| GET    | `/api/v1/enterprise-profiles`                | 只返回当前企业画像，切换企业请使用工作空间目录                                       |
| POST   | `/api/v1/enterprise-profiles`                | 新建画像（`website`、`note`），返回 202 与 `generating` 的画像；该官网已有画像时 409 |
| GET    | `/api/v1/enterprise-profiles/:id`            | 画像详情                                                                             |
| PUT    | `/api/v1/enterprise-profiles/:id`            | 人工编辑：整体替换可编辑内容（置信度与依据保留），版本加 1；生成中或没有内容时 409   |
| DELETE | `/api/v1/enterprise-profiles/:id`            | 删除当前空工作空间，有业务记录时返回 409                                             |
| POST   | `/api/v1/enterprise-profiles/:id/regenerate` | 重新生成（可更新 `note`），返回 202；生成任务仍在执行时 409                          |
| POST   | `/api/v1/enterprise-profiles/:id/candidates` | 把当前内容版本提交入库审批；同一版本重复提交返回已有候选                             |

由画像生成配置建议与创建配置的接口位于情报模块：

| 方法 | 路径                                           | 说明                                                                                                        |
| ---- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| GET  | `/api/v1/intel-topics/from-profile/:profileId` | 由画像生成行业采集配置建议（名称“<企业> 行业”、画像中靠前的关键词与 Hashtag、全部版位、全球市场、不限语言） |
| POST | `/api/v1/intel-topics/from-profile/:profileId` | 按确认后的建议创建行业采集配置并关联到画像；已创建过且配置仍存在、或名称重复时 409                          |

## 队列

队列 `enterprise`，并发 2，处理器只在 worker 中注册。

| 任务                 | jobId                         | 说明                                                                                                                                                                     |
| -------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `enterprise-profile` | `<画像 id>-profile-<attempt>` | 数据 `{ workspaceId, profileId, attempt }`，两个 ID 必须一致；只处理 `generating` 且 attempt 一致的画像；Agent 幂等键与 jobId 相同，超时 `ENTERPRISE_PROFILE_TIMEOUT_MS` |

Agent 返回的画像不可用（缺名称、产品、关键词或官网依据等）时直接判定失败，不按次数重试。

## 入库候选

`source = enterprise-profile`、`sourceRef = 画像 id`、`sourceKey = enterprise-profile:<画像 id>-<revision>`（每个内容版本只提交一次）、`kind = enterprise`、`category = enterprise`、`sourceUrl = 官网`、`profileId = 画像 id`（候选归属画像本身），元数据 `{ slotKey: enterprise:<画像 id>, profileId, website, personaVersion: revision, edited, confidence, evidence }`；槽位键让同一企业的各版本写入同一知识条目，`personaVersion` 防止晚审批的旧版本顶替新版本。不附评分表。提交成功后记录 `candidateId` 与 `candidateRevision`。

## 配置

`ENTERPRISE_PROFILE_TIMEOUT_MS` 控制画像生成超时；Agent 引擎可用 `MASTRA_ENTERPRISE_PROFILE_ENGINE` 覆盖默认引擎。

## 约束

- 画像是 Agent 的推断，页面与知识库正文中标明来源；画像依据只能引用官网同域页面。
- 画像生成以只读模式联网：提示词要求只用联网搜索、网页读取与 crawler-hub 网页抓取工具（`READ_ONLY_TOOLS_HINT`），终端命令会被 agy 拒绝并导致空结果。Agent 注册了 crawler-hub MCP 时，优先用 `map_site` 列出官网页面、`fetch_page` 抓取正文，未注册或失败时退回自带工具（`CRAWLER_HUB_TOOLS_HINT`，见 `docs/crawler-hub-integration.md`）。提示词还限定联网次数（`ENTERPRISE_PROFILE_MAX_WEB_CALLS`），并说明搜索结果中的跳转链接不能作为依据：agy 拿不到官网页面的直接地址时会反复搜索直到超时。

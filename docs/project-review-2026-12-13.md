# KnowFrame 项目优化评估

2026-12-13 · 基于当前工作区（HEAD `3d5b192` 及未提交改动）

## 建议先做的三件事

| 顺序 | 建议 | 直接收益 | 第一条验收用例 |
| --- | --- | --- | --- |
| 1 | 固定每个任务的企业归属，隔离知识版本 | 降低脚本引用错企业、知识写错企业的风险 | 两家企业使用同一行业配置，交错审批后各自只看到自己的画像和通用资料 |
| 2 | 保留用户选定的镜头，为成片保存独立快照 | 局部重做不丢选择，旧视频不会误配新文案 | 手选镜头 1 的旧版，只重做镜头 2，再改写脚本，原成片仍能还原 |
| 3 | 增加迁移就绪检查和中断任务核对 | 缺列提前可见，确认过的操作可查证 | 在旧库启动时明确报待迁移，在执行中断时能区分尚未执行和结果未知 |

如果近期要给多家企业共用，用户身份、企业权限与操作审计也应在开放前完成。若主要由一人本地使用，先打通上述三条，再投入真实引用、剪辑预览和发布。

## 检查范围与结果

本次只做分析。阅读了 React 页面、NestJS 业务模块、共享契约、迁移和接入层，运行了本地测试、前端生产构建和只读接口抽样。没有执行迁移、修改数据库、投递真实生成任务或发布内容。以下区分实测结果和由代码路径推导出的风险。

| 项目 | 本次结果 |
| --- | --- |
| 代码检查 | `pnpm lint` 和 `pnpm -r typecheck` 通过。类型检查沿用工作区现有的 shared 构建产物 |
| 自动化测试 | `pnpm test` 通过 1,619 项，其中 shared 201、web 402、server 1,016。另有 5 项默认跳过 |
| 本地媒体验证 | 启用 `RUN_FFMPEG_SMOKE` 和 `RUN_CLIP_RENDER_SMOKE`，单独运行对应的 5 个测试文件，28 项通过，含前述 5 项。该组与常规测试有重叠 |
| Vite 生产构建 | 内存构建成功。入口 JS 约 2.41 MB，gzip 约 737 KB。G6 约 1.45 MB，gzip 约 415 KB，按需加载。以上为构建体积，未测首屏耗时 |
| 本地接口 | 第一轮健康检查、知识列表和图谱在 5.5 秒内均未返回。第二轮分别为 66、43、47 毫秒，均为 HTTP 200。期间后端进程发生过变化，样本不足以归因于数据库、Redis、构建或日志 |
| 图谱数据 | 未加筛选的图谱返回 7 条知识，`relatedIds` 总数为 0。页面显示的 15 条连线来自分组或同源关系。样本只反映当时可见数据 |

## 一、先保证知识与企业一一对应

### 1. 创建任务时就确定企业

**代码核查**　外贸预设没有手选企业时，脚本任务将企业 ID 保存为空。执行时会取最近完成的画像，资料、视频分析、行业画像和爆款规律的检索范围仍可能包含所有企业。自动拆解也有类似缺口，采集时指定了企业，但事件和拆解请求没有携带该企业，后续又分别选择分析画像和候选归属。

**建议**　在创建批次或脚本任务时解析实际企业，记录企业 ID、画像修订标识及选择方式。将“自动选择”“指定企业”“只用通用资料”区分开。拆解、重跑、检索和审批复用相同归属。跨企业复用原视频时，保留素材去重，将包含企业判断的分析结果分开保存。画像删除或不可用时提示重新选择。

**验收**　A 企业提交任务，排队期间更新 B 的画像。任务执行、补拆、重试和入库候选仍归属 A，引用只含 A 与通用资料。

代码见 [生成任务](../apps/server/src/modules/video/studio/video-generation.service.ts#L137)、[脚本检索](../apps/server/src/modules/video/studio/video-studio-job.service.ts#L283)、[默认画像](../apps/server/src/modules/enterprise/profiles/enterprise-profile-query.service.ts#L34)、[检索范围](../apps/server/src/modules/knowledge/search/knowledge-search.service.ts#L58)、[采集事件](../apps/server/src/modules/intel/social/social-collect.service.ts#L184)、[拆解请求](../packages/shared/src/schemas/social-breakdown.schema.ts#L43)、[分析去重](../apps/server/src/modules/video/analysis/video-analysis.service.ts#L95)。

### 2. 企业应参与画像版本的归并

**函数验证**　给两家企业传入相同的行业配置、版位、市场和语言，`personaSlotKey` 返回相同的键。候选单独记录企业，入库按该键查找已有条目。若另一企业的候选满足版本推进条件，新正文可能进入原企业条目，且原归属不变。这里验证了键相同，未据此认定现有数据已混入其他企业内容。

**建议**　统一推断样本、画像版本和入库键的企业范围。对旧版本按候选来源核对；无法判定的交给人工复核。历史迁移中还存在按特定域名和行业关键词回填企业的规则，应单独核对受影响条目。已执行的迁移保留原样，修正通过可审计的新迁移处理。

**验收**　A、B 同配置交错审批、重复审批、倒序审批，生成两条独立的版本历史，各自当前版本正确，同一候选不会新增重复版本。

代码见 [画像键](../apps/server/src/modules/intel/personas/persona-knowledge.ts#L26)、[候选归属](../apps/server/src/modules/intel/personas/audience-persona.service.ts#L388)、[追加版本](../apps/server/src/modules/knowledge/ingest/knowledge-ingest.service.ts#L145)、[历史回填](../apps/server/src/migrations/1797700000000-KnowledgeProfileOwnership.ts#L35)。

## 二、让剪辑和成片能够还原

| 场景 | 当前风险与依据 | 建议及验收 |
| --- | --- | --- |
| 用户只重做一个镜头 | [镜头选择](../apps/server/src/modules/video/clips/video-clip.service.ts#L163)按输入哈希选最新版本，[生成完成](../apps/server/src/modules/video/studio/video-studio-job.service.ts#L216)整体替换 `clipIds`。手选的旧版可能被换回新版 | 按镜头合并，只替换明确要求重做或已不兼容的项。镜头 1 有 A、B 两版，手选 A，重做镜头 2 后镜头 1 仍为 A |
| 改写脚本但分镜数量相同 | [剪辑初始化](../apps/web/src/features/video-studio/video-edit.ts#L24)按镜头序号选择最新成功素材并填入当前脚本字幕。[合成校验](../apps/server/src/modules/video/clips/video-clip.service.ts#L68)校验任务、素材状态和序号，不能据此判断画面仍匹配新脚本 | 以画面生成所需输入判断兼容性。新画面不自动套用旧素材，历史素材可明确选择复用。仅改字幕不触发付费重做 |
| 发布旧成片 | [改写脚本](../apps/server/src/modules/video/studio/video-studio-job.service.ts#L151)后旧成片仍在，[发布弹窗](../apps/web/src/features/video-studio/components/PublishRenderModal.tsx#L53)和[发布服务](../apps/server/src/modules/video/publish/video-publication.service.ts#L89)默认取当前任务文案 | 给每个成片保存不可变制作快照，含脚本、镜头版本、字幕、原声、审核、引用版本与发布文案。A 成片完成后改写为 B，再打开 A 默认仍显示 A，可手动套用 B |
| 剪辑中途离开 | [剪辑面板](../apps/web/src/features/video-studio/components/VideoEditPanel.tsx#L31)将未提交修改放在组件内，切换任务或刷新可丢失。[预览](../apps/web/src/features/video-studio/components/EditPreview.tsx#L66)在镜头末尾暂停，[导出](../apps/server/src/modules/video/compose/compose-plan.ts#L115)另做换行与时间处理 | 先按任务与制作版本自动保存草稿，版本冲突时提供恢复。再做完整时间轴连播，共用字幕换行和时间规则。验收覆盖刷新、跨镜字幕、短素材补帧与空音轨 |

**固定品牌风格**　现有[外贸预设](../apps/server/src/modules/video/studio/script-trade-prompt.ts#L74)和[生成前审核](../apps/server/src/modules/video/studio/production-review.ts#L13)是可复用的基础。建议把企业品牌模板分成脚本、镜头、剪辑三组参数，分别管理措辞与段落、产品参考图与运镜、字幕与片尾。每次生成固定模板版本，标明哪些字段允许单片修改。用同一产品连续制作三条不同文案的视频，检查产品外观、色调、字幕位置和结尾是否稳定。

## 三、让图谱能回答“这条结论引用了什么”

目前[图谱查询](../apps/server/src/modules/knowledge/knowledge.service.ts#L49)取最近更新的 160 条匹配知识，[图谱映射](../apps/server/src/modules/knowledge/knowledge.mapper.ts#L35)只返回当前版本里、目标也在本次视图中的引用。脚本生成任务保存了检索结果，但[作品归档](../apps/server/src/modules/knowledge/ingest/knowledge-ingest.service.ts#L224)在业务模块中未发现调用方。即使已有引用，过滤或截断也可能让它消失。

建议按以下顺序实现。

1. **记录实际采用的来源。** 区分检索返回的资料和脚本真正采用的证据。作品经现有入库审批，保存条目 ID、版本、引用片段及对应脚本段落。保留原文入口。
2. **在阅读面板显示双向链接。** 同时列出“引用了哪些知识”和“被哪些脚本或作品采用”。同一企业、同一网站和同一类型的连线继续保留，可以单独隐藏。
3. **按需取相邻节点。** 保留全局视图上限，点击节点时补取有权限的邻居。显示视图外引用数量，分别统计分组线和引用线。
4. **补齐检索排序测试。** [爆款规律查询](../apps/server/src/modules/knowledge/search/knowledge-search.service.ts#L77)按入库时间截取[前 50 条](../apps/server/src/modules/knowledge/knowledge.constants.ts#L19)后才[按业务相关度排序](../apps/server/src/modules/knowledge/search/knowledge-search.service.ts#L270)。用 50 条近期通用总结和第 51 条较早的本行业总结调用排序函数，截断时选中通用总结，放入全部候选时选中本行业总结。建议先考虑行业、版位、市场和语言，再截取候选。

**验收**　作品采用一条知识的第 2 版，知识更新到第 3 版且移出最近 160 条后，仍能从作品定位到第 2 版，也能从该知识查看采用它的作品。未实际采用的检索结果不计为引用。

## 四、减少服务中断和任务遗漏

| 处理时机 | 依据与风险 | 改进和验收 |
| --- | --- | --- |
| 下次部署前 | [健康检查](../apps/server/src/common/modules/health/health.controller.ts#L31)只做数据库与 Redis 连通性检查。此前报错的 `profile_id` 已有[迁移](../apps/server/src/migrations/1797700000000-KnowledgeProfileOwnership.ts#L15)，数据库通并不能保证该列存在 | 保留存活检查，单独增加有超时的就绪检查和迁移核对。迁移落后时就绪返回 503 并给出缺失迁移名，迁移完成后恢复 200。新库和上一版数据库都跑升级测试 |
| 下次联调 | [请求客户端](../apps/web/src/lib/request.ts#L94)支持取消，未设置默认截止时间。[查询重试](../apps/web/src/lib/query-client.ts#L13)要等请求失败后才开始。实测曾同时超时，根因待定位 | 分别为普通查询、上传和任务提交定义超时。页面显示最后成功时间、重试入口和请求编号。对照请求延迟、进程重启、事件循环延迟、连接池和日志写入时间。提交结果未知时先查询任务，再决定是否重发 |
| 付费生成或真实发布前 | [助手确认单](../apps/server/src/modules/home/assistant/assistant-tool-confirm.service.ts#L101)已有乐观锁，认领后宕机或回写失败仍可能长期显示执行中 | 保存操作唯一标识、认领时间、业务任务 ID 和核对状态。在执行业务前、执行成功但未回写时各模拟一次中断。恢复后能查清结果，外部结果未知时禁止自动重复扣费或发布 |
| 批量采集前 | [采集完成](../apps/server/src/modules/intel/social/social-collect.service.ts#L159)后使用进程内事件触发[自动拆解](../apps/server/src/modules/home/automation/social-breakdown-dispatch.service.ts#L27)，中途退出可能漏派 | 随批次提交待派发记录，事务提交后入队，定时核对并补发。派发第 3 条时中断，恢复后整批每条都有唯一结果或可处理的失败原因 |
| 任务量增加前 | [视频任务概览](../apps/server/src/modules/video/overview/video-overview.service.ts#L133)混合截取运行中与近期结束任务，详情另查[队列实际状态](../apps/server/src/modules/video/studio/video-generation.service.ts#L430)。[通知跳转](../apps/web/src/features/task-center/task-center.ts#L21)将渲染通知统一导向脚本页 | 分开查询两类任务，统一运行状态判定。一个长任务之后完成 100 个短任务，长任务仍可见。镜头完成后点通知直达剪辑页，成片完成后直达预览 |

## 五、交付与产品完善

- **多人使用前补足身份和权限。** [应用根模块](../apps/server/src/app.module.ts#L46)注册了限流，业务代码中未见统一用户或 API Key 身份校验。[README 的接口说明](../README.md#L59)与[当前状态](../README.md#L233)表述不一致。明确用户和服务身份，按企业限制可见范围，审批、渲染、发布留操作记录。用两家企业和只读、审批两类角色验证隔离。若外层另有网关，先核对其实际覆盖范围。
- **缩小首屏加载范围。** [PageCache](../apps/web/src/app/PageCache.tsx#L7)静态引入页面，首包分析确认含 10 个页面模块与 Recharts。保留现有页签状态缓存，按路由延迟加载工作室、分析和知识页，打开概览抽屉时才加载图表。对比首次访问首页的下载量、可交互时间及切回页签后的草稿状态。
- **真实发布先接一个平台。** [发布配置](../apps/server/src/configs/env.config.ts#L86)目前只支持模拟发布。保留模拟标识和独立统计。先完成一个平台的授权、发布回执、失败核对和真实数据回流，再扩充平台。以同一成片重复提交不产生重复帖子、可从平台记录追到成片版本为验收条件。
- **明确当前视频技术路线。** [配置](../apps/server/src/configs/env.config.ts#L223)保留了旧渲染器，当前主流程使用 HappyWan 镜头和 FFmpeg 合成。建议在 README 和设置页分别列出实际生效、仅模拟及历史兼容能力，避免修改旧的 Remotion 配置后预期主链路生效。
- **补上跨模块验证。** 在现有单元测试和媒体测试之外，增加一条使用隔离数据库、Redis 与模拟外部服务的浏览器流程，覆盖双企业采集、审批、检索、改写、局部重做、剪辑恢复和模拟发布。将关键断言放在企业归属、采用的知识版本、用户手选的镜头和成片快照上。

## 建议排期

| 批次 | 可单独交付的成果 | 完成标准 |
| --- | --- | --- |
| 第一批 | 企业归属固定、历史数据核对报告、迁移就绪检查、手选素材保留 | 跨企业、旧库启动、局部重做三个场景可稳定回归 |
| 第二批 | 成片快照、剪辑草稿、确认单恢复与自动拆解补派 | 能恢复剪辑，旧成片可追溯，中断后不漏任务且不重复执行 |
| 第三批 | 实际引用及反向链接、检索排序、品牌模板、首屏按需加载 | 能从成片追到知识原版，能稳定复用品牌设置，并有优化前后性能数据 |
| 对外开放前 | 身份权限、操作审计、单平台真实发布接入 | 角色与企业隔离通过，模拟数据和真实数据分开，真实回执能对账 |

本次没有接入外部平台、执行付费生成或对真实业务数据进行故障注入。多企业交错审批、断进程恢复和局部重做等场景属于建议补充的验收用例，不能据此认定线上已经发生对应事故。

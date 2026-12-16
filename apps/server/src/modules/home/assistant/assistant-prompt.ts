/**
 * @file 首页助手提示词
 * @description 组织首页 Agent 的上下文、工具分级和生成前审核规则；知识库资料与对话历史的格式供创作助手提示词复用。agent 驱动另附工具与执行结果，约束回答、工具调用及页面跳转的结构化输出。
 */
import {
  APP_SECTION_LABELS,
  AppSection,
  ASSISTANT_MAX_ACTIONS,
  ASSISTANT_MAX_TOOL_STEPS,
  ASSISTANT_SCOPE_TOOLS,
  AssistantActionType,
  AssistantConversationScope,
  AssistantMessageRole,
  type AssistantToolCall,
  CandidateAuditVerdict,
  type Dashboard,
  EMPTY_CANDIDATE_AUDIT,
  EMPTY_SCORECARD_AUDIT,
  type KnowledgeSearchHit,
  SCORECARD_VERDICT_LABELS,
} from '@knowframe/shared'
import type { LlmToolDefinition } from '@integrations/llm/llm.port'
import { dateKeyIn } from '@utils/day-range.util'
import type { AssistantActionSnapshot } from '../dashboard/dashboard.service'
import { EMPTY_ASSISTANT_SNAPSHOT } from '../dashboard/dashboard.service'
import { ASSISTANT_HISTORY_MESSAGE_MAX_CHARS } from '../home.constants'

/** 功能页说明，帮助 Agent 判断该建议跳转到哪里 */
const SECTION_DESCRIPTIONS: Record<AppSection, string> = {
  [AppSection.INTEL]: '采集热点资讯与各社媒版位的爆款内容、维护行业采集配置、查看分版位用户画像',
  [AppSection.VIDEO_ANALYSIS]: '上传参考 / 竞品视频，由 Agent 拆解开场钩子、结构与节奏',
  [AppSection.VIDEO_STUDIO]: '依据知识库写脚本、按审核意见修改脚本、预览并发布成片',
  [AppSection.KNOWLEDGE]: '浏览与检索已入库的知识条目及其版本',
  [AppSection.KNOWLEDGE_APPROVALS]:
    '审批待入库的候选内容（采集资料、视频分析、用户画像、爆款规律），人工复核双审分歧项',
}

const CANDIDATE_AUDIT_LABELS: Record<CandidateAuditVerdict, string> = {
  [CandidateAuditVerdict.CONSENSUS_APPROVE]: '双审一致高分推荐通过',
  [CandidateAuditVerdict.CONSENSUS_REJECT]: '双审一致低分建议驳回',
  [CandidateAuditVerdict.CONFLICT]: '双审分歧 / Bot 评分异常（禁止发起审批，需人工复核）',
  [CandidateAuditVerdict.NORMAL_REVIEW]: '常规待人工审批',
}

const NAVIGATE_ITEM_PROPERTIES: Record<string, unknown> = {
  type: { type: 'string', enum: [AssistantActionType.NAVIGATE] },
  section: { type: 'string', enum: Object.values(AppSection) },
  label: { type: 'string' },
}

/**
 * agent 驱动每一步的输出：toolCalls 为本步要调用的工具（arguments 为 JSON 文本），为空时 reply 即最终回答；
 * 不允许再调用工具时 toolCalls 的 maxItems 为 0。满足 codex 严格结构化输出规则：所有对象禁止额外属性并列全 required。
 */
export function agentStepJsonSchema(
  allowTools: boolean,
  toolNames: readonly string[] = ASSISTANT_SCOPE_TOOLS[AssistantConversationScope.GLOBAL],
): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      reply: { type: 'string' },
      toolCalls: {
        type: 'array',
        ...(allowTools ? {} : { maxItems: 0 }),
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string', enum: [...toolNames] },
            arguments: { type: 'string' },
          },
          required: ['name', 'arguments'],
        },
      },
      actions: {
        type: 'array',
        maxItems: ASSISTANT_MAX_ACTIONS,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: NAVIGATE_ITEM_PROPERTIES,
          required: Object.keys(NAVIGATE_ITEM_PROPERTIES),
        },
      },
    },
    required: ['reply', 'toolCalls', 'actions'],
  }
}

export interface AssistantHistoryMessage {
  role: AssistantMessageRole
  content: string
}

export interface AssistantContextInput {
  /** 当前问题之前的对话，由旧到新；llm 驱动以对话消息传入时为空数组 */
  history: readonly AssistantHistoryMessage[]
  dashboard: Dashboard
  /** 可执行目标只读快照，默认为空快照 */
  snapshot?: AssistantActionSnapshot
  /** 检索失败时为 null */
  knowledge: readonly KnowledgeSearchHit[] | null
  /** 上一条回答中仍待用户确认的操作单 */
  pendingTickets?: readonly AssistantToolCall[]
  now: Date
  timeZone: string
}

/** agent 驱动中已执行的一步工具调用 */
export interface AgentStepTrace {
  step: number
  entries: ReadonlyArray<{ name: string; arguments: string; content: string }>
}

export function truncateText(text: string, max: number): string {
  const chars = Array.from(text)
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : text
}

function formatTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso))
}

const sectionTag = (section: AppSection): string => `［${APP_SECTION_LABELS[section]}］`

function describeDashboard(dashboard: Dashboard): string[] {
  const { timeZone } = dashboard
  const scorecard = dashboard.scorecardAudit ?? EMPTY_SCORECARD_AUDIT
  const candidate = dashboard.candidateAudit ?? EMPTY_CANDIDATE_AUDIT
  return [
    '### 核心数字',
    ...dashboard.metrics.map(
      item =>
        `- ${item.label}：${item.value}${item.hint ? `（${item.hint}）` : ''}${sectionTag(item.section)}`,
    ),
    '### Bot 评分健康度与入库双审统计',
    `- 已校验 Bot 评分表：共 ${scorecard.total} 张（合格 ${scorecard.pass}，需修改 ${scorecard.revise}，不合格 ${scorecard.fail}，硬规则逻辑异常 ${scorecard.anomaly}）`,
    `- 待审入库候选双审分布：共 ${candidate.pendingTotal} 条（双审一致推荐通过 ${candidate.consensusApprove}，双审一致建议驳回 ${candidate.consensusReject}，双审分歧/异常 ${candidate.conflict}，常规待审 ${candidate.normalReview}）`,
    '### 待处理事项',
    ...(dashboard.todos.length > 0
      ? dashboard.todos.map(item => `- ${item.label}${sectionTag(item.section)}`)
      : ['- 无']),
    '### 近 7 天趋势（日期 数量）',
    ...dashboard.trends.map(
      trend =>
        `- ${trend.label}${sectionTag(trend.section)}：${trend.points
          .map(point => `${point.date.slice(5)} ${point.value}`)
          .join('，')}`,
    ),
    '### 最近动态',
    ...(dashboard.activities.length > 0
      ? dashboard.activities.map(
          item =>
            `- ${formatTime(item.occurredAt, timeZone)} ${item.title}：${item.description}${sectionTag(item.section)}`,
        )
      : ['- 无']),
  ]
}

function describeSnapshot(snapshot: AssistantActionSnapshot): string[] {
  const lines: string[] = [
    '## 可执行上下文快照（工具参数中的 id 只能从这里或工具结果中选取，严禁编造）',
  ]

  lines.push('### 启用的行业采集配置')
  if (snapshot.topics.length === 0) {
    lines.push('- 暂无启用中的行业采集配置')
  } else {
    for (const topic of snapshot.topics) {
      const terms = [...topic.keywords, ...topic.hashtags].join('、') || '无'
      lines.push(
        `- topicId=${topic.id}｜名称：${topic.name}｜词与标签：${terms}｜版位：${topic.placements.join(',')}｜市场：${topic.market}｜语言：${topic.language ?? '不限'}`,
      )
    }
  }

  lines.push('### 可重新校验的异常/失败采集批次')
  if (snapshot.retryableCollections.length === 0) {
    lines.push('- 无')
  } else {
    for (const col of snapshot.retryableCollections) {
      lines.push(
        `- collectionId=${col.id}｜类型：${col.kind}｜关键词：${col.terms.join('、') || '无'}｜原因：${col.reason}`,
      )
    }
  }

  lines.push('### 待审批入库候选（Bot 评分 vs 入库评估双审对比）')
  if (snapshot.pendingCandidates.length === 0) {
    lines.push('- 暂无待审批候选')
  } else {
    for (const item of snapshot.pendingCandidates) {
      const botPart =
        item.botScore !== null && item.botVerdict !== null
          ? `Bot ${item.botScore} 分（${SCORECARD_VERDICT_LABELS[item.botVerdict]}）`
          : '无批次评分表'
      const agentPart =
        item.agentScore !== null && item.agentRecommendation !== null
          ? `评估 Agent ${item.agentScore} 分（${item.agentRecommendation}）`
          : '评估未完成'
      lines.push(
        `- candidateId=${item.id}｜标题：${item.title}｜来源：${item.source}｜双审判定：${CANDIDATE_AUDIT_LABELS[item.auditVerdict]}（${botPart} vs ${agentPart}；${item.auditReasons.join('；')}）`,
      )
    }
  }
  return lines
}

export function describeKnowledge(knowledge: readonly KnowledgeSearchHit[] | null): string[] {
  if (knowledge === null) return ['知识库检索暂时不可用，本次回答没有知识库资料。']
  if (knowledge.length === 0) return ['没有检索到相关条目。']
  return knowledge.flatMap((hit, index) => [
    `[K${index + 1}] ${hit.title}（条目 ${hit.entryId}，版本 v${hit.version}${hit.citation.sourceUrl ? `，来源 ${hit.citation.sourceUrl}` : ''}）`,
    hit.excerpt,
  ])
}

function describePendingTickets(tickets: readonly AssistantToolCall[]): string[] {
  if (tickets.length === 0) return []
  return [
    '',
    '## 上一轮回答中仍待用户确认的操作单（用户回复“取消”会全部取消；只有恰好一张且不是发布成片时，回复“确认执行”才会执行，否则需要用户点击卡片确认）',
    ...tickets.map(
      ticket =>
        `- ${ticket.title}（工具 ${ticket.toolName}，参数 ${JSON.stringify(ticket.args)}）${ticket.warning ? `｜风险提示：${ticket.warning}` : ''}`,
    ),
  ]
}

export function describeHistory(history: readonly AssistantHistoryMessage[]): string[] {
  if (history.length === 0) return []
  return [
    '',
    '## 对话历史（由旧到新）',
    ...history.map(
      message =>
        `${message.role === AssistantMessageRole.USER ? '用户' : '助手'}：${truncateText(
          message.content,
          ASSISTANT_HISTORY_MESSAGE_MAX_CHARS,
        )}`,
    ),
  ]
}

/** 系统说明与业务上下文；两种驱动共用，不含当前问题 */
export function buildAssistantContext(input: AssistantContextInput): string {
  const snapshot = input.snapshot ?? EMPTY_ASSISTANT_SNAPSHOT
  return [
    '你是 KnowFrame 的首页智能运营与双审监督助手。KnowFrame 把“情报采集 → 双审入库知识库 → 视频脚本生成与渲染 → 社媒发布”串成闭环。',
    '',
    `当前时间：${input.now.toISOString()}（用户时区 ${input.timeZone}，今天是 ${dateKeyIn(input.now, input.timeZone)}）。`,
    '',
    '工作准则与工具分级规则：',
    `- 你可以调用工具查询与操作业务数据，每次回答最多 ${ASSISTANT_MAX_TOOL_STEPS} 步工具调用（每步可同时调用多个工具），用完后必须直接回答。`,
    '- read（只读查询）：需要具体数据时先查询再回答，工具参数中的 id 只能取自快照或工具结果，严禁编造。',
    '- L1（低风险任务：重跑校验或总结、重新生成画像、重新评估候选、创建/改写脚本）：只有用户在本轮问题中明确要求执行时才调用，调用后会立即执行；用户只是咨询时，用文字给出建议即可。',
    '- L2（有外部副作用或高影响的操作：维护行业采集配置、发起热点资讯 / 爆款内容采集、修改发布文案、审批入库候选、渲染成片、发布成片）：同样只在用户明确要求时调用，调用后只会生成待确认单，不会执行。回答中要说明待确认的内容（如关键词、版位、新文案）与风险，提示用户点击卡片上的“确认执行”；只有本轮恰好一张待确认单且不是发布成片时，才可以提示用户也能回复“确认执行”。严禁声称已经执行。',
    '- 双审分歧 / Bot 评分异常或常规待审的候选，严禁发起审批，必须点明分歧原因并引导用户去 knowledge-approvals 页面人工复核。',
    '- 成片发布对外公开且不可撤回，只有用户明确要求发布某个成片时才调用发布工具。',
    '- 用户要求“生成视频”时，先用 create_video_script 创建脚本任务，说明脚本完成后会收到通知，视频还没有生成。申请渲染前用 get_video_generation 查详情，只有 productionReviewCurrent 为 true 时才调用 render_video_generation。否则引导用户到「生成视频」完成素材、剧本和运镜的 Bot 审核，按意见补充素材或改写脚本，修改后重新审核。不要承诺会自动生成渲染确认单。',
    '- 只依据下面的看板数据、快照、知识库资料、工具结果与对话历史回答；引用知识库资料时注明编号如 [K1]，不要编造数字、链接或 id。',
    '- 用简洁的中文纯文本回答，可以分行和使用“- ”列表，不要使用 Markdown 标题、表格或代码块。',
    '- 跳转按钮只会打开页面，不会执行任何操作：label 写清去哪个页面看什么，例如“打开视频生成页”“查看入库审批”；严禁使用“查看进度”“去渲染”“开始生成”等让用户误以为操作已经发起或会被执行的文字。',
    '- 可在 actions 中给出页面跳转建议（type = navigate，填 section 与 label），最多 ' +
      `${ASSISTANT_MAX_ACTIONS} 个。可跳转功能页：`,
    ...Object.values(AppSection).map(
      section => `  - ${section}：${APP_SECTION_LABELS[section]}，${SECTION_DESCRIPTIONS[section]}`,
    ),
    '',
    '## 首页看板数据',
    ...describeDashboard(input.dashboard),
    '',
    ...describeSnapshot(snapshot),
    '',
    '## 知识库检索结果（与问题最相关的条目）',
    ...describeKnowledge(input.knowledge),
    ...describePendingTickets(input.pendingTickets ?? []),
    ...describeHistory(input.history),
  ].join('\n')
}

function describeTools(tools: readonly LlmToolDefinition[]): string[] {
  return [
    '## 可调用的工具（toolCalls 中 name 为工具名，arguments 为符合参数 JSON Schema 的 JSON 文本）',
    ...tools.map(
      tool => `- ${tool.name}${tool.description}\n  参数：${JSON.stringify(tool.parameters)}`,
    ),
  ]
}

function describeSteps(steps: readonly AgentStepTrace[]): string[] {
  if (steps.length === 0) return []
  return [
    '',
    '## 本轮已执行的工具调用',
    ...steps.flatMap(step => [
      `【第 ${step.step} 步】`,
      ...step.entries.map(
        entry => `- 【工具结果】${entry.name} 参数：${entry.arguments}\n  结果：${entry.content}`,
      ),
    ]),
  ]
}

/** agent 驱动的一步：tools 为 null 表示工具调用已用完，必须直接回答 */
export function buildAgentStepPrompt(input: {
  context: string
  question: string
  tools: readonly LlmToolDefinition[] | null
  steps: readonly AgentStepTrace[]
}): string {
  return [
    input.context,
    '',
    ...(input.tools
      ? describeTools(input.tools)
      : ['## 工具调用已用完：toolCalls 必须为空数组，请直接根据已有结果回答']),
    ...describeSteps(input.steps),
    '',
    '## 用户的问题',
    input.question,
    '',
    '需要调用工具时在 toolCalls 中列出本步要调用的工具（reply 可为空字符串）；不再需要工具时 toolCalls 为空数组，并在 reply 中给出最终回答。',
    '只返回符合 JSON Schema 的结果，不要创建或修改任何文件。',
  ].join('\n')
}

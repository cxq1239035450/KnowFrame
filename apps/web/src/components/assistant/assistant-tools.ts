/**
 * @file 助手对话展示纯函数
 * @description 首页助手与创作助手共用：判断回答是否仍在进行、哪条回答可以重新回答、读取用户时区；把一条回答的工具调用分成只读 / L1 轨迹、L2 待确认单与草稿修改提案（预演失败、没有登记提案的调用留在轨迹中），生成调用状态标签、参数展示行，判断待确认单能否确认或取消、能否用文字回复“确认执行”确认（只有恰好一张且不是发布成片时，与后端一致）、是否仍在执行、是否在等待脚本写完后的系统跟进，以及回答来源的展示名称；规则与后端确认服务一致（已确认不能取消，已取消不能再执行，失败可再次确认）。
 */
import {
  ASSISTANT_SYSTEM_ENGINE_LABELS,
  type AssistantMessage,
  AssistantMessageRole,
  AssistantMessageStatus,
  type AssistantToolCall,
  AssistantToolCallStatus,
  AssistantToolName,
  AssistantToolTier,
  canConfirmTicketsByText,
  KnowledgeCandidateDecision,
} from '@knowframe/shared'

export interface ToolCallGroups {
  /** 只读与 L1 调用，折叠展示 */
  trace: AssistantToolCall[]
  /** L2 待确认单（含已确认、已取消、失败的历史单） */
  tickets: AssistantToolCall[]
  /** 已登记的修改提案（含已处理、已失效的），由调用方提供的卡片展示 */
  proposals: AssistantToolCall[]
}

export interface ToolStatusMeta {
  label: string
  color: string
}

export interface ToolArgRow {
  key: string
  label: string
  value: string
}

const STATUS_META: Record<AssistantToolCallStatus, ToolStatusMeta> = {
  [AssistantToolCallStatus.EXECUTED]: { label: '已执行', color: 'success' },
  [AssistantToolCallStatus.PENDING_CONFIRMATION]: { label: '待确认', color: 'warning' },
  [AssistantToolCallStatus.CONFIRMED]: { label: '已确认执行', color: 'success' },
  [AssistantToolCallStatus.CANCELLED]: { label: '已取消', color: 'default' },
  [AssistantToolCallStatus.FAILED]: { label: '失败', color: 'error' },
  [AssistantToolCallStatus.PROPOSED]: { label: '待处理', color: 'purple' },
  [AssistantToolCallStatus.APPLIED]: { label: '已应用', color: 'success' },
  [AssistantToolCallStatus.PARTIALLY_APPLIED]: { label: '部分应用', color: 'success' },
  [AssistantToolCallStatus.DISMISSED]: { label: '已放弃', color: 'default' },
  [AssistantToolCallStatus.SUPERSEDED]: { label: '已被新提案取代', color: 'default' },
}

const EXECUTING_META: ToolStatusMeta = { label: '执行中', color: 'processing' }

const ARG_LABELS: Record<string, string> = {
  id: '对象 id',
  renderId: '成片 id',
  collectionId: '采集批次',
  topicId: '行业配置',
  decision: '审批决定',
  note: '审批说明',
  placements: '投放位置',
  placement: '版位',
  caption: '发布文案',
  publishCopy: '发布文案',
  hashtags: 'Hashtag',
  keywords: '关键词',
  query: '检索词',
  market: '市场',
  language: '语言',
  outputLanguage: '输出语言',
  inputText: '选题要点',
  revisionNote: '修改意见',
  durationSec: '时长（秒）',
  aspectRatio: '画幅',
  target: '重跑对象',
  status: '状态',
  name: '名称',
  enabled: '启用',
}

const DECISION_LABELS: Record<string, string> = {
  [KnowledgeCandidateDecision.APPROVE]: '通过并入库',
  [KnowledgeCandidateDecision.REJECT]: '驳回',
}

const ARG_VALUE_MAX_CHARS = 120

/** 对话中创建或改写脚本后等待系统跟进的最长时间，覆盖长片写脚本的耗时 */
export const SCRIPT_FOLLOW_UP_WAIT_MS = 30 * 60_000

const SCRIPT_TOOLS = new Set<string>([
  AssistantToolName.CREATE_VIDEO_SCRIPT,
  AssistantToolName.REVISE_VIDEO_SCRIPT,
])

/** 浏览器所在的 IANA 时区，取不到时按 UTC */
export function getUserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/** 回答仍在排队或执行，需要继续轮询 */
export function isReplyPending(message: AssistantMessage): boolean {
  return message.status === AssistantMessageStatus.RUNNING && !message.interrupted
}

export function hasPendingReply(messages: readonly AssistantMessage[] | undefined): boolean {
  return messages?.some(isReplyPending) ?? false
}

/** 只有会话中最后一条失败或中断的回答可以重新回答，与后端规则一致 */
export function findRetryableReply(
  messages: readonly AssistantMessage[] | undefined,
): AssistantMessage | undefined {
  const last = messages?.[messages.length - 1]
  if (!last || last.role !== AssistantMessageRole.ASSISTANT) return undefined
  const stuck = last.status === AssistantMessageStatus.RUNNING && last.interrupted
  return last.status === AssistantMessageStatus.FAILED || stuck ? last : undefined
}

/** 预演失败的提案没有 proposal，留在轨迹中显示失败原因 */
const isProposalCard = (call: AssistantToolCall): boolean =>
  call.tier === AssistantToolTier.PROPOSAL && Boolean(call.proposal)

export function groupToolCalls(calls: readonly AssistantToolCall[]): ToolCallGroups {
  return {
    trace: calls.filter(call => call.tier !== AssistantToolTier.L2 && !isProposalCard(call)),
    tickets: calls.filter(call => call.tier === AssistantToolTier.L2),
    proposals: calls.filter(isProposalCard),
  }
}

/** 提案仍等待用户处理 */
export function isOpenProposal(call: AssistantToolCall): boolean {
  return isProposalCard(call) && call.status === AssistantToolCallStatus.PROPOSED
}

/** 已认领但尚未写回结果的确认单（executedAt 为空）显示为执行中 */
export function toolStatusMeta(call: AssistantToolCall): ToolStatusMeta {
  if (call.status === AssistantToolCallStatus.CONFIRMED && call.executedAt === null) {
    return EXECUTING_META
  }
  return STATUS_META[call.status]
}

export function canConfirmTicket(call: AssistantToolCall): boolean {
  return (
    call.tier === AssistantToolTier.L2 &&
    (call.status === AssistantToolCallStatus.PENDING_CONFIRMATION ||
      call.status === AssistantToolCallStatus.FAILED)
  )
}

export function isPendingTicket(call: AssistantToolCall): boolean {
  return (
    call.tier === AssistantToolTier.L2 &&
    call.status === AssistantToolCallStatus.PENDING_CONFIRMATION
  )
}

/** 已确认但结果尚未写回（另一个请求正在执行）时需要继续轮询 */
export function hasExecutingTicket(messages: readonly AssistantMessage[] | undefined): boolean {
  return (
    messages?.some(message =>
      message.toolCalls.some(
        call => call.status === AssistantToolCallStatus.CONFIRMED && call.executedAt === null,
      ),
    ) ?? false
  )
}

/** 会话最后一条回答带有待确认单时，用户下一句“确认执行”会被当作确认指令 */
export function hasPendingTickets(messages: readonly AssistantMessage[] | undefined): boolean {
  const last = messages?.[messages.length - 1]
  return last?.toolCalls.some(isPendingTicket) ?? false
}

/** 这条回答的待确认单能否用文字回复“确认执行”确认 */
export function isTextConfirmable(message: AssistantMessage | undefined): boolean {
  return canConfirmTicketsByText(message?.toolCalls.filter(isPendingTicket) ?? [])
}

/**
 * 会话最后一条是刚创建或改写脚本的回答时，系统会在脚本写完后追加渲染待确认单，需要继续轮询；
 * 跟进消息出现、用户继续提问或超过等待时间后停止。
 */
export function isAwaitingScriptFollowUp(
  messages: readonly AssistantMessage[] | undefined,
  now: number = Date.now(),
): boolean {
  const last = messages?.[messages.length - 1]
  if (last?.role !== AssistantMessageRole.ASSISTANT) return false
  if (last.status !== AssistantMessageStatus.COMPLETED) return false
  return last.toolCalls.some(
    call =>
      SCRIPT_TOOLS.has(call.toolName) &&
      call.status === AssistantToolCallStatus.EXECUTED &&
      call.executedAt !== null &&
      now - Date.parse(call.executedAt) < SCRIPT_FOLLOW_UP_WAIT_MS,
  )
}

/** 回答下方展示的来源：系统直接写入的回答显示中文名称，其余显示模型引擎 */
export function engineLabel(engine: string | null): string | null {
  if (!engine) return null
  return Object.hasOwn(ASSISTANT_SYSTEM_ENGINE_LABELS, engine)
    ? ASSISTANT_SYSTEM_ENGINE_LABELS[engine as keyof typeof ASSISTANT_SYSTEM_ENGINE_LABELS]
    : engine
}

export function formatToolArgValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (key === 'decision' && typeof value === 'string') return DECISION_LABELS[value] ?? value
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (Array.isArray(value)) return value.map(item => formatToolArgValue('', item)).join('、')
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return text.length > ARG_VALUE_MAX_CHARS ? `${text.slice(0, ARG_VALUE_MAX_CHARS)}…` : text
}

export function describeToolArgs(args: Readonly<Record<string, unknown>>): ToolArgRow[] {
  return Object.entries(args)
    .filter(([, value]) => value !== undefined && !(Array.isArray(value) && value.length === 0))
    .map(([key, value]) => ({
      key,
      label: ARG_LABELS[key] ?? key,
      value: formatToolArgValue(key, value),
    }))
}

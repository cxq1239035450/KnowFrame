/**
 * @file 首页对话工具轨迹展示纯函数
 * @description 把一条回答的工具调用分成只读 / L1 轨迹与 L2 待确认单，生成调用状态标签、参数展示行，判断待确认单能否确认或取消、是否仍在执行；规则与后端确认服务一致（已确认不能取消，已取消不能再执行，失败可再次确认）。
 */
import {
  type AssistantMessage,
  type AssistantToolCall,
  AssistantToolCallStatus,
  AssistantToolTier,
  KnowledgeCandidateDecision,
} from '@knowframe/shared'

export interface ToolCallGroups {
  /** 只读与 L1 调用，折叠展示 */
  trace: AssistantToolCall[]
  /** L2 待确认单（含已确认、已取消、失败的历史单） */
  tickets: AssistantToolCall[]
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

export function groupToolCalls(calls: readonly AssistantToolCall[]): ToolCallGroups {
  return {
    trace: calls.filter(call => call.tier !== AssistantToolTier.L2),
    tickets: calls.filter(call => call.tier === AssistantToolTier.L2),
  }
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

/**
 * @file 首页助手 mock 工具规划
 * @description 供 agent 与 llm 的 mock 适配器共用的确定性工具选择（纯函数）：第一步按问题中的关键词选择只读查询，之后按明确的动作词选择写操作（涉及具体对象时取问题中的第一个 uuid）；只选择本轮提供且之前没有调用过的工具。同一输入得到同一输出，用于本地开发与测试。
 */
import { AssistantToolName } from '@knowframe/shared'

const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

export interface MockPlannedToolCall {
  name: AssistantToolName
  args: Record<string, unknown>
}

export interface MockToolPlanInput {
  question: string
  /** 已经完成的工具调用步数 */
  completedSteps: number
  /** 本轮可调用的工具 */
  available: ReadonlySet<string>
  /** 之前已调用过的工具 */
  called: ReadonlySet<string>
}

/** 只读查询：按关键词命中，可同时命中多个 */
function planReads(question: string): MockPlannedToolCall[] {
  const text = question.toLowerCase()
  const calls: MockPlannedToolCall[] = []
  if (/爆款|shorts|reels|tiktok|社媒内容/.test(text)) {
    calls.push({
      name: AssistantToolName.LIST_SOCIAL_VIDEOS,
      args: {
        sort: /播放|最高|最多|热门/.test(text) ? 'views' : 'recent',
        pageSize: 3,
        ...(text.includes('shorts') ? { placement: 'youtube-shorts' } : {}),
      },
    })
  }
  if (/候选|待审|审批|入库/.test(text) && !UUID_PATTERN.test(text)) {
    calls.push({
      name: AssistantToolName.LIST_KNOWLEDGE_CANDIDATES,
      args: { status: 'pending', pageSize: 10 },
    })
  }
  if (/采集配置|行业配置/.test(text)) {
    calls.push({ name: AssistantToolName.LIST_INTEL_TOPICS, args: { pageSize: 10 } })
  }
  if (/生成任务|脚本任务|视频任务/.test(text) && !UUID_PATTERN.test(text)) {
    calls.push({ name: AssistantToolName.LIST_VIDEO_GENERATIONS, args: { pageSize: 5 } })
  }
  if (/发布数据|播放量汇总|互动率/.test(text)) {
    calls.push({ name: AssistantToolName.GET_PUBLICATION_STATS, args: { pageSize: 5 } })
  }
  if (/知识库|检索/.test(text)) {
    calls.push({
      name: AssistantToolName.SEARCH_KNOWLEDGE,
      args: { query: Array.from(question).slice(0, 200).join(''), topK: 3 },
    })
  }
  return calls
}

/** 写操作：需要明确的动作词，涉及具体对象时取消息中的第一个 uuid */
function planWrites(question: string): MockPlannedToolCall[] {
  const text = question.toLowerCase()
  const id = UUID_PATTERN.exec(text)?.[0]
  const calls: MockPlannedToolCall[] = []
  if (/(创建|新建|写|建|生成)[^，。,.]{0,12}脚本/.test(text)) {
    const duration = /(\d{1,2})\s*(s|秒)/.exec(text)?.[1]
    calls.push({
      name: AssistantToolName.CREATE_VIDEO_SCRIPT,
      args: {
        inputText: Array.from(question).slice(0, 500).join(''),
        ...(duration ? { durationSec: Math.min(30, Math.max(5, Number(duration))) } : {}),
        ...(text.includes('shorts') ? { placement: 'youtube-shorts' } : {}),
      },
    })
  }
  if (id && /渲染/.test(text)) {
    calls.push({ name: AssistantToolName.RENDER_VIDEO_GENERATION, args: { id } })
  }
  if (id && /(通过|驳回)/.test(text) && /候选|入库/.test(text)) {
    calls.push({
      name: AssistantToolName.DECIDE_KNOWLEDGE_CANDIDATE,
      args: { id, decision: text.includes('驳回') ? 'reject' : 'approve' },
    })
  }
  return calls
}

/** 返回本步要调用的工具；为空表示应直接给出最终回答 */
export function planMockToolCalls(input: MockToolPlanInput): MockPlannedToolCall[] {
  const pick = (planned: MockPlannedToolCall[]): MockPlannedToolCall[] =>
    planned.filter(call => input.available.has(call.name) && !input.called.has(call.name))
  const reads = input.completedSteps === 0 ? pick(planReads(input.question)) : []
  return reads.length > 0 ? reads : pick(planWrites(input.question))
}

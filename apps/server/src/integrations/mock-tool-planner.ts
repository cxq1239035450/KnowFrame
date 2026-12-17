/**
 * @file 首页助手 mock 工具规划
 * @description 供 agent 与 llm 的 mock 适配器共用的确定性工具选择（纯函数）：第一步按问题中的关键词选择只读查询（创作助手会话中按镜头、图片、审核、生成预估等关键词选择视频草稿只读工具，“第 N 镜”作为镜头编号），之后按明确的动作词选择写操作（涉及具体对象时取问题中的第一个 uuid；创作助手会话中“第 N 镜字幕改成…”“标题改成…”“第 N 镜配图 R2”“把第 N 镜移到第 M 镜”“删除第 N 镜”合成一份草稿修改提案；新建脚本会话中提到“方向”“创意”时提出两个固定的创意方向，否则把整句问题写为文案并按“N 秒”与平台关键词填写时长和投放位置）；只选择本轮提供且之前没有调用过的工具。同一输入得到同一输出，用于本地开发与测试。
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
  return calls.concat(planDraftReads(text))
}

/** 创作助手的视频草稿只读工具，只在会话提供这些工具时生效 */
function planDraftReads(text: string): MockPlannedToolCall[] {
  const shot = /第\s*(\d{1,2})\s*镜/.exec(text)?.[1]
  const calls: MockPlannedToolCall[] = []
  if (shot || /分镜|镜头|脚本|字幕|提示词/.test(text)) {
    calls.push({
      name: AssistantToolName.GET_VIDEO_DRAFT,
      args: shot ? { shotNumbers: [Number(shot)] } : {},
    })
  }
  if (/图/.test(text)) calls.push({ name: AssistantToolName.LIST_VIDEO_IMAGES, args: {} })
  if (/审核|扣分|评分/.test(text)) {
    calls.push({ name: AssistantToolName.GET_PRODUCTION_REVIEW, args: {} })
  }
  if (/素材需求|实拍/.test(text)) {
    calls.push({ name: AssistantToolName.LIST_MATERIAL_NEEDS, args: {} })
  }
  if (/三视图/.test(text)) calls.push({ name: AssistantToolName.GET_PRODUCT_VIEWS, args: {} })
  if (/多少秒|预估|计费|费用/.test(text)) {
    calls.push({ name: AssistantToolName.PREVIEW_CLIP_PLAN, args: {} })
  }
  return calls
}

/** 创作助手的草稿修改：从明确的修改说法中提取修改项，合成一份提案 */
function planDraftPatch(question: string): MockPlannedToolCall[] {
  const ops: Array<Record<string, unknown>> = []
  const quoted = String.raw`[“"']?([^“”"'，。,.\n]+)[”"']?`
  const field = new RegExp(String.raw`第\s*(\d{1,2})\s*镜的?(字幕|画面)改(?:成|为)` + quoted).exec(
    question,
  )
  if (field) {
    ops.push({
      op: 'shot.update',
      shot: Number(field[1]),
      [field[2] === '字幕' ? 'caption' : 'visual']: field[3]!.trim(),
    })
  }
  const title = new RegExp(String.raw`标题改(?:成|为)` + quoted).exec(question)
  if (title) ops.push({ op: 'script.update', title: title[1]!.trim() })
  const bind = /第\s*(\d{1,2})\s*镜(?:配图|绑定|换成|用)\s*@?([RrMm]\d{1,3})/.exec(question)
  if (bind) ops.push({ op: 'shot.bindImage', shot: Number(bind[1]), image: bind[2]!.toUpperCase() })
  const move = /把第\s*(\d{1,2})\s*镜移到第\s*(\d{1,2})/.exec(question)
  if (move) ops.push({ op: 'shot.move', shot: Number(move[1]), to: Number(move[2]) })
  const remove = /(?:删除|删掉|去掉)第\s*(\d{1,2})\s*镜/.exec(question)
  if (remove) ops.push({ op: 'shot.remove', shot: Number(remove[1]) })
  if (!ops.length) return []
  return [
    {
      name: AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH,
      args: { rationale: '按你的要求修改草稿', ops },
    },
  ]
}

const MOCK_DIRECTIONS = [
  {
    id: 'D1',
    title: '痛点开场',
    hook: '开头直接展示用户最常遇到的问题',
    structure: ['展示痛点', '产品登场解决问题', '结果对比与行动引导'],
    sellingPoints: ['解决痛点'],
    shotCount: 3,
  },
  {
    id: 'D2',
    title: '产品特写',
    hook: '开头用产品细节特写吸引注意',
    structure: ['细节特写', '使用场景', '行动引导'],
    sellingPoints: ['外观细节', '使用场景'],
    shotCount: 3,
  },
]

const MOCK_PLACEMENTS: ReadonlyArray<[RegExp, string]> = [
  [/shorts/, 'youtube-shorts'],
  [/reels/, 'instagram-reels'],
  [/tiktok|抖音/, 'tiktok-feed'],
]

/** 新建脚本会话：提到方向或创意时提出创意方向，否则把这句话整理进要点 */
function planVideoBrief(question: string): MockPlannedToolCall[] {
  if (/方向|创意/.test(question)) {
    return [
      {
        name: AssistantToolName.PROPOSE_CREATIVE_DIRECTIONS,
        args: { rationale: '按已整理的要点给出两个差异明显的方向', directions: MOCK_DIRECTIONS },
      },
    ]
  }
  const text = question.toLowerCase()
  const duration = /(\d{1,4})\s*(s|秒)/.exec(text)?.[1]
  const placement = MOCK_PLACEMENTS.find(([pattern]) => pattern.test(text))?.[1]
  return [
    {
      name: AssistantToolName.PROPOSE_VIDEO_BRIEF,
      args: {
        rationale: '整理用户刚才提供的信息',
        set: {
          inputText: Array.from(question).slice(0, 2000).join(''),
          ...(duration ? { durationSec: Math.min(1800, Math.max(2, Number(duration))) } : {}),
          ...(placement ? { placement } : {}),
        },
      },
    },
  ]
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
  return calls.concat(planDraftPatch(question), planVideoBrief(question))
}

/** 返回本步要调用的工具；为空表示应直接给出最终回答 */
export function planMockToolCalls(input: MockToolPlanInput): MockPlannedToolCall[] {
  const pick = (planned: MockPlannedToolCall[]): MockPlannedToolCall[] =>
    planned.filter(call => input.available.has(call.name) && !input.called.has(call.name))
  const reads = input.completedSteps === 0 ? pick(planReads(input.question)) : []
  return reads.length > 0 ? reads : pick(planWrites(input.question))
}

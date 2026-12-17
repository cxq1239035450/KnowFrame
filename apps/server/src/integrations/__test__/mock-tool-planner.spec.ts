/**
 * @file 首页助手 mock 工具规划测试
 * @description 验证创作助手会话中按问题关键词选择视频草稿只读工具（“第 N 镜”作为镜头编号）、读完草稿后把明确的修改说法合成一份修改提案，新建脚本会话中把问题整理为要点（文案、时长、投放位置）或在提到方向、创意时提出两个固定的创意方向，以及只在会话提供这些工具时生效。
 */
import { ASSISTANT_SCOPE_TOOLS, AssistantConversationScope } from '@knowframe/shared'
import { planMockToolCalls } from '../mock-tool-planner'

const plan = (question: string, scope: AssistantConversationScope) =>
  planMockToolCalls({
    question,
    completedSteps: 0,
    available: new Set<string>(ASSISTANT_SCOPE_TOOLS[scope]),
    called: new Set(),
  })

describe('planMockToolCalls：创作助手', () => {
  it('“第 3 镜用了哪张图”读取第 3 镜草稿与图片列表', () => {
    expect(plan('第 3 镜用了哪张图？', AssistantConversationScope.VIDEO_GENERATION)).toEqual([
      { name: 'get_video_draft', args: { shotNumbers: [3] } },
      { name: 'list_video_images', args: {} },
    ])
  })

  it('审核与生成预估分别读取审核结果与生成计划', () => {
    const scope = AssistantConversationScope.VIDEO_GENERATION
    expect(plan('审核扣分主要在哪里？', scope).map(call => call.name)).toEqual([
      'get_production_review',
    ])
    expect(plan('按现在的草稿生成镜头，要新生成多少秒？', scope).map(call => call.name)).toEqual([
      'get_video_draft',
      'preview_clip_plan',
    ])
  })

  it('先读草稿，再把明确的修改说法合成一份提案', () => {
    const scope = AssistantConversationScope.VIDEO_GENERATION
    const question = '把第 2 镜字幕改成“Built to last”，删除第 3 镜，第1镜配图 r2'
    expect(plan(question, scope).map(call => call.name)).toEqual([
      'get_video_draft',
      'list_video_images',
    ])
    const next = planMockToolCalls({
      question,
      completedSteps: 1,
      available: new Set<string>(ASSISTANT_SCOPE_TOOLS[scope]),
      called: new Set(['get_video_draft', 'list_video_images']),
    })
    expect(next).toEqual([
      {
        name: 'propose_video_draft_patch',
        args: {
          rationale: '按你的要求修改草稿',
          ops: [
            { op: 'shot.update', shot: 2, caption: 'Built to last' },
            { op: 'shot.bindImage', shot: 1, image: 'R2' },
            { op: 'shot.remove', shot: 3 },
          ],
        },
      },
    ])
    expect(plan('标题改成 新品上市', AssistantConversationScope.GLOBAL)).toEqual([])
  })

  it('首页会话不提供草稿工具，不会选中', () => {
    expect(plan('第 3 镜用了哪张图？', AssistantConversationScope.GLOBAL)).toEqual([])
  })
})

describe('planMockToolCalls：新建脚本', () => {
  const scope = AssistantConversationScope.VIDEO_BRIEF

  it('把问题整理为要点：文案取整句，按“N 秒”与平台关键词填写时长和投放位置', () => {
    const question = '宠物饮水机，静音设计，做个 15 秒的 reels'
    // 平台关键词在首轮会先命中社媒视频只读工具，要点提案出现在读完之后的一轮
    expect(plan(question, scope).map(call => call.name)).toEqual(['list_social_videos'])
    const afterReads = planMockToolCalls({
      question,
      completedSteps: 1,
      available: new Set<string>(ASSISTANT_SCOPE_TOOLS[scope]),
      called: new Set(['list_social_videos']),
    })
    expect(afterReads).toEqual([
      {
        name: 'propose_video_brief',
        args: {
          rationale: '整理用户刚才提供的信息',
          set: {
            inputText: '宠物饮水机，静音设计，做个 15 秒的 reels',
            durationSec: 15,
            placement: 'instagram-reels',
          },
        },
      },
    ])
  })

  it('提到方向或创意时提出两个创意方向', () => {
    const [call] = plan('给我几个创意方向', scope)
    expect(call?.name).toBe('propose_creative_directions')
    expect((call?.args.directions as Array<{ id: string }>).map(item => item.id)).toEqual([
      'D1',
      'D2',
    ])
  })

  it('其他会话不提供这些工具时不选择', () => {
    expect(plan('给我几个创意方向', AssistantConversationScope.GLOBAL)).toEqual([])
    expect(
      plan('宠物饮水机 15 秒', AssistantConversationScope.VIDEO_GENERATION).map(call => call.name),
    ).not.toContain('propose_video_brief')
  })
})

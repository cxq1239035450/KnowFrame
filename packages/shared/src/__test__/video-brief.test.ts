/**
 * @file 脚本要点 schema 与纯函数测试
 * @description 校验要点状态与工具入参的合法与非法样例、提案合并（记录来源、自由创作清除外贸字段）、创建前缺少的内容、创意要点组成，以及转换为新建生成任务请求后的校验与作用范围工具划分。
 */
import { describe, expect, it } from 'vitest'
import { ASSISTANT_SCOPE_TOOLS } from '../constants/home.constants'
import { VIDEO_MAX_CREATIVE_BRIEF } from '../constants/video-brief.constants'
import { AssistantConversationScope, AssistantToolName } from '../enums/assistant.enum'
import {
  ConvertAssistantConversationScopeRequestSchema,
  EMPTY_VIDEO_BRIEF_STATE,
  ProposeCreativeDirectionsToolArgsSchema,
  ProposeVideoBriefToolArgsSchema,
  type VideoBriefState,
  VideoBriefStateSchema,
  type VideoCreativeDirection,
} from '../schemas/video-brief.schema'
import { CreateVideoGenerationRequestSchema } from '../schemas/video-studio.schema'
import {
  applyVideoBriefPatch,
  composeCreativeBrief,
  findMissingVideoBriefItems,
  validateVideoBrief,
} from '../video-brief'

const direction = (id: string): VideoCreativeDirection => ({
  id,
  title: '工厂实拍',
  hook: '一秒看清产线',
  structure: ['产线全景', '细节特写'],
  sellingPoints: ['交期稳定'],
  shotCount: 5,
})

const state = (patch: Partial<VideoBriefState> = {}): VideoBriefState => ({
  ...EMPTY_VIDEO_BRIEF_STATE,
  ...patch,
})

describe('VideoBriefStateSchema', () => {
  it('接受空要点与完整要点', () => {
    expect(VideoBriefStateSchema.parse(EMPTY_VIDEO_BRIEF_STATE)).toEqual(EMPTY_VIDEO_BRIEF_STATE)
    const full = state({
      fields: { inputText: '螺栓', durationSec: 30, contentTemplate: 'free' },
      sources: { inputText: 'user', durationSec: 'chat' },
      directions: [direction('D1'), direction('D2')],
      selectedDirectionId: 'D1',
      hasImage: true,
    })
    expect(VideoBriefStateSchema.parse(full)).toEqual(full)
  })

  it('拒绝未知来源、超长时长与错误的方向编号', () => {
    expect(
      VideoBriefStateSchema.safeParse(state({ sources: { inputText: 'agent' as never } })).success,
    ).toBe(false)
    expect(VideoBriefStateSchema.safeParse(state({ fields: { durationSec: 9999 } })).success).toBe(
      false,
    )
    expect(VideoBriefStateSchema.safeParse(state({ selectedDirectionId: 'X1' })).success).toBe(
      false,
    )
  })
})

describe('工具入参', () => {
  it('要点提案需要理由，创意方向需要 2～3 个', () => {
    expect(
      ProposeVideoBriefToolArgsSchema.safeParse({ set: { durationSec: 15 }, rationale: '用户要求' })
        .success,
    ).toBe(true)
    expect(
      ProposeVideoBriefToolArgsSchema.safeParse({ set: { durationSec: 15 }, rationale: '' })
        .success,
    ).toBe(false)
    expect(
      ProposeCreativeDirectionsToolArgsSchema.safeParse({
        directions: [direction('D1')],
        rationale: '爆款规律',
      }).success,
    ).toBe(false)
    expect(
      ProposeCreativeDirectionsToolArgsSchema.safeParse({
        directions: [direction('D1'), direction('D2')],
        rationale: '爆款规律',
      }).success,
    ).toBe(true)
  })

  it('会话只能转为视频生成任务会话', () => {
    const scopeId = '11111111-1111-4111-8111-111111111111'
    expect(
      ConvertAssistantConversationScopeRequestSchema.safeParse({
        scope: 'video_generation',
        scopeId,
      }).success,
    ).toBe(true)
    expect(
      ConvertAssistantConversationScopeRequestSchema.safeParse({ scope: 'global', scopeId })
        .success,
    ).toBe(false)
  })

  it('新建脚本会话只提供要点工具与少量只读工具', () => {
    const tools = ASSISTANT_SCOPE_TOOLS[AssistantConversationScope.VIDEO_BRIEF]
    expect(tools).toContain(AssistantToolName.PROPOSE_VIDEO_BRIEF)
    expect(tools).not.toContain(AssistantToolName.CREATE_VIDEO_SCRIPT)
    expect(ASSISTANT_SCOPE_TOOLS[AssistantConversationScope.GLOBAL]).not.toContain(
      AssistantToolName.PROPOSE_VIDEO_BRIEF,
    )
  })
})

describe('applyVideoBriefPatch', () => {
  it('只记录真正变化的字段及其来源', () => {
    const base = state({ fields: { durationSec: 30 }, sources: { durationSec: 'user' } })
    const { state: next, changed } = applyVideoBriefPatch(base, {
      durationSec: 30,
      placement: 'tiktok-feed',
    })
    expect(changed).toEqual(['placement'])
    expect(next.sources).toEqual({ durationSec: 'user', placement: 'chat' })
  })

  it('改为自由创作时清除外贸字段', () => {
    const base = state({
      fields: {
        contentTemplate: 'trade_product',
        presetId: 'product_overview',
        targetBuyer: '批发商',
      },
      sources: { presetId: 'chat', targetBuyer: 'user' },
    })
    const { state: next, changed } = applyVideoBriefPatch(base, { contentTemplate: 'free' }, 'user')
    expect(next.fields).toEqual({ contentTemplate: 'free' })
    expect(next.sources).toEqual({ contentTemplate: 'user' })
    expect(changed).toEqual(['contentTemplate', 'presetId', 'targetBuyer'])
  })

  it('自由创作时同一次提案新加的外贸字段被丢弃且不算修改，原有字段被清除只记录一次', () => {
    const base = state({
      fields: { contentTemplate: 'free', targetBuyer: '批发商' },
      sources: { targetBuyer: 'user' },
    })
    const { state: next, changed } = applyVideoBriefPatch(base, {
      presetId: 'product_overview',
      targetBuyer: '零售商',
      durationSec: 15,
    })
    expect(next.fields).toEqual({ contentTemplate: 'free', durationSec: 15 })
    expect(next.sources).toEqual({ durationSec: 'chat' })
    expect(changed).toEqual(['targetBuyer', 'durationSec'])
  })
})

describe('创建前检查', () => {
  it('列出缺少的内容', () => {
    expect(findMissingVideoBriefItems(EMPTY_VIDEO_BRIEF_STATE)).toEqual([
      '文案或产品原图至少提供一项',
    ])
    expect(
      findMissingVideoBriefItems(
        state({
          hasImage: true,
          fields: { clipGuideMode: 'first_frame', contentTemplate: 'trade_product' },
        }),
      ),
    ).toEqual(['首帧模式需要上传首帧图', '外贸产品需要选择外贸预设'])
  })

  it('创意要点由选定方向与补充要求组成并截断', () => {
    expect(composeCreativeBrief(EMPTY_VIDEO_BRIEF_STATE)).toBeUndefined()
    const brief = composeCreativeBrief(
      state({
        directions: [direction('D1')],
        selectedDirectionId: 'D1',
        fields: { creativeBrief: '突出交期' },
      }),
    )
    expect(brief).toContain('创意方向：工厂实拍')
    expect(brief).toContain('补充要求：突出交期')
    expect(
      composeCreativeBrief(
        state({ fields: { creativeBrief: 'x'.repeat(VIDEO_MAX_CREATIVE_BRIEF) } }),
      )?.length,
    ).toBe(VIDEO_MAX_CREATIVE_BRIEF)
  })

  it('转换为新建请求并沿用默认值', () => {
    const result = validateVideoBrief(
      state({ fields: { inputText: '螺栓工厂', creativeBrief: '突出交期' } }),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.request.inputText).toBe('螺栓工厂')
    expect(result.request.creativeBrief).toBe('补充要求：突出交期')
    expect(result.request.durationSec).toBe(
      CreateVideoGenerationRequestSchema.parse({}).durationSec,
    )
  })

  it('外贸字段缺少预设时返回校验原因', () => {
    const result = validateVideoBrief(
      state({ fields: { inputText: '螺栓', targetBuyer: '批发商' } }),
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.issues.join()).toContain('外贸选项需要先选择外贸预设')
  })
})

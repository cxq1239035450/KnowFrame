/**
 * @file 对话创建脚本展示规则测试
 * @description 覆盖要点分组、取值展示与来源标签、卡片修改、缺项高亮、带入表单、创建请求组装与浏览器记忆。
 */
import {
  EMPTY_VIDEO_BRIEF_STATE,
  findMissingVideoBriefItems,
  findVideoTradePreset,
  validateVideoBrief,
  VIDEO_DEFAULT_DURATION_SEC,
  VideoBriefFieldsSchema,
  type VideoBriefState,
  VideoClipGuideMode,
  VideoContentDirection,
  VideoContentTemplate,
  VideoTradePresetId,
} from '@knowframe/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { INITIAL_GENERATION_VALUES } from './generation-form'
import { getPlacementDefaults } from './publish-options'
import { getTradePresetDefaults } from './trade-preset-form'
import {
  BRIEF_FIELD_GROUPS,
  briefSourceMeta,
  briefToFormDraft,
  buildBriefFormData,
  describeBriefField,
  loadBriefConversationId,
  loadCreateMode,
  missingBriefFields,
  saveBriefConversationId,
  saveCreateMode,
  setBriefField,
  toggleBriefDirection,
  visibleBriefGroups,
} from './video-brief-view'

const lookups = {
  topicName: (id: string) => (id === TOPIC ? '水处理' : undefined),
  characterName: (id: string) => (id === CHARACTER ? '小李' : undefined),
}
const TOPIC = '00000000-0000-4000-8000-0000000000a1'
const CHARACTER = '00000000-0000-4000-8000-0000000000b1'
const ENTERPRISE = '00000000-0000-4000-8000-000000000001'

const brief = (patch: Partial<VideoBriefState> = {}): VideoBriefState => ({
  ...EMPTY_VIDEO_BRIEF_STATE,
  ...patch,
})

const DIRECTION = {
  id: 'D1',
  title: '开箱对比',
  hook: '一秒看清差别',
  structure: ['痛点', '演示'],
  sellingPoints: ['耐腐蚀'],
  shotCount: 5,
}

function storage(): Storage {
  const data = new Map<string, string>()
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: key => void data.delete(key),
    clear: () => data.clear(),
    key: index => [...data.keys()][index] ?? null,
    get length() {
      return data.size
    },
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('要点分组', () => {
  it('每个要点字段恰好出现在一个分组中', () => {
    const keys = BRIEF_FIELD_GROUPS.flatMap(group => group.fields)
    expect(new Set(keys).size).toBe(keys.length)
    expect([...keys].sort()).toEqual(Object.keys(VideoBriefFieldsSchema.shape).sort())
  })

  it('只有外贸产品显示外贸分组，未指定模板时按是否有预设判断', () => {
    const titles = (fields: VideoBriefState['fields']): string[] =>
      visibleBriefGroups(fields).map(group => group.title)
    expect(titles({})).not.toContain('外贸')
    expect(titles({ contentTemplate: VideoContentTemplate.TRADE_PRODUCT })).toContain('外贸')
    expect(titles({ presetId: VideoTradePresetId.PRODUCT_OVERVIEW })).toContain('外贸')
  })
})

describe('取值展示与来源', () => {
  it('未填写的字段显示创建将使用的默认值', () => {
    expect(describeBriefField({}, 'durationSec', lookups)).toEqual({
      text: `${VIDEO_DEFAULT_DURATION_SEC} 秒`,
      unset: true,
    })
    expect(describeBriefField({}, 'clipAudio', lookups).text).toBe('有声')
    expect(describeBriefField({ clipAudio: false }, 'clipAudio', lookups).text).toBe('静音')
    expect(describeBriefField({}, 'captionsEnabled', lookups).text).toBe('有字幕')
    expect(describeBriefField({}, 'topicId', lookups).text).toBe('未指定')
  })

  it('行业、角色与下拉字段显示中文名称', () => {
    const fields = {
      topicId: TOPIC,
      characterIds: [CHARACTER, '00000000-0000-4000-8000-0000000000b2'],
      clipGuideMode: VideoClipGuideMode.FIRST_FRAME,
    }
    expect(describeBriefField(fields, 'topicId', lookups).text).toBe('水处理')
    expect(describeBriefField(fields, 'characterIds', lookups).text).toBe('小李、不可用的角色')
    expect(describeBriefField(fields, 'clipGuideMode', lookups)).toEqual({
      text: '首帧起拍',
      unset: false,
    })
  })

  it('来源标签区分对话提取、手动与默认', () => {
    const state = brief({
      fields: { inputText: '球阀', durationSec: 30 },
      sources: { inputText: 'chat', durationSec: 'user' },
    })
    expect(briefSourceMeta(state, 'inputText').label).toBe('对话提取')
    expect(briefSourceMeta(state, 'durationSec').label).toBe('手动')
    expect(briefSourceMeta(state, 'market').label).toBe('默认')
  })
})

describe('卡片修改', () => {
  it('修改记为手动，空值清除字段，非法值忽略', () => {
    const edited = setBriefField(brief(), 'durationSec', 30)
    expect(edited.fields.durationSec).toBe(30)
    expect(edited.sources.durationSec).toBe('user')
    expect(setBriefField(edited, 'durationSec', 0)).toBe(edited)
    const cleared = setBriefField(edited, 'durationSec', null)
    expect(cleared.fields).not.toHaveProperty('durationSec')
    expect(cleared.sources).not.toHaveProperty('durationSec')
    expect(setBriefField(edited, 'inputText', '   ').fields).not.toHaveProperty('inputText')
  })

  it('改为外贸产品时填入默认预设，切换方向时修正预设，改为自由创作时清除外贸字段', () => {
    const trade = setBriefField(brief(), 'contentTemplate', VideoContentTemplate.TRADE_PRODUCT)
    expect(trade.fields.presetId).toBe(INITIAL_GENERATION_VALUES.presetId)
    const company = setBriefField(trade, 'contentDirection', VideoContentDirection.COMPANY)
    expect(findVideoTradePreset(company.fields.presetId!)?.directions).toContain(
      VideoContentDirection.COMPANY,
    )
    const free = setBriefField(company, 'contentTemplate', VideoContentTemplate.FREE)
    expect(free.fields.presetId).toBeUndefined()
    expect(free.fields.contentDirection).toBeUndefined()
  })

  it('再次点击已选创意方向时取消选择', () => {
    const selected = toggleBriefDirection(brief({ directions: [DIRECTION] }), 'D1')
    expect(selected.selectedDirectionId).toBe('D1')
    expect(toggleBriefDirection(selected, 'D1').selectedDirectionId).toBeNull()
  })

  it('高亮的字段与创建前缺少的内容一一对应', () => {
    const state = brief({
      fields: {
        clipGuideMode: VideoClipGuideMode.FIRST_FRAME,
        contentTemplate: VideoContentTemplate.TRADE_PRODUCT,
      },
    })
    expect([...missingBriefFields(state)].sort()).toEqual([
      'clipGuideMode',
      'inputText',
      'presetId',
    ])
    expect(findMissingVideoBriefItems(state)).toHaveLength(3)
    expect(missingBriefFields(brief({ hasImage: true })).size).toBe(0)
  })
})

describe('在表单中调整', () => {
  it('自由创作按投放位置填入推荐规格，明确填写的字段记为手动', () => {
    const { draft, lostImages } = briefToFormDraft(
      brief({
        fields: { inputText: '整理桌面', placement: 'youtube-video', market: 'jp' },
        directions: [DIRECTION],
        selectedDirectionId: 'D1',
        hasImage: true,
        hasFirstFrame: true,
      }),
    )
    expect(draft.values).toMatchObject({
      mode: 'free',
      inputText: '整理桌面',
      placement: 'youtube-video',
      market: 'jp',
      ...getPlacementDefaults('youtube-video'),
    })
    expect(draft.values.creativeBrief).toContain('创意方向：开箱对比')
    expect(draft.manual).toEqual(['market'])
    expect(draft.hadImage).toBe(true)
    expect(lostImages).toEqual(['产品原图', '首帧图'])
  })

  it('外贸预设取预设默认值与所属方向', () => {
    const presetId = VideoTradePresetId.PRODUCT_OVERVIEW
    const { draft } = briefToFormDraft(brief({ fields: { presetId, tone: 'friendly' } }))
    expect(draft.values).toMatchObject({
      ...getTradePresetDefaults(presetId),
      mode: 'trade',
      presetId,
      contentDirection: findVideoTradePreset(presetId)?.directions[0],
      tone: 'friendly',
    })
    expect(draft.manual).toEqual(['tone'])
  })
})

describe('创建请求', () => {
  it('按校验后的请求组装表单，首帧图只在首帧起拍时上传', () => {
    const state = brief({
      fields: {
        inputText: '球阀',
        characterIds: [CHARACTER],
        clipGuideMode: VideoClipGuideMode.REFERENCE,
        creativeBrief: '突出耐腐蚀',
      },
      hasImage: true,
    })
    const result = validateVideoBrief(state)
    if (!result.ok) throw new Error(result.issues.join('；'))
    const image = { blob: new Blob(['a']), name: 'a.jpg' }
    const form = buildBriefFormData(result.request, {
      enterpriseProfileId: ENTERPRISE,
      image,
      firstFrame: { blob: new Blob(['b']), name: 'b.jpg' },
    })
    expect(form.get('inputText')).toBe('球阀')
    expect(form.get('characterIds')).toBe(CHARACTER)
    expect(form.get('creativeBrief')).toBe('补充要求：突出耐腐蚀')
    expect(form.get('captionsEnabled')).toBe('true')
    expect(form.get('enterpriseProfileId')).toBe(ENTERPRISE)
    expect(form.get('image')).toBeInstanceOf(Blob)
    expect(form.has('firstFrame')).toBe(false)
  })
})

describe('浏览器记忆', () => {
  it('记住新建方式，未记录或存储不可用时为表单填写', () => {
    vi.stubGlobal('localStorage', storage())
    expect(loadCreateMode()).toBe('form')
    saveCreateMode('chat')
    expect(loadCreateMode()).toBe('chat')
    vi.stubGlobal('localStorage', undefined)
    expect(loadCreateMode()).toBe('form')
  })

  it('保存与清除新建脚本会话 id，忽略非法值', () => {
    vi.stubGlobal('sessionStorage', storage())
    const id = '00000000-0000-4000-8000-0000000000c1'
    saveBriefConversationId(id)
    expect(loadBriefConversationId()).toBe(id)
    saveBriefConversationId(undefined)
    expect(loadBriefConversationId()).toBeUndefined()
    sessionStorage.setItem('knowframe.video-brief-chat:unselected', 'bad')
    expect(loadBriefConversationId()).toBeUndefined()
  })
})

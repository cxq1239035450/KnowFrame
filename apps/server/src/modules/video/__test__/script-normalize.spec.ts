/**
 * @file 脚本规范化测试
 * @description 验证时间轴、草稿及发布文案校验和变更识别。仅人工提交可保留分镜图片资源、手动拆段和原文排版。
 */
import {
  VIDEO_MAX_CAPTION,
  VIDEO_MAX_HASHTAGS,
  VIDEO_MAX_PUBLISH_COPY,
  VIDEO_MAX_SHOTS,
  VIDEO_MAX_TITLE,
} from '@knowframe/shared'
import {
  cleanText,
  hasScriptChanges,
  normalizeCreativeBasis,
  normalizeHashtags,
  normalizePublishCopyEdits,
  normalizeScriptDraft,
  normalizeScriptEdits,
  normalizeShots,
  ScriptDraftError,
  UNTITLED_VIDEO,
} from '../studio/script-normalize'

describe('cleanText', () => {
  it('统一换行并去掉首尾空白，非字符串返回空字符串', () => {
    expect(cleanText('  a\r\nb\rc  ', 100)).toBe('a\nb\nc')
    expect(cleanText(42, 10)).toBe('')
  })

  it('超长时截断；trimToWord 时在最后一个空白处截断', () => {
    expect(cleanText('abcdef', 3)).toBe('abc')
    expect(cleanText('hello brave world', 13, { trimToWord: true })).toBe('hello brave')
    expect(cleanText('hello world', 5, { trimToWord: true })).toBe('hello')
    expect(cleanText('abcdefgh', 4, { trimToWord: true })).toBe('abcd')
  })
})

describe('normalizeShots', () => {
  it('整理为从 0 开始、首尾相接并以设定时长结束的时间轴', () => {
    const shots = normalizeShots(
      [
        { startSec: 4, endSec: 9, visual: 'B', caption: 'b' },
        { startSec: 0.5, endSec: 4.04, visual: 'A', caption: 'a' },
        { startSec: 9, endSec: 12, visual: 'C', caption: 'c' },
      ],
      10,
    )
    expect(shots).toEqual([
      { startSec: 0, endSec: 4, visual: 'A', caption: 'a' },
      { startSec: 4, endSec: 9, visual: 'B', caption: 'b' },
      { startSec: 9, endSec: 10, visual: 'C', caption: 'c' },
    ])
  })

  it('丢弃非法分段（非对象、时间非数字、空内容、零时长），并保留所有有效镜头', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      startSec: i,
      endSec: i + 1,
      visual: `v${i}`,
      caption: '',
    }))
    const shots = normalizeShots(
      ['x', { startSec: 'a', endSec: 1, visual: 'v', caption: '' }, ...many],
      20,
    )
    expect(shots).toHaveLength(12)
    expect(() =>
      normalizeShots(
        Array.from({ length: VIDEO_MAX_SHOTS + 1 }, (_, i) => ({
          startSec: i,
          endSec: i + 1,
          visual: 'x',
        })),
        VIDEO_MAX_SHOTS + 1,
      ),
    ).toThrow('资源上限')
    expect(shots.at(-1)?.endSec).toBe(20)
    expect(normalizeShots([{ startSec: 1, endSec: 1, visual: 'v', caption: 'c' }], 5)).toEqual([
      { startSec: 0, endSec: 5, visual: '', caption: '' },
    ])
  })

  it('没有可用分段时用兜底字幕生成一整段', () => {
    expect(normalizeShots(undefined, 8, '标题')).toEqual([
      { startSec: 0, endSec: 8, visual: '', caption: '标题' },
    ])
  })

  it('字幕超长时截断到上限', () => {
    const [shot] = normalizeShots(
      [{ startSec: 0, endSec: 3, visual: 'v', caption: 'x'.repeat(200) }],
      3,
    )
    expect(shot?.caption).toHaveLength(VIDEO_MAX_CAPTION)
  })
})

describe('normalizeScriptDraft', () => {
  const draft = {
    title: '  新品  ',
    imageDescription: 7,
    script: '脚本',
    shots: [{ startSec: 0, endSec: 2, visual: 'v', caption: 'c' }],
    videoPrompt: 'prompt',
  }

  it('规整字段，缺失或类型错误的可选字段视为空', () => {
    expect(normalizeScriptDraft(draft, 6)).toEqual({
      title: '新品',
      imageDescription: '',
      script: '脚本',
      shots: [{ startSec: 0, endSec: 6, visual: 'v', caption: 'c' }],
      videoPrompt: 'prompt',
      negativePrompt: '',
      publishCopy: null,
      hashtags: [],
      creativeBasis: null,
    })
  })

  it('规整发布文案、Hashtag 与创作依据，创作依据只保留可引用的编号', () => {
    const result = normalizeScriptDraft(
      {
        ...draft,
        publishCopy: `  ${'c'.repeat(VIDEO_MAX_PUBLISH_COPY + 10)}  `,
        hashtags: ['earbuds', '#Earbuds', 'bad tag', 3, '＃降噪'],
        creativeBasis: {
          hookPattern: ' 痛点提问 ',
          rationale: '借鉴规律',
          refs: ['t1', '[K1]', 'K9', 'X1'],
        },
      },
      6,
      { availableRefs: ['T1', 'K1'] },
    )
    expect(result.publishCopy).toHaveLength(VIDEO_MAX_PUBLISH_COPY)
    expect(result.hashtags).toEqual(['#earbuds', '#降噪'])
    expect(result.creativeBasis).toEqual({
      hookPattern: '痛点提问',
      rationale: '借鉴规律',
      refs: ['T1', 'K1'],
    })
  })

  it('标题为空时使用默认标题，标题超长时截断', () => {
    expect(normalizeScriptDraft({ ...draft, title: '' }, 6).title).toBe(UNTITLED_VIDEO)
    expect(normalizeScriptDraft({ ...draft, title: 'y'.repeat(100) }, 6).title).toHaveLength(
      VIDEO_MAX_TITLE,
    )
  })

  it('缺少脚本或视频提示词、或不是对象时抛出 ScriptDraftError', () => {
    expect(() => normalizeScriptDraft({ ...draft, script: ' ' }, 6)).toThrow(ScriptDraftError)
    expect(() => normalizeScriptDraft({ ...draft, videoPrompt: undefined }, 6)).toThrow(
      'videoPrompt',
    )
    expect(() => normalizeScriptDraft('oops', 6)).toThrow(ScriptDraftError)
  })
})

describe('normalizeHashtags', () => {
  it('不是数组时返回空数组，超过上限时截断', () => {
    expect(normalizeHashtags('nope')).toEqual([])
    const many = Array.from({ length: VIDEO_MAX_HASHTAGS + 5 }, (_, i) => `tag${i}`)
    expect(normalizeHashtags(many)).toHaveLength(VIDEO_MAX_HASHTAGS)
  })
})

describe('normalizeCreativeBasis', () => {
  it('不是对象或三项都为空时返回 null；未提供可引用范围时只按格式过滤', () => {
    expect(normalizeCreativeBasis('x')).toBeNull()
    expect(normalizeCreativeBasis({ hookPattern: ' ', rationale: '', refs: ['bad'] })).toBeNull()
    expect(
      normalizeCreativeBasis({ hookPattern: '', rationale: '', refs: ['P1', 'P1', 'K12'] }),
    ).toEqual({ hookPattern: '', rationale: '', refs: ['P1', 'K12'] })
  })
})

describe('normalizePublishCopyEdits', () => {
  it('只返回提交了的字段，清空的发布文案存为 null', () => {
    expect(normalizePublishCopyEdits({ publishCopy: '  新文案 ' })).toEqual({
      publishCopy: '新文案',
    })
    expect(normalizePublishCopyEdits({ publishCopy: '' })).toEqual({ publishCopy: null })
    expect(normalizePublishCopyEdits({ hashtags: ['#a'] })).toEqual({ hashtags: ['#a'] })
  })
})

describe('normalizeScriptEdits', () => {
  it('人工编辑保留段落、缩进和资源，按时间排序时绑定随镜头移动，模型不能自行指定资源', () => {
    const resources = [
      {
        name: '水杯',
        kind: 'prop' as const,
        imageId: '11111111-1111-4111-8111-111111111111',
        fileName: '杯.png',
      },
    ]
    const shots = [
      {
        startSec: 2,
        endSec: 4,
        visual: '水杯\r\n\r\n  特写\n',
        resources,
        startNewGroup: true,
        caption: '',
      },
      { startSec: 0, endSec: 2, visual: '全景', caption: '' },
    ]
    const edited = normalizeScriptEdits({ shots }, 4).shots!
    expect(edited[0]).not.toHaveProperty('resources')
    expect(edited[1]).toMatchObject({ visual: '水杯\n\n  特写\n', resources, startNewGroup: true })
    const generated = normalizeScriptDraft({ shots, script: '文案', videoPrompt: '写实' }, 4)
    expect(generated.shots[1]).not.toHaveProperty('resources')
    expect(generated.shots[1]).not.toHaveProperty('startNewGroup')
  })
  it('只返回提交了的字段，分段按时长整理并以新标题兜底', () => {
    expect(normalizeScriptEdits({ title: '新标题', shots: [] }, 5)).toEqual({
      title: '新标题',
      shots: [{ startSec: 0, endSec: 5, visual: '', caption: '新标题' }],
    })
    expect(normalizeScriptEdits({}, 5)).toEqual({})
    expect(normalizeScriptEdits({ negativePrompt: '' }, 5)).toEqual({ negativePrompt: '' })
  })

  it('必填字段被清空时抛出 ScriptDraftError', () => {
    expect(() => normalizeScriptEdits({ script: '   ' }, 5)).toThrow('脚本不能为空')
    expect(() => normalizeScriptEdits({ videoPrompt: '' }, 5)).toThrow('视频提示词不能为空')
  })
})

describe('hasScriptChanges', () => {
  const current = {
    title: '标题',
    script: '脚本',
    shots: [{ startSec: 0, endSec: 5, visual: 'v', caption: 'c' }],
    videoPrompt: 'prompt',
    negativePrompt: null,
  }

  it('没有提交字段或提交的值与当前一致时视为未改动；负面提示词为空与空字符串等价', () => {
    expect(hasScriptChanges({}, current)).toBe(false)
    expect(
      hasScriptChanges(
        { title: '标题', script: '脚本', shots: [...current.shots], negativePrompt: '' },
        current,
      ),
    ).toBe(false)
  })

  it('标题、脚本、分段或提示词任一改动时视为改动', () => {
    expect(hasScriptChanges({ title: '新标题' }, current)).toBe(true)
    expect(hasScriptChanges({ videoPrompt: 'new' }, current)).toBe(true)
    expect(hasScriptChanges({ negativePrompt: 'blurry' }, current)).toBe(true)
    expect(
      hasScriptChanges({ shots: [{ ...current.shots[0]!, startNewGroup: true }] }, current),
    ).toBe(true)
    expect(
      hasScriptChanges(
        { shots: [{ startSec: 0, endSec: 5, visual: 'v2', caption: 'c' }] },
        current,
      ),
    ).toBe(true)
  })
})

describe('normalizeShots 的视角字段', () => {
  it('草稿中的视角字段被忽略，规整结果不含 view', () => {
    const shots = normalizeShots(
      [
        { startSec: 0, endSec: 2, visual: 'A', caption: 'a', view: 'side' },
        { startSec: 2, endSec: 4, visual: 'B', caption: 'b' },
      ],
      6,
    )
    expect(shots).toEqual([
      { startSec: 0, endSec: 2, visual: 'A', caption: 'a' },
      { startSec: 2, endSec: 6, visual: 'B', caption: 'b' },
    ])
  })

  it('脚本草稿中的镜头视角不随规整结果保留', () => {
    const draft = normalizeScriptDraft(
      {
        title: '新品',
        script: '脚本',
        shots: [{ startSec: 0, endSec: 2, visual: 'v', caption: 'c', view: 'back' }],
        videoPrompt: 'prompt',
      },
      6,
    )
    expect(draft.shots).toEqual([{ startSec: 0, endSec: 6, visual: 'v', caption: 'c' }])
  })
})

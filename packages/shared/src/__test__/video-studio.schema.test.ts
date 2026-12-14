/**
 * @file 视频工作室 schema 测试
 * @description 验证生成任务表单（含行业、内容风格与画面风格、创作模板与外贸预设的组合）、风格预设、渲染请求、发布文案修改、创作依据、评分提交与评分汇总查询对合法与非法样例的校验结果，保证前后端契约稳定。
 */
import { describe, expect, it } from 'vitest'
import {
  CreateVideoGenerationRequestSchema,
  DEFAULT_OUTPUT_LANGUAGE,
  DEFAULT_PUBLISH_MARKET,
  DEFAULT_PUBLISH_PLACEMENT,
  findVideoStylePreset,
  RATING_DEFAULT_RATER_ID,
  RATING_MAX_TAGS,
  RenderVideoRequestSchema,
  UpdateVideoPublishCopyRequestSchema,
  UpsertVideoRatingRequestSchema,
  VIDEO_CONTENT_STYLE_PRESETS,
  VIDEO_DEFAULT_ASPECT_RATIO,
  VIDEO_DEFAULT_DURATION_SEC,
  VIDEO_MAX_HASHTAGS,
  VIDEO_MAX_PUBLISH_COPY,
  VIDEO_MAX_STYLE,
  VIDEO_VISUAL_STYLE_PRESETS,
  VideoContentTemplate,
  VideoCreativeBasisSchema,
  VideoRatingSummaryQuerySchema,
  VideoTradePresetId,
} from '../index'

const RENDER_ID = '0b8f3c1e-2d4a-4c6b-9e8f-1a2b3c4d5e6f'
const SCORES = { hook: 4, script: 3, visual: 5, audio: 2, pacing: 4 }

describe('CreateVideoGenerationRequestSchema', () => {
  it('把表单空字符串视为未填写并填充默认值', () => {
    expect(
      CreateVideoGenerationRequestSchema.parse({
        inputText: '   ',
        durationSec: '',
        aspectRatio: '',
        placement: '',
        market: '',
        outputLanguage: '',
        topicId: '',
        contentStyle: ' ',
        visualStyle: '',
        clipAudio: '',
        captionsEnabled: '',
      }),
    ).toEqual({
      clipAudio: false,
      captionsEnabled: true,
      inputText: undefined,
      contentStyle: undefined,
      visualStyle: undefined,
      topicId: undefined,
      durationSec: VIDEO_DEFAULT_DURATION_SEC,
      aspectRatio: VIDEO_DEFAULT_ASPECT_RATIO,
      placement: DEFAULT_PUBLISH_PLACEMENT,
      market: DEFAULT_PUBLISH_MARKET,
      outputLanguage: DEFAULT_OUTPUT_LANGUAGE,
    })
  })

  it('把表单中的时长字符串转换为数字', () => {
    const result = CreateVideoGenerationRequestSchema.parse({
      inputText: ' 新品 ',
      durationSec: '15',
    })
    expect(result).toMatchObject({ inputText: '新品', durationSec: 15 })
  })

  it('拒绝超出范围的时长和未知画幅', () => {
    expect(CreateVideoGenerationRequestSchema.safeParse({ durationSec: '1801' }).success).toBe(
      false,
    )
    expect(CreateVideoGenerationRequestSchema.safeParse({ durationSec: '1' }).success).toBe(false)
    expect(CreateVideoGenerationRequestSchema.safeParse({ aspectRatio: '4:3' }).success).toBe(false)
  })

  it('按 multipart 字符串解析声音开关，字符串 false 不会被当成 true', () => {
    const parse = (clipAudio: unknown): unknown =>
      CreateVideoGenerationRequestSchema.parse({ clipAudio }).clipAudio
    expect(parse('true')).toBe(true)
    expect(parse('1')).toBe(true)
    expect(parse(true)).toBe(true)
    expect(parse('false')).toBe(false)
    expect(parse('0')).toBe(false)
    expect(parse(false)).toBe(false)
    expect(parse(undefined)).toBe(false)
    expect(CreateVideoGenerationRequestSchema.safeParse({ clipAudio: 'yes' }).success).toBe(false)
  })

  it('字幕开关默认开启，按 multipart 字符串解析', () => {
    const parse = (captionsEnabled: unknown): unknown =>
      CreateVideoGenerationRequestSchema.parse({ captionsEnabled }).captionsEnabled
    expect(parse(undefined)).toBe(true)
    expect(parse('true')).toBe(true)
    expect(parse('false')).toBe(false)
    expect(parse('0')).toBe(false)
    expect(CreateVideoGenerationRequestSchema.safeParse({ captionsEnabled: 'no' }).success).toBe(
      false,
    )
    expect(RenderVideoRequestSchema.parse({ captionsEnabled: false }).captionsEnabled).toBe(false)
    expect(RenderVideoRequestSchema.parse({}).captionsEnabled).toBeUndefined()
  })

  it('接受行业 id，拒绝非 uuid 的行业', () => {
    expect(CreateVideoGenerationRequestSchema.parse({ topicId: RENDER_ID }).topicId).toBe(RENDER_ID)
    expect(CreateVideoGenerationRequestSchema.safeParse({ topicId: 'valve' }).success).toBe(false)
  })

  it('接受预设或手动填写的内容风格与画面风格，拒绝超长风格', () => {
    const preset = VIDEO_CONTENT_STYLE_PRESETS[0]?.label ?? ''
    expect(
      CreateVideoGenerationRequestSchema.parse({
        contentStyle: preset,
        visualStyle: ' 赛博朋克霓虹 ',
      }),
    ).toMatchObject({ contentStyle: preset, visualStyle: '赛博朋克霓虹' })
    expect(
      CreateVideoGenerationRequestSchema.safeParse({ visualStyle: 'a'.repeat(VIDEO_MAX_STYLE + 1) })
        .success,
    ).toBe(false)
  })

  it('风格预设取值唯一且不超过长度上限', () => {
    for (const presets of [VIDEO_CONTENT_STYLE_PRESETS, VIDEO_VISUAL_STYLE_PRESETS]) {
      const labels = presets.map(preset => preset.label)
      expect(new Set(labels).size).toBe(labels.length)
      expect(labels.every(label => label.length <= VIDEO_MAX_STYLE)).toBe(true)
      expect(findVideoStylePreset(presets, labels[0] ?? '')?.label).toBe(labels[0])
    }
    expect(findVideoStylePreset(VIDEO_VISUAL_STYLE_PRESETS, '手动风格')).toBeUndefined()
  })
})

describe('UpdateVideoPublishCopyRequestSchema', () => {
  it('规范化并去重 Hashtag，保留发布文案', () => {
    expect(
      UpdateVideoPublishCopyRequestSchema.parse({
        publishCopy: ' Valve tips ',
        hashtags: ['valve', '#Valve', '＃industrial'],
      }),
    ).toEqual({ publishCopy: 'Valve tips', hashtags: ['#valve', '#industrial'] })
  })

  it('允许清空发布文案，拒绝空修改、超长文案、带空格或过多的 Hashtag', () => {
    expect(UpdateVideoPublishCopyRequestSchema.parse({ publishCopy: '' })).toEqual({
      publishCopy: '',
    })
    expect(UpdateVideoPublishCopyRequestSchema.safeParse({}).success).toBe(false)
    expect(
      UpdateVideoPublishCopyRequestSchema.safeParse({
        publishCopy: 'a'.repeat(VIDEO_MAX_PUBLISH_COPY + 1),
      }).success,
    ).toBe(false)
    expect(
      UpdateVideoPublishCopyRequestSchema.safeParse({ hashtags: ['ball valve'] }).success,
    ).toBe(false)
    const many = Array.from({ length: VIDEO_MAX_HASHTAGS + 1 }, (_, i) => `#tag${i}`)
    expect(UpdateVideoPublishCopyRequestSchema.safeParse({ hashtags: many }).success).toBe(false)
  })
})

describe('VideoCreativeBasisSchema', () => {
  it('只接受 P、T、K 开头的引用编号', () => {
    const basis = {
      hookPattern: '开头展示漏水',
      rationale: '依据画像痛点',
      refs: ['P1', 'T1', 'K2'],
    }
    expect(VideoCreativeBasisSchema.parse(basis)).toEqual(basis)
    expect(VideoCreativeBasisSchema.safeParse({ ...basis, refs: ['S1'] }).success).toBe(false)
  })
})

describe('RenderVideoRequestSchema', () => {
  it('允许不提交修改直接渲染', () => {
    expect(RenderVideoRequestSchema.parse({})).toEqual({})
  })

  it('拒绝空分镜列表和空标题', () => {
    expect(RenderVideoRequestSchema.safeParse({ shots: [] }).success).toBe(false)
    expect(RenderVideoRequestSchema.safeParse({ title: '  ' }).success).toBe(false)
  })
})

describe('UpsertVideoRatingRequestSchema', () => {
  it('去重并去除空标签，填充默认评分人，空评语视为未填写', () => {
    const result = UpsertVideoRatingRequestSchema.parse({
      renderId: RENDER_ID,
      scores: SCORES,
      tags: ['开头太慢', ' 开头太慢 ', '', '画质差'],
      comment: '   ',
    })
    expect(result.tags).toEqual(['开头太慢', '画质差'])
    expect(result.comment).toBeUndefined()
    expect(result.raterId).toBe(RATING_DEFAULT_RATER_ID)
  })

  it('拒绝超出 1–5 的分数、非整数分数和缺少的维度', () => {
    const parse = (scores: unknown): boolean =>
      UpsertVideoRatingRequestSchema.safeParse({ renderId: RENDER_ID, scores }).success
    expect(parse({ ...SCORES, hook: 6 })).toBe(false)
    expect(parse({ ...SCORES, hook: 0 })).toBe(false)
    expect(parse({ ...SCORES, hook: 3.5 })).toBe(false)
    const { pacing: _pacing, ...missing } = SCORES
    expect(parse(missing)).toBe(false)
  })

  it('拒绝未知维度和过多标签', () => {
    expect(
      UpsertVideoRatingRequestSchema.safeParse({
        renderId: RENDER_ID,
        scores: { ...SCORES, extra: 3 },
      }).success,
    ).toBe(false)
    const tags = Array.from({ length: RATING_MAX_TAGS + 1 }, (_, i) => `标签${i}`)
    expect(
      UpsertVideoRatingRequestSchema.safeParse({ renderId: RENDER_ID, scores: SCORES, tags })
        .success,
    ).toBe(false)
  })
})

describe('VideoRatingSummaryQuerySchema', () => {
  it('转换 limit 并接受带时区的时间范围', () => {
    const result = VideoRatingSummaryQuerySchema.parse({
      since: '2026-01-01T00:00:00+08:00',
      until: '2026-01-02T00:00:00Z',
      limit: '50',
    })
    expect(result.limit).toBe(50)
  })

  it('拒绝 since 晚于 until', () => {
    const result = VideoRatingSummaryQuerySchema.safeParse({
      since: '2026-02-01T00:00:00Z',
      until: '2026-01-01T00:00:00Z',
    })
    expect(result.success).toBe(false)
  })
})

describe('CreateVideoGenerationRequestSchema 创作模板', () => {
  const base = { inputText: '新品介绍' }

  it('省略模板时通过校验，由服务端推断', () => {
    const parsed = CreateVideoGenerationRequestSchema.parse(base)
    expect(parsed.contentTemplate).toBeUndefined()
  })

  it('外贸产品可以选择外贸预设', () => {
    const parsed = CreateVideoGenerationRequestSchema.parse({
      ...base,
      contentTemplate: VideoContentTemplate.TRADE_PRODUCT,
      presetId: VideoTradePresetId.PRODUCT_OVERVIEW,
    })
    expect(parsed.contentTemplate).toBe(VideoContentTemplate.TRADE_PRODUCT)
  })

  it('自由创作不能带外贸预设', () => {
    const result = CreateVideoGenerationRequestSchema.safeParse({
      ...base,
      contentTemplate: VideoContentTemplate.FREE,
      presetId: VideoTradePresetId.PRODUCT_OVERVIEW,
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map(issue => issue.path.join('.'))).toContain('presetId')
  })

  it('拒绝未知模板', () => {
    expect(
      CreateVideoGenerationRequestSchema.safeParse({ ...base, contentTemplate: 'documentary' })
        .success,
    ).toBe(false)
  })
})

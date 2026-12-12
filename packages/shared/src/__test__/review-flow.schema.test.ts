/**
 * @file 审批与校验流程 schema 测试
 * @description 验证 bot 评分表、入库候选审批请求、视频分析结果（含运镜与补充维度，早期结果补默认值）、上传表单与按链接分析请求（补充维度）、分析列表查询、采集批次请求对合法与非法样例的校验结果，保证前后端契约稳定。
 */
import { describe, expect, it } from 'vitest'
import {
  ALL_VIDEO_ANALYSIS_ASPECTS,
  CreateIntelCollectionRequestSchema,
  CreateVideoAnalysisLinkRequestSchema,
  CreateVideoAnalysisRequestSchema,
  DecideKnowledgeCandidateRequestSchema,
  INTEL_MAX_KEYWORDS,
  KNOWLEDGE_CANDIDATE_DEFAULT_DECIDER,
  KNOWLEDGE_CANDIDATE_MAX_NOTE,
  KnowledgeAssessmentSchema,
  KnowledgeCandidateListQuerySchema,
  SCORECARD_DIMENSION_MAX_SCORE,
  SCORECARD_MAX_SCORE,
  ScorecardSchema,
  VIDEO_ANALYSIS_TAG_MAX_LENGTH,
  VIDEO_ANALYSIS_TAGS_MAX,
  VIDEO_ANALYSIS_TAGS_MIN,
  VIDEO_ANALYSIS_MAX_SOCIAL_IDS,
  VideoAnalysisListQuerySchema,
  VideoAnalysisResultSchema,
} from '../index'

const NOW = '2026-01-01T00:00:00.000Z'

const scorecard = {
  subject: 'intel-collection',
  verdict: 'revise',
  score: 72,
  dimensions: [{ key: 'relevance', label: '相关性', score: 4, comment: '大部分资料切题' }],
  issues: [{ type: '来源失效', severity: 'medium', description: '第 3 条链接 404', ref: '#3' }],
  summary: '需要补充来源',
  reviewer: { id: 'bot-1', label: 'KnowFrame 情报校验' },
  reviewedAt: NOW,
}

describe('ScorecardSchema', () => {
  it('接受合法评分表', () => {
    expect(ScorecardSchema.parse(scorecard)).toEqual(scorecard)
  })

  it('拒绝超出上限的总分与维度分', () => {
    expect(
      ScorecardSchema.safeParse({ ...scorecard, score: SCORECARD_MAX_SCORE + 1 }).success,
    ).toBe(false)
    const dimension = { ...scorecard.dimensions[0], score: SCORECARD_DIMENSION_MAX_SCORE + 1 }
    expect(ScorecardSchema.safeParse({ ...scorecard, dimensions: [dimension] }).success).toBe(false)
  })

  it('拒绝空维度、未知结论与未知严重程度', () => {
    expect(ScorecardSchema.safeParse({ ...scorecard, dimensions: [] }).success).toBe(false)
    expect(ScorecardSchema.safeParse({ ...scorecard, verdict: 'ok' }).success).toBe(false)
    const issue = { ...scorecard.issues[0], severity: 'critical' }
    expect(ScorecardSchema.safeParse({ ...scorecard, issues: [issue] }).success).toBe(false)
  })
})

describe('KnowledgeAssessmentSchema', () => {
  const assessment = {
    recommendation: 'accept',
    score: 80,
    reasons: ['来源可信'],
    suggestedTitle: null,
    engine: 'agy',
    assessedAt: NOW,
  }

  it('接受合法评估', () => {
    expect(KnowledgeAssessmentSchema.parse(assessment)).toEqual(assessment)
  })

  it('拒绝缺少理由或分数越界', () => {
    expect(KnowledgeAssessmentSchema.safeParse({ ...assessment, reasons: [] }).success).toBe(false)
    expect(KnowledgeAssessmentSchema.safeParse({ ...assessment, score: 101 }).success).toBe(false)
  })
})

describe('DecideKnowledgeCandidateRequestSchema', () => {
  it('填充默认审批人并把空备注视为未填写', () => {
    expect(
      DecideKnowledgeCandidateRequestSchema.parse({ decision: 'approve', note: '  ' }),
    ).toEqual({
      decision: 'approve',
      note: undefined,
      decidedBy: KNOWLEDGE_CANDIDATE_DEFAULT_DECIDER,
    })
  })

  it('拒绝未知结论与超长备注', () => {
    expect(DecideKnowledgeCandidateRequestSchema.safeParse({ decision: 'maybe' }).success).toBe(
      false,
    )
    expect(
      DecideKnowledgeCandidateRequestSchema.safeParse({
        decision: 'reject',
        note: 'x'.repeat(KNOWLEDGE_CANDIDATE_MAX_NOTE + 1),
      }).success,
    ).toBe(false)
  })
})

describe('KnowledgeCandidateListQuerySchema', () => {
  it('接受状态与来源筛选，拒绝未知状态', () => {
    expect(
      KnowledgeCandidateListQuerySchema.parse({ status: 'pending', source: 'video-analysis' }),
    ).toMatchObject({ status: 'pending', source: 'video-analysis' })
    expect(KnowledgeCandidateListQuerySchema.safeParse({ status: 'done' }).success).toBe(false)
  })
})

describe('VideoAnalysisResultSchema', () => {
  const tags = Array.from({ length: VIDEO_ANALYSIS_TAGS_MIN }, (_, i) => `标签${i + 1}`)
  const result = {
    summary: '15 秒产品种草视频',
    product: {
      present: true,
      name: '某品牌口红',
      category: '彩妆',
      sellingPoints: ['持久不脱色'],
      presentation: '第 2 秒特写试色',
      scenarios: '通勤补妆',
      audience: '年轻女性',
    },
    script: {
      theme: '一支口红搞定全天妆容',
      hook: { description: '开头直接展示效果', techniques: ['前后对比'] },
      structure: [{ startSec: 0, endSec: 3, purpose: '开场钩子', description: '效果对比' }],
      copywriting: '口播强调持久',
      callToAction: '点击购物车',
    },
    storyboard: {
      shots: [
        {
          startSec: 0,
          endSec: 2,
          shotSize: '特写',
          camera: '固定',
          visual: '嘴唇试色',
          caption: '一整天都不掉色',
          transition: null,
        },
      ],
      style: '竖屏实拍',
      audio: '口播 + 轻快配乐',
      pacing: '每 2 秒一个镜头',
    },
    tags,
    takeaways: ['开头 3 秒展示结果'],
    risks: [],
  }

  const cameraWork = {
    summary: '以特写为主，推镜突出质感',
    shooting: '稳定器手持',
    techniques: [{ name: '推', usage: '第 0–2 秒推近嘴唇，突出颜色' }],
  }
  const aspects = [
    { aspect: 'pacing', prominence: 'high', summary: '2 秒一切', points: ['信息密度高'] },
  ]

  it('接受带运镜与补充维度的分析结果', () => {
    const full = { ...result, cameraWork, aspects }
    expect(VideoAnalysisResultSchema.parse(full)).toEqual(full)
  })

  it('早期结果没有运镜与补充维度时补为 null 与空数组', () => {
    expect(VideoAnalysisResultSchema.parse(result)).toEqual({
      ...result,
      cameraWork: null,
      aspects: [],
    })
  })

  it('拒绝未知的补充维度与突出程度', () => {
    const unknownAspect = [{ ...aspects[0], aspect: 'music' }]
    expect(VideoAnalysisResultSchema.safeParse({ ...result, aspects: unknownAspect }).success).toBe(
      false,
    )
    const unknownProminence = [{ ...aspects[0], prominence: 'extreme' }]
    expect(
      VideoAnalysisResultSchema.safeParse({ ...result, aspects: unknownProminence }).success,
    ).toBe(false)
  })

  it('接受没有出现产品的结果', () => {
    const product = {
      ...result.product,
      present: false,
      name: null,
      category: null,
      sellingPoints: [],
    }
    expect(VideoAnalysisResultSchema.safeParse({ ...result, product }).success).toBe(true)
  })

  it('拒绝没有剧本结构、没有镜头或没有可借鉴做法的结果', () => {
    const script = { ...result.script, structure: [] }
    expect(VideoAnalysisResultSchema.safeParse({ ...result, script }).success).toBe(false)
    const storyboard = { ...result.storyboard, shots: [] }
    expect(VideoAnalysisResultSchema.safeParse({ ...result, storyboard }).success).toBe(false)
    expect(VideoAnalysisResultSchema.safeParse({ ...result, takeaways: [] }).success).toBe(false)
  })

  it('标签数量须在 10–20 个之间且不超长', () => {
    const few = tags.slice(0, VIDEO_ANALYSIS_TAGS_MIN - 1)
    expect(VideoAnalysisResultSchema.safeParse({ ...result, tags: few }).success).toBe(false)
    const many = Array.from({ length: VIDEO_ANALYSIS_TAGS_MAX + 1 }, (_, i) => `标签${i}`)
    expect(VideoAnalysisResultSchema.safeParse({ ...result, tags: many }).success).toBe(false)
    const long = [...tags.slice(1), 'x'.repeat(VIDEO_ANALYSIS_TAG_MAX_LENGTH + 1)]
    expect(VideoAnalysisResultSchema.safeParse({ ...result, tags: long }).success).toBe(false)
  })
})

describe('CreateVideoAnalysisRequestSchema', () => {
  it('把表单空字符串视为未填写，不传补充维度时全部分析', () => {
    expect(CreateVideoAnalysisRequestSchema.parse({ title: '', sourceUrl: ' ', note: '' })).toEqual(
      {
        title: undefined,
        sourceUrl: undefined,
        note: undefined,
        aspects: ALL_VIDEO_ANALYSIS_ASPECTS,
      },
    )
  })

  it('补充维度逗号分隔，按固定顺序；空字符串表示不分析补充维度', () => {
    expect(CreateVideoAnalysisRequestSchema.parse({ aspects: 'virality, pacing' }).aspects).toEqual(
      ['pacing', 'virality'],
    )
    expect(CreateVideoAnalysisRequestSchema.parse({ aspects: '' }).aspects).toEqual([])
    expect(CreateVideoAnalysisRequestSchema.safeParse({ aspects: 'music' }).success).toBe(false)
  })

  it('拒绝非法来源链接', () => {
    expect(CreateVideoAnalysisRequestSchema.safeParse({ sourceUrl: 'not-a-url' }).success).toBe(
      false,
    )
  })
})

describe('CreateVideoAnalysisLinkRequestSchema', () => {
  it('默认全部补充维度，只接受 http(s) 链接', () => {
    expect(
      CreateVideoAnalysisLinkRequestSchema.parse({ url: 'https://www.tiktok.com/@a/video/1' }),
    ).toMatchObject({ aspects: ALL_VIDEO_ANALYSIS_ASPECTS })
    expect(CreateVideoAnalysisLinkRequestSchema.safeParse({ url: 'ftp://a.com/v' }).success).toBe(
      false,
    )
    expect(
      CreateVideoAnalysisLinkRequestSchema.safeParse({
        url: 'https://a.com/v',
        socialVideoId: 'not-uuid',
      }).success,
    ).toBe(false)
  })
})

describe('VideoAnalysisListQuerySchema', () => {
  const ID = '6f1c1d36-9f43-4a8e-9a53-0b1d5c7a1e01'

  it('爆款内容 id 逗号分隔，可按来源过滤', () => {
    expect(
      VideoAnalysisListQuerySchema.parse({ socialVideoIds: `${ID}, ${ID}`, origin: 'social' }),
    ).toMatchObject({ socialVideoIds: [ID, ID], origin: 'social' })
  })

  it('拒绝非法 id、超出数量上限与未知来源', () => {
    expect(VideoAnalysisListQuerySchema.safeParse({ socialVideoIds: 'x' }).success).toBe(false)
    const many = Array.from({ length: VIDEO_ANALYSIS_MAX_SOCIAL_IDS + 1 }, () => ID).join(',')
    expect(VideoAnalysisListQuerySchema.safeParse({ socialVideoIds: many }).success).toBe(false)
    expect(VideoAnalysisListQuerySchema.safeParse({ origin: 'ftp' }).success).toBe(false)
  })
})

describe('CreateIntelCollectionRequestSchema', () => {
  it('关键词去重', () => {
    expect(CreateIntelCollectionRequestSchema.parse({ keywords: ['口红', ' 口红 '] })).toEqual({
      keywords: ['口红'],
      topicId: null,
      profileId: null,
      market: 'global',
      language: null,
    })
  })

  it('拒绝空关键词与超出数量上限', () => {
    expect(CreateIntelCollectionRequestSchema.safeParse({ keywords: [] }).success).toBe(false)
    const keywords = Array.from({ length: INTEL_MAX_KEYWORDS + 1 }, (_, i) => `k${i}`)
    expect(CreateIntelCollectionRequestSchema.safeParse({ keywords }).success).toBe(false)
  })
})

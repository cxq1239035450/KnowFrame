/**
 * @file 知识检索服务测试
 * @description 验证语义检索、画像、爆款规律与审核经验始终按归属企业限定（没有企业时不查询）时的 SQL 与参数、结果附引用依据，审核经验规则优先取正文（审批时可能编辑过）并丢弃分组不合法的行，版位画像与爆款规律总结按行业（同行业 > 通用，排除其他行业）、版位优先级、匹配程度（版位 + 市场 + 语言 > 版位 + 市场 > 仅版位，全球通用优先）与时间挑选。
 */
import { KnowledgeEntryKind } from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { MockLlmAdapter } from '@integrations/llm/adapters/mock.adapter'
import { PERSONA_CONTENT_MAX_CHARS, TREND_SEARCH_LIMIT } from '../knowledge.constants'
import {
  KnowledgeSearchService,
  type PersonaRow,
  rankPersonaCandidates,
  rankTrendCandidates,
  type ReviewLessonRow,
  toReviewLessonRef,
  type TrendRow,
} from '../search/knowledge-search.service'

const ENTRY_ID = '11111111-1111-4111-8111-111111111111'
const PROFILE_ID = '00000000-0000-4000-8000-0000000000e1'

const row = (overrides: Partial<PersonaRow>): PersonaRow => ({
  entryId: ENTRY_ID,
  version: 1,
  title: '画像',
  content: '画像正文',
  sourceUrl: null,
  placement: 'tiktok-feed',
  market: 'us',
  language: 'en',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

describe('KnowledgeSearchService.search', () => {
  let dataSource: { query: jest.Mock }
  let service: KnowledgeSearchService

  beforeEach(() => {
    dataSource = {
      query: jest.fn().mockResolvedValue([
        {
          entryId: ENTRY_ID,
          version: 2,
          title: '资料',
          content: '正文',
          sourceUrl: 'https://example.com/a',
          score: '0.8',
        },
      ]),
    }
    service = new KnowledgeSearchService(dataSource as never, new MockLlmAdapter())
  })

  it('未指定企业时，向量、版位画像与规律查询都限定到同一工作空间', async () => {
    const query = { placements: ['youtube-shorts'], market: 'us', language: null } as const
    dataSource.query.mockResolvedValue([])
    await runInWorkspace(ENTRY_ID, async () => {
      await service.search({ query: '资料', topK: 3 })
      await service.findPlacementPersona(query)
      await service.findTrendSummary(query)
      expect(dataSource.query).toHaveBeenCalledTimes(3)
      for (const [sql, params] of dataSource.query.mock.calls as [string, unknown[]][]) {
        expect(sql).not.toContain('e.profile_id IS NULL')
        expect(params.at(-1)).toBe(ENTRY_ID)
      }
    })
  })

  it('跨企业查询在调用向量服务或数据库前被拒绝', async () => {
    const llm = new MockLlmAdapter()
    const embed = jest.spyOn(llm, 'embed')
    const search = new KnowledgeSearchService(dataSource as never, llm)
    await runInWorkspace(ENTRY_ID, async () => {
      const profileId = '00000000-0000-4000-8000-0000000000e1'
      await expect(search.search({ query: '资料', topK: 3, profileId })).rejects.toThrow(
        '工作空间不一致',
      )
      expect(embed).not.toHaveBeenCalled()
      expect(dataSource.query).not.toHaveBeenCalled()
    })
  })

  it('没有工作空间也未指定企业时不调用向量服务和数据库', async () => {
    const llm = new MockLlmAdapter()
    const embed = jest.spyOn(llm, 'embed')
    const search = new KnowledgeSearchService(dataSource as never, llm)
    const query = { placements: ['youtube-shorts'], market: 'us', language: null } as const
    expect(await search.search({ query: '资料', topK: 3 })).toEqual([])
    expect(await search.findPlacementPersona(query)).toBeNull()
    expect(await search.findTrendSummary(query)).toBeNull()
    expect(embed).not.toHaveBeenCalled()
    expect(dataSource.query).not.toHaveBeenCalled()
  })

  it('不传 kinds 时检索全部类型，结果附引用依据', async () => {
    const hits = await service.search({ query: '耳机', topK: 3, profileId: PROFILE_ID })
    const [sql, params] = dataSource.query.mock.calls[0] as [string, unknown[]]
    expect(sql).not.toContain('e.kind')
    expect(sql).toContain('WHERE e.profile_id = $3::uuid')
    expect(sql).toContain('ORDER BY v.embedding <=> $1::vector')
    expect(params.slice(1)).toEqual([3, PROFILE_ID])
    expect(hits).toEqual([
      {
        entryId: ENTRY_ID,
        version: 2,
        title: '资料',
        excerpt: '正文',
        score: 0.8,
        citation: {
          entryId: ENTRY_ID,
          version: 2,
          title: '资料',
          sourceUrl: 'https://example.com/a',
        },
      },
    ])
  })

  it('传 kinds 时只在这些类型中检索，排序仍直接使用距离表达式', async () => {
    await service.search({
      query: '耳机',
      topK: 5,
      kinds: ['source', 'analysis', 'source'],
      profileId: PROFILE_ID,
    })
    const [sql, params] = dataSource.query.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('WHERE e.kind = ANY($3)')
    expect(sql).toContain('ORDER BY v.embedding <=> $1::vector')
    expect(params.slice(1)).toEqual([5, ['source', 'analysis'], PROFILE_ID])
  })

  it('传归属企业时只检索该企业的条目，参数按过滤条件依次编号', async () => {
    const profileId = '00000000-0000-4000-8000-0000000000e1'
    await service.search({ query: '阀门', topK: 5, profileId })
    let [sql, params] = dataSource.query.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('WHERE e.profile_id = $3::uuid')
    expect(params.slice(1)).toEqual([5, profileId])

    await service.search({ query: '阀门', topK: 5, kinds: ['source'], profileId })
    ;[sql, params] = dataSource.query.mock.calls[1] as [string, unknown[]]
    expect(sql).toContain('WHERE e.kind = ANY($3) AND e.profile_id = $4::uuid')
    expect(sql).toContain('ORDER BY v.embedding <=> $1::vector')
    expect(params.slice(1)).toEqual([5, ['source'], profileId])
  })
})

describe('rankPersonaCandidates', () => {
  const query = {
    placements: ['instagram-reels', 'instagram-post'] as const,
    market: 'jp',
    language: 'ja',
  } as const

  it('版位优先级优先于匹配程度', () => {
    const ranked = rankPersonaCandidates(
      [
        row({ entryId: 'post-exact', placement: 'instagram-post', market: 'jp', language: 'ja' }),
        row({ entryId: 'reels-global', placement: 'instagram-reels', market: 'global' }),
      ],
      query,
    )
    expect(ranked.map(item => [item.row.entryId, item.matchLevel])).toEqual([
      ['reels-global', 'placement'],
      ['post-exact', 'exact'],
    ])
  })

  it('同一版位按 版位+市场+语言 > 版位+市场 > 全球通用 > 其他国家 排序，同级取最新版本', () => {
    const ranked = rankPersonaCandidates(
      [
        row({
          entryId: 'other-country',
          placement: 'instagram-reels',
          market: 'us',
          language: 'ja',
        }),
        row({ entryId: 'global', placement: 'instagram-reels', market: 'global', language: null }),
        row({ entryId: 'market', placement: 'instagram-reels', market: 'jp', language: 'en' }),
        row({
          entryId: 'exact-old',
          placement: 'instagram-reels',
          market: 'jp',
          language: 'ja',
          updatedAt: '2026-01-01T00:00:00.000Z',
        }),
        row({
          entryId: 'exact-new',
          placement: 'instagram-reels',
          market: 'jp',
          language: 'ja',
          updatedAt: new Date('2026-02-01T00:00:00.000Z'),
        }),
      ],
      query,
    )
    expect(ranked.map(item => item.row.entryId)).toEqual([
      'exact-new',
      'exact-old',
      'market',
      'global',
      'other-country',
    ])
    expect(ranked.map(item => item.matchLevel)).toEqual([
      'exact',
      'exact',
      'market',
      'placement',
      'placement',
    ])
  })

  it('丢弃版位不在范围内或市场不合法的行，非法语言视为不限', () => {
    const ranked = rankPersonaCandidates(
      [
        row({ entryId: 'tiktok', placement: 'tiktok-feed', market: 'jp' }),
        row({ entryId: 'bad-market', placement: 'instagram-reels', market: 'mars' }),
        row({
          entryId: 'bad-language',
          placement: 'instagram-reels',
          market: 'jp',
          language: 'xx',
        }),
      ],
      query,
    )
    expect(ranked).toHaveLength(1)
    expect(ranked[0]).toMatchObject({ language: null, matchLevel: 'market' })
  })

  it('同行业画像优先于通用画像，其他行业的画像被丢弃；不指定行业时只取通用画像', () => {
    const rows = [
      row({ entryId: 'general', placement: 'instagram-reels', market: 'jp', language: 'ja' }),
      row({ entryId: 'valve', topicId: 't-valve', placement: 'instagram-post', market: 'us' }),
      row({ entryId: 'other', topicId: 't-other', placement: 'instagram-reels', market: 'jp' }),
    ]
    expect(
      rankPersonaCandidates(rows, { ...query, topicId: 't-valve' }).map(item => item.row.entryId),
    ).toEqual(['valve', 'general'])
    expect(rankPersonaCandidates(rows, query).map(item => item.row.entryId)).toEqual(['general'])
  })

  it('查询语言为空时，不限语言的画像算完全匹配', () => {
    const [best] = rankPersonaCandidates(
      [row({ placement: 'tiktok-feed', market: 'us', language: null })],
      { placements: ['tiktok-feed'], market: 'us', language: null },
    )
    expect(best?.matchLevel).toBe('exact')
  })
})

const trendRow = (overrides: Partial<TrendRow>): TrendRow => ({
  entryId: ENTRY_ID,
  version: 1,
  title: '爆款规律',
  content: '规律正文',
  sourceUrl: null,
  placements: ['youtube-shorts'],
  market: 'us',
  language: 'en',
  topicId: null,
  topicName: null,
  collectedAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

describe('rankTrendCandidates', () => {
  const query = {
    placements: ['youtube-shorts', 'youtube-video'],
    market: 'us',
    language: 'en',
    topicId: 't-valve',
  } as const

  it('同行业优先于通用，其他行业与未覆盖版位的总结被丢弃，同级取采集时间最新', () => {
    const ranked = rankTrendCandidates(
      [
        trendRow({ entryId: 'general' }),
        trendRow({ entryId: 'valve-old', topicId: 't-valve' }),
        trendRow({
          entryId: 'valve-new',
          topicId: 't-valve',
          collectedAt: '2026-02-01T00:00:00.000Z',
        }),
        trendRow({ entryId: 'other', topicId: 't-other' }),
        trendRow({ entryId: 'tiktok', topicId: 't-valve', placements: ['tiktok-feed'] }),
        trendRow({ entryId: 'broken', topicId: 't-valve', placements: 'youtube-shorts' }),
      ],
      query,
    )
    expect(ranked.map(item => item.row.entryId)).toEqual(['valve-new', 'valve-old', 'general'])
  })

  it('取总结覆盖的最优先版位，版位优先级优先于匹配程度', () => {
    const ranked = rankTrendCandidates(
      [
        trendRow({ entryId: 'video-exact', placements: ['youtube-video'] }),
        trendRow({
          entryId: 'shorts-global',
          placements: ['youtube-video', 'youtube-shorts'],
          market: 'global',
        }),
      ],
      query,
    )
    expect(ranked.map(item => [item.row.entryId, item.placement, item.matchLevel])).toEqual([
      ['shorts-global', 'youtube-shorts', 'placement'],
      ['video-exact', 'youtube-video', 'exact'],
    ])
  })
})

describe('KnowledgeSearchService.findTrendSummary', () => {
  it('按 trend 类型、版位与行业查询，返回最匹配总结的正文、行业与引用', async () => {
    const dataSource = {
      query: jest
        .fn()
        .mockResolvedValue([
          trendRow({ entryId: ENTRY_ID, version: 2, topicId: 't-valve', topicName: '阀门' }),
        ]),
    }
    const service = new KnowledgeSearchService(dataSource as never, new MockLlmAdapter())
    const hit = await service.findTrendSummary({
      placements: ['youtube-shorts'],
      market: 'us',
      language: 'en',
      topicId: 't-valve',
      profileId: 'p-dqs',
    })
    const [sql, params] = dataSource.query.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain("v.metadata -> 'placements' ?| $2::text[]")
    expect(sql).toContain('AND e.profile_id = $5::uuid')
    expect(sql).not.toContain('$5::uuid IS NULL')
    expect(params).toEqual([
      KnowledgeEntryKind.TREND,
      ['youtube-shorts'],
      't-valve',
      TREND_SEARCH_LIMIT,
      'p-dqs',
    ])
    expect(hit).toMatchObject({
      entryId: ENTRY_ID,
      version: 2,
      content: '规律正文',
      placement: 'youtube-shorts',
      matchLevel: 'exact',
      topicId: 't-valve',
      topicName: '阀门',
      citation: { entryId: ENTRY_ID, version: 2, title: '爆款规律', sourceUrl: null },
    })
  })

  it('不指定行业时传 null，没有版位或没有结果时返回 null', async () => {
    const dataSource = { query: jest.fn().mockResolvedValue([]) }
    const service = new KnowledgeSearchService(dataSource as never, new MockLlmAdapter())
    const query = {
      placements: ['youtube-shorts'],
      market: 'us',
      language: null,
      profileId: 'p-dqs',
    } as const
    expect(await service.findTrendSummary(query)).toBeNull()
    const [, params] = dataSource.query.mock.calls[0] as [string, unknown[]]
    expect(params[2]).toBeNull()
    expect(params[4]).toBe('p-dqs')
    expect(await service.findTrendSummary({ ...query, placements: [] })).toBeNull()
    expect(dataSource.query).toHaveBeenCalledTimes(1)
  })
})

describe('KnowledgeSearchService.findPlacementPersona', () => {
  it('只查询 persona 类型与给定版位，返回最匹配画像的完整正文与引用', async () => {
    const dataSource = {
      query: jest.fn().mockResolvedValue([
        row({ entryId: 'a', market: 'global', language: null, content: '通用画像' }),
        row({
          entryId: ENTRY_ID,
          version: 3,
          title: 'TikTok 美国画像',
          content: `  ${'字'.repeat(PERSONA_CONTENT_MAX_CHARS + 10)}  `,
        }),
      ]),
    }
    const service = new KnowledgeSearchService(dataSource as never, new MockLlmAdapter())
    const hit = await service.findPlacementPersona({
      placements: ['tiktok-feed'],
      market: 'us',
      language: 'en',
      profileId: 'p-dqs',
    })
    expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining('e.kind = $1'), [
      KnowledgeEntryKind.PERSONA,
      ['tiktok-feed'],
      'p-dqs',
    ])
    expect(hit).toMatchObject({
      entryId: ENTRY_ID,
      version: 3,
      title: 'TikTok 美国画像',
      placement: 'tiktok-feed',
      market: 'us',
      language: 'en',
      matchLevel: 'exact',
      citation: { entryId: ENTRY_ID, version: 3, title: 'TikTok 美国画像', sourceUrl: null },
    })
    expect(Array.from(hit?.content ?? '')).toHaveLength(PERSONA_CONTENT_MAX_CHARS + 1)
    expect(hit?.content.endsWith('…')).toBe(true)
  })

  it('指定归属企业时只取该企业的画像', async () => {
    const dataSource = { query: jest.fn().mockResolvedValue([]) }
    const service = new KnowledgeSearchService(dataSource as never, new MockLlmAdapter())
    await service.findPlacementPersona({
      placements: ['tiktok-feed'],
      market: 'us',
      language: 'en',
      profileId: 'p-dqs',
    })
    const [sql, params] = dataSource.query.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('AND e.profile_id = $3::uuid')
    expect(sql).not.toContain('$3::uuid IS NULL')
    expect(params[2]).toBe('p-dqs')
  })

  it('没有匹配的画像或没有版位时返回 null', async () => {
    const dataSource = { query: jest.fn().mockResolvedValue([]) }
    const service = new KnowledgeSearchService(dataSource as never, new MockLlmAdapter())
    const query = {
      placements: ['tiktok-feed'],
      market: 'us',
      language: 'en',
      profileId: 'p-dqs',
    } as const
    expect(await service.findPlacementPersona(query)).toBeNull()
    expect(await service.findPlacementPersona({ ...query, placements: [] })).toBeNull()
    expect(dataSource.query).toHaveBeenCalledTimes(1)
  })
})

describe('KnowledgeSearchService.findReviewLessons', () => {
  const lessonRow = (overrides: Partial<ReviewLessonRow>): ReviewLessonRow => ({
    entryId: ENTRY_ID,
    version: 2,
    title: '审核经验 · 素材 · 占位须补素材',
    content: '审核经验：占位须补素材\n分组：素材\n规则：缺少实拍图时写待补充占位\n依据：…',
    sourceUrl: null,
    group: 'materials',
    rule: 'Agent 归纳的旧规则',
    ...overrides,
  })

  it('只查询本企业 review-lesson 类型的当前版本，按条数限制，结果附引用', async () => {
    const dataSource = { query: jest.fn().mockResolvedValue([lessonRow({})]) }
    const service = new KnowledgeSearchService(dataSource as never, new MockLlmAdapter())
    const lessons = await service.findReviewLessons({ profileId: PROFILE_ID, limit: 8 })
    const [sql, params] = dataSource.query.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('e.profile_id = $2::uuid')
    expect(sql).toContain('ORDER BY v.created_at DESC')
    expect(params).toEqual([KnowledgeEntryKind.REVIEW_LESSON, PROFILE_ID, 8])
    expect(lessons).toEqual([
      {
        citation: {
          entryId: ENTRY_ID,
          version: 2,
          title: '审核经验 · 素材 · 占位须补素材',
          sourceUrl: null,
        },
        group: 'materials',
        rule: '缺少实拍图时写待补充占位',
      },
    ])
  })

  it('没有企业或条数为 0 时不查询', async () => {
    const dataSource = { query: jest.fn() }
    const service = new KnowledgeSearchService(dataSource as never, new MockLlmAdapter())
    expect(await service.findReviewLessons({ limit: 8 })).toEqual([])
    expect(await service.findReviewLessons({ profileId: PROFILE_ID, limit: 0 })).toEqual([])
    expect(dataSource.query).not.toHaveBeenCalled()
  })

  it('正文没有规则行时用元数据规则，分组不合法或规则为空时丢弃', () => {
    expect(toReviewLessonRef(lessonRow({ content: '人工改写的正文' }))?.rule).toBe(
      'Agent 归纳的旧规则',
    )
    expect(toReviewLessonRef(lessonRow({ group: 'audio' }))).toBeNull()
    expect(toReviewLessonRef(lessonRow({ group: null }))).toBeNull()
    expect(toReviewLessonRef(lessonRow({ content: '无规则', rule: null }))).toBeNull()
  })
})

/**
 * @file mock 适配器测试
 * @description 验证 mock 适配器的确定性与关键约束（向量维度与单位长度、采集结果含重复内容、脚本草稿确定性、画面代码写出目标文件、爆款内容、分版位用户画像与爆款规律总结按 JSON Schema 中的 enum 生成合法输出、企业画像输出合法且确定、审核经验按问题分组归纳且确定、脚本镜头不带视角与三视图设定图生成确定的 PNG、素材需求建议跳过需实拍与待补充事实的镜头、素材图按画幅生成确定的 PNG，模拟发布的幂等、失败比例与随时间增长的视频数据等）。
 */
import { readFile, mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  ALL_SOCIAL_PLACEMENTS,
  EnterpriseProfileContentSchema,
  IntelSourceType,
  isSocialPlacementUrl,
  isSocialPlatformUrl,
  SOCIAL_CONTENT_TAGS_MAX,
  SOCIAL_CONTENT_TAGS_MIN,
  SOCIAL_PLACEMENT_PLATFORM,
  SocialPlacement,
  SocialTrendSummaryAgentSchema,
  type PublishPlacement,
  type PublishPlatform,
} from '@knowframe/shared'
import { sniffImage } from '@utils/image.util'
import { MockAgentAdapter } from '../agent/adapters/mock.adapter'
import { MockCrawlerAdapter } from '../crawler/adapters/mock.adapter'
import { MockLlmAdapter, hashingEmbedding } from '../llm/adapters/mock.adapter'
import { MockPublisherAdapter } from '../publisher/adapters/mock.adapter'

const cosine = (a: number[], b: number[]): number =>
  a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0)

describe('MockLlmAdapter.embed', () => {
  it('返回指定维度的单位向量，且相同文本结果一致', async () => {
    const llm = new MockLlmAdapter()
    const [a, b] = await llm.embed({ texts: ['新品发布会', '新品发布会'], dimensions: 64 })
    expect(a).toHaveLength(64)
    expect(cosine(a!, a!)).toBeCloseTo(1, 6)
    expect(a).toEqual(b)
  })

  it('文本重叠越多相似度越高', () => {
    const base = hashingEmbedding('智能手表续航提升', 256)
    const close = hashingEmbedding('智能手表续航', 256)
    const far = hashingEmbedding('咖啡烘焙技巧', 256)
    expect(cosine(base, close)).toBeGreaterThan(cosine(base, far))
  })

  it('空文本退化为非零向量，避免余弦距离无定义', () => {
    expect(hashingEmbedding('   ', 8)).toEqual([1, 0, 0, 0, 0, 0, 0, 0])
  })
})

describe('MockLlmAdapter.generateText', () => {
  it('带审核意见标记的提示词会得到包含调整说明的文案', async () => {
    const llm = new MockLlmAdapter()
    expect(await llm.generateText({ prompt: '普通需求' })).not.toContain('调整')
    expect(await llm.generateText({ prompt: '【审核意见】字幕错误' })).toContain('调整')
  })
})

describe('MockCrawlerAdapter', () => {
  it('每个关键词返回 limit 条，其中最后一条与第一条内容重复', async () => {
    const docs = await new MockCrawlerAdapter().search({
      keywords: ['手表'],
      sourceType: IntelSourceType.INDUSTRY,
      limit: 3,
    })
    expect(docs).toHaveLength(3)
    expect(docs[2]!.rawContent).toBe(docs[0]!.rawContent)
    expect(new Set(docs.map(d => d.url)).size).toBe(3)
  })
})

describe('MockAgentAdapter', () => {
  const scriptInput = (prompt: string) => ({
    idempotencyKey: 'k',
    prompt,
    outputSchema: { type: 'object' },
    timeoutMs: 1_000,
  })

  it('相同提示词得到相同的脚本草稿，不同提示词结果不同', async () => {
    const agent = new MockAgentAdapter()
    const a = await agent.draftVideoScript(scriptInput('新品手表'))
    const b = await agent.draftVideoScript(scriptInput('新品手表'))
    const c = await agent.draftVideoScript(scriptInput('咖啡机'))
    expect(a).toEqual(b)
    expect(a.draft).not.toEqual(c.draft)
    expect(a.engine).toBe('mock')
    expect(Array.isArray(a.draft.shots)).toBe(true)
  })

  it('authorVideoComposition 写出目标文件（自动创建父目录）', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'knowframe-mock-agent-'))
    try {
      const targetFile = join(dir, 'src', 'Video.tsx')
      await new MockAgentAdapter().authorVideoComposition({
        idempotencyKey: 'k',
        prompt: '编写画面',
        workspaceDir: dir,
        targetFile,
        timeoutMs: 1_000,
      })
      expect(await readFile(targetFile, 'utf8')).toContain('export const Video')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  const videoSchema = (placements: string[]) => ({
    type: 'object',
    properties: {
      videos: {
        type: 'array',
        items: {
          type: 'object',
          properties: { placement: { type: 'string', enum: placements } },
        },
      },
    },
  })

  it('collectSocialVideos 按 schema 中的版位各生成一条链接形态正确的内容，结果确定', async () => {
    const agent = new MockAgentAdapter()
    const input = {
      idempotencyKey: 'k',
      prompt: '爆款内容',
      outputSchema: videoSchema([...ALL_SOCIAL_PLACEMENTS]),
      timeoutMs: 1_000,
    }
    const a = await agent.collectSocialVideos(input)
    expect(await agent.collectSocialVideos(input)).toEqual(a)

    const videos = a.output.videos as Array<Record<string, unknown>>
    expect(videos).toHaveLength(ALL_SOCIAL_PLACEMENTS.length)
    for (const video of videos) {
      const placement = video.placement as SocialPlacement
      expect(isSocialPlacementUrl(placement, String(video.url))).toBe(true)
      const platform = SOCIAL_PLACEMENT_PLATFORM[placement]
      expect(isSocialPlatformUrl(platform, String(video.accountUrl))).toBe(true)
      const tags = video.contentTags as string[]
      expect(tags.length).toBeGreaterThanOrEqual(SOCIAL_CONTENT_TAGS_MIN)
      expect(tags.length).toBeLessThanOrEqual(SOCIAL_CONTENT_TAGS_MAX)
      expect(video.hookSummary).toEqual(expect.any(String))
      expect(video.comments).toBeNull()
      expect(video.dataSource).toBe('search')
    }
    const post = videos.find(v => v.placement === SocialPlacement.INSTAGRAM_POST)
    expect(post?.durationSec).toBeNull()
    expect(new Set(videos.map(v => v.url)).size).toBe(ALL_SOCIAL_PLACEMENTS.length)
  })

  const evidenceSchema = (urls: string[], placements: string[] = []) => ({
    properties: {
      evidence: { items: { properties: { url: { type: 'string', enum: urls } } } },
      placementNotes: { items: { properties: { placement: { enum: placements } } } },
    },
  })

  it('inferAudiencePersona 的依据只取 schema 允许的链接，钩子与节奏偏好随版位变化', async () => {
    const agent = new MockAgentAdapter()
    const infer = (urls: string[]) =>
      agent.inferAudiencePersona({
        idempotencyKey: 'k',
        prompt: '画像',
        outputSchema: evidenceSchema(urls),
        timeoutMs: 1_000,
      })
    const urls = ['https://www.youtube.com/watch?v=a', 'https://www.youtube.com/watch?v=b']
    const result = await infer(urls)
    const evidence = result.output.evidence as Array<{ url: string }>
    expect(evidence.map(e => e.url)).toEqual(urls)
    expect(result.output.confidence).toBe('low')
    expect(String(result.output.summary)).toContain(SocialPlacement.YOUTUBE_VIDEO)

    const shorts = await infer(['https://www.youtube.com/shorts/abc'])
    expect(shorts.output.hookPatterns).not.toEqual(result.output.hookPatterns)
    expect(shorts.output.pacingPreferences).not.toEqual(result.output.pacingPreferences)
  })

  it('summarizeSocialTrends 返回合法的总结，依据与版位取自 schema', async () => {
    const urls = ['https://www.tiktok.com/@a/video/1']
    const result = await new MockAgentAdapter().summarizeSocialTrends({
      idempotencyKey: 'k',
      prompt: '总结',
      outputSchema: evidenceSchema(urls, [SocialPlacement.TIKTOK_FEED]),
      timeoutMs: 1_000,
    })
    const parsed = SocialTrendSummaryAgentSchema.parse(result.output)
    expect(parsed.evidence.map(e => e.url)).toEqual(urls)
    expect(parsed.placementNotes.map(n => n.placement)).toEqual([SocialPlacement.TIKTOK_FEED])
  })

  it('profileEnterprise 取提示词中的官网作为依据，输出合法的企业画像', async () => {
    const result = await new MockAgentAdapter().profileEnterprise({
      idempotencyKey: 'k',
      prompt: '请阅读官网\n官网：https://dqsvalve.com/\n生成画像',
      outputSchema: {},
      timeoutMs: 1_000,
    })
    const parsed = EnterpriseProfileContentSchema.parse(result.output)
    expect(parsed.name).toContain('dqsvalve.com')
    expect(parsed.evidence.map(e => e.url)).toEqual(['https://dqsvalve.com/'])
  })

  it('summarizeReviewLessons 按问题分组归纳，出现两次以上的分组才成为经验且结果确定', async () => {
    const agent = new MockAgentAdapter()
    const input = {
      idempotencyKey: 'k',
      prompt: [
        '- [I1] 分组=materials 严重度=high 类型：缺实拍',
        '- [I2] 分组=script 严重度=medium 类型：钩子弱',
        '- [I3] 分组=materials 严重度=medium 类型：缺参考图',
      ].join('\n'),
      outputSchema: {},
      timeoutMs: 1_000,
    }
    const result = await agent.summarizeReviewLessons(input)
    expect(result).toEqual(await agent.summarizeReviewLessons(input))
    expect(result.output.lessons).toEqual([
      expect.objectContaining({ group: 'materials', issueRefs: ['I1', 'I3'] }),
    ])
  })

  it('脚本草稿的镜头不再指定视角', async () => {
    const { draft } = await new MockAgentAdapter().draftVideoScript(scriptInput('设定图'))
    const shots = draft.shots as Array<Record<string, unknown>>
    expect(shots.length).toBeGreaterThan(0)
    expect(shots.every(shot => !('view' in shot))).toBe(true)
  })

  it('generateProductViews 生成一张确定性的纯色 PNG 设定图，随产品说明与修改意见变化', async () => {
    const agent = new MockAgentAdapter()
    const input = { idempotencyKey: 'k', productDescription: '耳机', timeoutMs: 1_000 }
    const a = await agent.generateProductViews(input)
    const b = await agent.generateProductViews(input)
    expect(a).toEqual(b)
    expect(a.engine).toBe('mock')
    expect(a.image.extension).toBe('png')
    expect(sniffImage(a.image.bytes)?.extension).toBe('png')
    const other = await agent.generateProductViews({ ...input, productDescription: '音箱' })
    expect(other.image.bytes.equals(a.image.bytes)).toBe(false)
    const noted = await agent.generateProductViews({ ...input, note: '更亮' })
    expect(noted.image.bytes.equals(a.image.bytes)).toBe(false)
  })

  it('proposeMaterialNeeds 跳过需实拍与含待补充事实的镜头，名称避开已有参考图且结果确定', async () => {
    const agent = new MockAgentAdapter()
    const shot = (index: number, visual: string) => ({
      index,
      visual,
      caption: '',
      resourceNames: [],
      liveFootage: visual.includes('【需实拍素材】'),
      missingFacts: visual.includes('[待补充：'),
    })
    const input = {
      idempotencyKey: 'k',
      productDescription: '耳机',
      shots: [
        shot(0, '【需实拍素材】工厂车间'),
        shot(1, '城市夜景中佩戴耳机'),
        shot(2, '展示[待补充：认证证书]'),
        shot(3, '办公桌上的耳机'),
      ],
      existingReferenceNames: ['场景参考2'],
      maxItems: 8,
      timeoutMs: 1_000,
    }
    const a = await agent.proposeMaterialNeeds(input)
    expect(a).toEqual(await agent.proposeMaterialNeeds(input))
    expect(a.items.map(item => item.shotIndexes)).toEqual([[1], [3]])
    expect(a.items.map(item => item.name)).toEqual(['场景参考2-2', '场景参考4'])
    expect((await agent.proposeMaterialNeeds({ ...input, maxItems: 1 })).items).toHaveLength(1)
  })

  it('generateMaterialImage 按画幅生成确定性的纯色 PNG，随提示词变化', async () => {
    const agent = new MockAgentAdapter()
    const input = {
      idempotencyKey: 'k',
      prompt: '夜景',
      aspectRatio: '9:16',
      references: [],
      timeoutMs: 1_000,
    }
    const a = await agent.generateMaterialImage(input)
    expect(a).toEqual(await agent.generateMaterialImage(input))
    expect(sniffImage(a.image.bytes)?.extension).toBe('png')
    const other = await agent.generateMaterialImage({ ...input, prompt: '日景' })
    expect(other.image.bytes.equals(a.image.bytes)).toBe(false)
  })
})

describe('MockPublisherAdapter', () => {
  const publishedAt = new Date('2026-01-01T00:00:00.000Z')
  const at = (hours: number) => () => new Date(publishedAt.getTime() + hours * 3_600_000)
  const publishInput = (idempotencyKey: string, placement: PublishPlacement) => ({
    idempotencyKey,
    platform: SOCIAL_PLACEMENT_PLATFORM_OF[placement],
    placement,
    market: 'us' as const,
    title: '阀门',
    caption: 'caption',
    hashtags: ['#valve'],
    video: { bytes: Buffer.from('video'), contentType: 'video/mp4' },
    durationSec: 20,
  })
  const SOCIAL_PLACEMENT_PLATFORM_OF: Record<PublishPlacement, PublishPlatform> = {
    'tiktok-feed': 'tiktok',
    'tiktok-stories': 'tiktok',
    'youtube-shorts': 'youtube',
    'youtube-video': 'youtube',
    'facebook-reels': 'facebook',
    'facebook-stories': 'facebook',
    'instagram-reels': 'instagram',
    'instagram-stories': 'instagram',
  }

  it('相同幂等键得到相同的视频 id 与链接，链接形态符合平台', async () => {
    const adapter = new MockPublisherAdapter({ delayMs: 0, failureRate: 0, now: at(0) })
    const a = await adapter.publish(publishInput('p1-1', 'youtube-shorts'))
    expect(await adapter.publish(publishInput('p1-1', 'youtube-shorts'))).toEqual(a)
    expect(a.externalUrl).toMatch(/^https:\/\/www\.youtube\.com\/shorts\/[\w-]{11}$/)
    expect(a.publishedAt).toEqual(publishedAt)

    const tiktok = await adapter.publish(publishInput('p1-1', 'tiktok-feed'))
    expect(tiktok.externalUrl).toMatch(/^https:\/\/www\.tiktok\.com\/@[\w.]+\/video\/\d{19}$/)
    expect(tiktok.externalId).not.toBe(a.externalId)
  })

  it('按比例模拟不可重试的失败：比例为 1 时必然失败，为 0 时从不失败；空文件直接拒绝', async () => {
    const failing = new MockPublisherAdapter({ delayMs: 0, failureRate: 1 })
    await expect(failing.publish(publishInput('k', 'tiktok-feed'))).rejects.toMatchObject({
      name: 'IntegrationError',
      retryable: false,
    })
    const ok = new MockPublisherAdapter({ delayMs: 0, failureRate: 0 })
    const keys = Array.from({ length: 20 }, (_, i) => `k-${i}`)
    await Promise.all(keys.map(k => ok.publish(publishInput(k, 'tiktok-feed'))))
    const empty = {
      ...publishInput('k', 'tiktok-feed'),
      video: { bytes: Buffer.alloc(0), contentType: 'video/mp4' },
    }
    await expect(ok.publish(empty)).rejects.toMatchObject({ retryable: false })
  })

  it('视频数据同一时刻确定、随时间单调增长，发布瞬间为 0', async () => {
    const metricsAt = (hours: number) =>
      new MockPublisherAdapter({ delayMs: 0, failureRate: 0, now: at(hours) }).fetchMetrics({
        platform: 'tiktok',
        placement: 'tiktok-feed',
        externalId: 'mock-abc',
        publishedAt,
        durationSec: 20,
      })
    const zero = await metricsAt(0)
    expect(zero.views).toBe(0)
    expect(zero.completionRate).toBe(0)

    const series = await Promise.all([0.1, 1, 6, 48].map(metricsAt))
    expect(await metricsAt(6)).toEqual(series[2])
    for (let i = 1; i < series.length; i += 1) {
      expect(series[i]!.views).toBeGreaterThan(series[i - 1]!.views)
      expect(series[i]!.likes).toBeGreaterThanOrEqual(series[i - 1]!.likes)
    }
    const last = series[3]!
    expect(last.likes).toBeLessThan(last.views)
    expect(last.avgWatchSec).toBeGreaterThan(0)
    expect(last.avgWatchSec).toBeLessThanOrEqual(20)
    expect(last.completionRate).toBeGreaterThan(0)
    expect(last.completionRate).toBeLessThan(1)
  })
})

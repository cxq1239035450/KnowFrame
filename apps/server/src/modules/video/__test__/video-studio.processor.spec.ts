/**
 * @file 视频工作室队列处理器测试
 * @description 验证脚本与渲染两步：写脚本前按投放目标与行业取画像、爆款规律并分类型检索知识库，保存引用、发布文案、Hashtag 与创作依据（任一读取失败或检索关闭时照常写脚本）、写回后提交脚本校验；成功时写回脚本或登记成片（存储 key 与 sha256 去重）、过期任务跳过、Agent 或渲染器失败时标记 failed 并抛给队列、不可重试错误转为 UnrecoverableError、未知任务名直接失败。
 */
import { Logger } from '@nestjs/common'
import { UnrecoverableError } from 'bullmq'
import { VideoGenerationStatus, VideoRenderSource } from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockReviewerAdapter } from '@integrations/reviewer/adapters/mock.adapter'
import { IntegrationError } from '@integrations/integration.error'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { sha256 } from '@utils/hash.util'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoRenderEntity } from '../entities/video-render.entity'
import { MockVideoRenderer } from '../media/mock.renderer'
import { SCRIPT_JSON_SCHEMA } from '../studio/script-prompt'
import { VideoScriptReviewService } from '../studio/video-script-review.service'
import { VideoStudioJobService } from '../studio/video-studio-job.service'
import { VideoStudioProcessor } from '../studio/video-studio.processor'
import { FakeQueue, fakeConfig, InMemoryRepository, PNG_BYTES } from './video-studio.fakes'

const ENTRY_ID = '11111111-1111-4111-8111-111111111111'

const knowledgeHit = {
  entryId: ENTRY_ID,
  version: 2,
  title: '降噪耳机卖点',
  excerpt: '主动降噪\n续航 30 小时',
  score: 0.9,
  citation: {
    entryId: ENTRY_ID,
    version: 2,
    title: '降噪耳机卖点',
    sourceUrl: 'https://example.com/a',
  },
}

const PERSONA_ID = '22222222-2222-4222-8222-222222222222'
const TREND_ID = '33333333-3333-4333-8333-333333333333'
const TOPIC_ID = '44444444-4444-4444-8444-444444444444'

const intelHit = (entryId: string, title: string, content: string) => ({
  entryId,
  version: 1,
  title,
  content,
  placement: 'tiktok-feed',
  market: 'global',
  language: 'en',
  matchLevel: 'exact',
  topicId: TOPIC_ID,
  topicName: '耳机',
  citation: { entryId, version: 1, title, sourceUrl: null },
})
const personaHit = intelHit(PERSONA_ID, '耳机 · TikTok 画像', '通勤上班族')
const trendHit = intelHit(TREND_ID, '耳机 · 爆款规律', '前 2 秒展示降噪前后对比')

const generationRow = (
  overrides: Partial<VideoGenerationEntity>,
): Partial<VideoGenerationEntity> => ({
  status: VideoGenerationStatus.SCRIPTING,
  failedStage: null,
  error: null,
  inputText: '新品  耳机\n降噪',
  imageKey: null,
  imageContentType: null,
  durationSec: 10,
  aspectRatio: '9:16',
  placement: 'tiktok-feed',
  market: 'global',
  outputLanguage: 'en',
  topicId: null,
  title: null,
  imageDescription: null,
  script: null,
  shots: [],
  videoPrompt: null,
  negativePrompt: null,
  publishCopy: null,
  hashtags: [],
  creativeBasis: null,
  scriptEngine: null,
  renderEngine: null,
  renderId: 'old-render',
  attempt: 1,
  citations: [],
  personaCitation: null,
  trendCitation: null,
  scriptReviewStatus: null,
  scriptReviewScorecard: null,
  scriptReviewError: null,
  scriptReviewAttempt: 0,
  scriptReviewUpdatedAt: null,
  ...overrides,
})

const rendering = (overrides: Partial<VideoGenerationEntity> = {}) =>
  generationRow({
    status: VideoGenerationStatus.RENDERING,
    attempt: 2,
    title: '新品',
    script: '脚本',
    shots: [{ startSec: 0, endSec: 10, visual: 'v', caption: 'c' }],
    videoPrompt: 'prompt',
    renderId: null,
    ...overrides,
  })

const job = (
  name: string,
  data: { generationId: string; attempt: number; revisionNote?: string },
) => ({ name, id: `${data.generationId}-${name}-${data.attempt}`, data }) as never

describe('VideoStudioProcessor', () => {
  let generations: InMemoryRepository<VideoGenerationEntity>
  let renders: InMemoryRepository<VideoRenderEntity>
  let agent: MockAgentAdapter
  let renderer: MockVideoRenderer
  let storage: MockStorageAdapter
  let reviewQueue: FakeQueue
  let knowledgeSearch: {
    search: jest.Mock
    findPlacementPersona: jest.Mock
    findTrendSummary: jest.Mock
  }
  let processor: VideoStudioProcessor

  const createProcessor = (topK: number): VideoStudioProcessor => {
    const scriptReview = new VideoScriptReviewService(
      generations as never,
      reviewQueue as never,
      new MockReviewerAdapter(),
      fakeConfig({}),
      new FakeQueue() as never,
    )
    const jobService = new VideoStudioJobService(
      generations as never,
      renders as never,
      agent,
      renderer,
      storage,
      fakeConfig({ VIDEO_SCRIPT_KNOWLEDGE_TOP_K: topK }),
      knowledgeSearch as never,
      scriptReview,
    )
    return new VideoStudioProcessor(jobService)
  }

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    renders = new InMemoryRepository<VideoRenderEntity>()
    agent = new MockAgentAdapter()
    renderer = new MockVideoRenderer()
    storage = new MockStorageAdapter()
    reviewQueue = new FakeQueue()
    knowledgeSearch = {
      search: jest.fn(async () => [knowledgeHit]),
      findPlacementPersona: jest.fn(async () => null),
      findTrendSummary: jest.fn(async () => null),
    }
    processor = createProcessor(3)
  })

  afterEach(() => jest.restoreAllMocks())

  describe('脚本', () => {
    it('调用 Agent 写脚本，规整后写回并清空旧成片', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(generationRow({}))
      const data = { generationId: row.id, attempt: 1 }

      await expect(processor.process(job(JobName.STUDIO_SCRIPT, data))).resolves.toEqual({
        generationId: row.id,
        skipped: false,
      })

      expect(draft).toHaveBeenCalledWith(
        expect.objectContaining({
          idempotencyKey: `${row.id}-${JobName.STUDIO_SCRIPT}-1`,
          outputSchema: SCRIPT_JSON_SCHEMA,
          timeoutMs: 1234,
          image: undefined,
        }),
      )
      const saved = generations.rows.get(row.id)
      expect(saved).toMatchObject({
        status: VideoGenerationStatus.SCRIPTED,
        scriptEngine: 'mock',
        renderId: null,
        error: null,
      })
      expect(saved?.title).toMatch(/^模拟脚本 /)
      expect(saved?.shots.at(0)?.startSec).toBe(0)
      expect(saved?.shots.at(-1)?.endSec).toBe(10)
    })

    it('写脚本前分类型检索知识库并去重，把命中资料编号注入提示词，写回引用并提交脚本校验', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(generationRow({}))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))

      expect(knowledgeSearch.search).toHaveBeenCalledWith({
        query: expect.stringContaining('新品  耳机'),
        topK: 3,
        kinds: ['source', 'work'],
      })
      expect(knowledgeSearch.search).toHaveBeenCalledWith({
        query: expect.stringContaining('新品  耳机'),
        topK: 2,
        kinds: ['analysis'],
      })
      const prompt = draft.mock.calls[0]?.[0].prompt ?? ''
      expect(prompt).toContain('<知识库资料>')
      expect(prompt).toContain('[K1] 降噪耳机卖点（https://example.com/a）：主动降噪 续航 30 小时')
      expect(prompt).toContain('不要编造')
      expect(generations.rows.get(row.id)).toMatchObject({
        citations: [knowledgeHit.citation],
        personaCitation: null,
        trendCitation: null,
        creativeBasis: expect.objectContaining({ refs: ['K1'] }),
        scriptReviewStatus: 'pending',
        scriptReviewAttempt: 1,
      })
      expect(reviewQueue.add).toHaveBeenCalledWith(
        JobName.STUDIO_SCRIPT_REVIEW,
        { generationId: row.id, reviewAttempt: 1 },
        expect.objectContaining({ jobId: `${row.id}-script-review-1` }),
      )
    })

    it('按投放版位、市场、输出语言与行业取画像和爆款规律，注入 [P1]/[T1] 并写回引用、发布文案与 Hashtag', async () => {
      knowledgeSearch.findPlacementPersona.mockResolvedValue(personaHit)
      knowledgeSearch.findTrendSummary.mockResolvedValue(trendHit)
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(
        generationRow({ topicId: TOPIC_ID, placement: 'instagram-reels' }),
      )
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))

      const query = {
        placements: ['instagram-reels', 'instagram-post'],
        market: 'global',
        language: 'en',
        topicId: TOPIC_ID,
      }
      expect(knowledgeSearch.findPlacementPersona).toHaveBeenCalledWith(query)
      expect(knowledgeSearch.findTrendSummary).toHaveBeenCalledWith(query)
      const prompt = draft.mock.calls[0]?.[0].prompt ?? ''
      expect(prompt).toContain('[P1] 耳机 · TikTok 画像（行业：耳机；')
      expect(prompt).toContain('[T1] 耳机 · 爆款规律（行业：耳机；')
      const saved = generations.rows.get(row.id)
      expect(saved).toMatchObject({
        personaCitation: personaHit.citation,
        trendCitation: trendHit.citation,
        creativeBasis: { hookPattern: '痛点提问', refs: ['P1', 'T1', 'K1'] },
      })
      expect(saved?.publishCopy).toMatch(/^模拟发布文案/)
      expect(saved?.hashtags[0]).toBe('#mock')
    })

    it('画像或爆款规律读取失败时照常写脚本，对应引用为空', async () => {
      knowledgeSearch.findPlacementPersona.mockRejectedValue(new Error('db down'))
      knowledgeSearch.findTrendSummary.mockResolvedValue(trendHit)
      const row = generations.seed(generationRow({ personaCitation: personaHit.citation }))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.SCRIPTED,
        personaCitation: null,
        trendCitation: trendHit.citation,
      })
    })

    it('知识库检索失败时照常写脚本，引用为空', async () => {
      jest.spyOn(Logger.prototype, 'warn').mockImplementation()
      knowledgeSearch.search.mockRejectedValue(new Error('embedding down'))
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(generationRow({ citations: [knowledgeHit.citation] }))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))

      expect(draft.mock.calls[0]?.[0].prompt).not.toContain('<知识库资料>')
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.SCRIPTED,
        citations: [],
      })
    })

    it('TOP_K 为 0 或只有参考图片没有文案时不检索知识库', async () => {
      const disabled = createProcessor(0)
      const first = generations.seed(generationRow({}))
      await disabled.process(job(JobName.STUDIO_SCRIPT, { generationId: first.id, attempt: 1 }))

      await storage.put({ key: 'img.png', body: PNG_BYTES, contentType: 'image/png' })
      const imageOnly = generations.seed(generationRow({ inputText: null, imageKey: 'img.png' }))
      await processor.process(
        job(JobName.STUDIO_SCRIPT, { generationId: imageOnly.id, attempt: 1 }),
      )
      expect(knowledgeSearch.search).not.toHaveBeenCalled()
    })

    it('有参考图片时把图片交给 Agent，带修改意见时附上一版脚本', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      await storage.put({ key: 'img.png', body: PNG_BYTES, contentType: 'image/png' })
      const row = generations.seed(generationRow({ imageKey: 'img.png', script: '旧脚本' }))

      await processor.process(
        job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1, revisionNote: '更快' }),
      )

      const call = draft.mock.calls[0]?.[0]
      expect(call?.image).toEqual({ bytes: PNG_BYTES, extension: 'png' })
      expect(call?.prompt).toContain('已附上一张参考图片')
      expect(call?.prompt).toContain('旧脚本')
      expect(call?.prompt).toContain('更快')
    })

    it('attempt 或状态与任务数据不一致时跳过过期任务', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(generationRow({ attempt: 2 }))
      await expect(
        processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 })),
      ).resolves.toEqual({ generationId: row.id, skipped: true })
      expect(draft).not.toHaveBeenCalled()
      expect(reviewQueue.add).not.toHaveBeenCalled()
      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.SCRIPTING)
    })

    it('Agent 失败时标记 failed/script 并抛出错误', async () => {
      jest.spyOn(agent, 'draftVideoScript').mockRejectedValue(new Error('agent timeout'))
      const row = generations.seed(generationRow({}))
      await expect(
        processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 })),
      ).rejects.toThrow('agent timeout')
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.FAILED,
        failedStage: 'script',
        error: 'agent timeout',
      })
    })

    it('Agent 返回不可用的草稿时同样标记失败；不可重试的外部错误转为 UnrecoverableError', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      draft.mockResolvedValueOnce({ draft: { title: 't' }, engine: 'mock', durationMs: 0 })
      const row = generations.seed(generationRow({}))
      await expect(
        processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 })),
      ).rejects.toThrow('脚本结果缺少 script')
      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.FAILED)

      draft.mockRejectedValueOnce(new IntegrationError('agent', 'bad request', false))
      const other = generations.seed(generationRow({}))
      await expect(
        processor.process(job(JobName.STUDIO_SCRIPT, { generationId: other.id, attempt: 1 })),
      ).rejects.toBeInstanceOf(UnrecoverableError)
    })
  })

  describe('渲染', () => {
    it('渲染成片，写入按生成任务与 attempt 组织的存储 key，登记成片并写回', async () => {
      const render = jest.spyOn(renderer, 'render')
      const row = generations.seed(rendering())

      const result = await processor.process(
        job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2 }),
      )

      expect(render).toHaveBeenCalledWith(
        expect.objectContaining({
          jobKey: `${row.id}-${JobName.STUDIO_RENDER}-2`,
          title: '新品',
          durationSec: 10,
          platform: expect.objectContaining({ label: 'TikTok / TikTok 信息流（For You）' }),
          language: { id: 'en', label: 'English' },
        }),
      )
      const [saved] = [...renders.rows.values()]
      const key = `video-studio/renders/${row.id}/attempt-2.mp4`
      expect(saved).toMatchObject({
        source: VideoRenderSource.GENERATED,
        generationId: row.id,
        title: '新品',
        topic: '新品 耳机 降噪',
        storageKey: key,
        contentType: 'video/mp4',
        width: 720,
        height: 1280,
        renderEngine: 'mock',
      })
      const stored = await storage.get(key)
      expect(stored).not.toBeNull()
      expect(saved?.sha256).toBe(sha256(stored ?? Buffer.alloc(0)))
      expect(saved?.bytes).toBe(stored?.length)
      expect(result).toEqual({ generationId: row.id, skipped: false, renderId: saved?.id })
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.RENDERED,
        renderId: saved?.id,
        renderEngine: 'mock',
      })
    })

    it('相同内容的成片已存在时复用，不重复写入存储', async () => {
      const row = generations.seed(rendering())
      const clip = await renderer.render({
        jobKey: 'x',
        title: '新品',
        durationSec: 10,
        aspectRatio: '9:16',
        shots: [{ startSec: 0, endSec: 10, visual: 'v', caption: 'c' }],
        videoPrompt: 'prompt',
      })
      const existing = renders.seed({ sha256: sha256(clip.video), storageKey: 'existing.mp4' })
      const put = jest.spyOn(storage, 'put')

      await processor.process(job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2 }))

      expect(renders.rows.size).toBe(1)
      expect(put).not.toHaveBeenCalled()
      expect(generations.rows.get(row.id)?.renderId).toBe(existing.id)
    })

    it('渲染器失败时标记 failed/video 并抛出错误', async () => {
      jest.spyOn(renderer, 'render').mockRejectedValue(new Error('ffmpeg exited with 1'))
      const row = generations.seed(rendering())
      await expect(
        processor.process(job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2 })),
      ).rejects.toThrow('ffmpeg exited with 1')
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.FAILED,
        failedStage: 'video',
        error: 'ffmpeg exited with 1',
      })
      expect(renders.rows.size).toBe(0)
    })

    it('参考图片在存储中丢失时标记失败', async () => {
      const row = generations.seed(rendering({ imageKey: 'missing.png' }))
      await expect(
        processor.process(job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2 })),
      ).rejects.toThrow('参考图片不存在')
      expect(generations.rows.get(row.id)?.failedStage).toBe('video')
    })
  })

  it('未知任务名直接失败且不重试', async () => {
    await expect(
      processor.process(job('unknown', { generationId: 'g', attempt: 1 })),
    ).rejects.toBeInstanceOf(UnrecoverableError)
  })
})

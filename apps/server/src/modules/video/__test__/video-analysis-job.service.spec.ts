/**
 * @file 视频分析执行与校验测试
 * @description 验证分析任务的执行（按镜头抽帧 → Agent 按所选补充维度分析 → 回写 analyzed 与关键帧时间点 → 提交校验并发布分析完成事件）、按链接分析时先下载视频并写入存储（重新分析复用已下载文件；已有的是 mock 样例视频而切换到真实下载后重新下载；下载到的不是视频时失败）、过期任务跳过、分析失败标记 failed，以及分析校验的执行（用分析时的关键帧时间点与平台数据组织材料 → bot 评分表 → 提交入库审批（沿用分析任务所属企业，原企业不可用时跳过提交、校验照常完成） → 回写评分表与候选 id；早期结果没有运镜也能校验；重新分析的结果按分析次数作为新候选）、校验期间分析被重新提交时作废本次校验、候选提交失败时不标记完成、过期校验跳过与重试耗尽后标记 failed。
 */
import { Logger } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import {
  BotReviewStatus,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  SCORECARD_DIMENSIONS,
  ScorecardSubject,
  VideoAnalysisAspect,
  VideoAnalysisOrigin,
  type VideoAnalysisReference,
  type VideoAnalysisResult,
  VideoAnalysisStatus,
} from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockReviewerAdapter } from '@integrations/reviewer/adapters/mock.adapter'
import type { PutObjectInput } from '@integrations/storage/storage.port'
import { MockVideoDownloadAdapter } from '@integrations/video-download/adapters/mock.adapter'
import type { VideoDownloadPort } from '@integrations/video-download/video-download.port'
import { normalizeAnalysisResult } from '../analysis/analysis-normalize'
import { VideoAnalysisJobService } from '../analysis/video-analysis-job.service'
import { VideoAnalysisReviewService } from '../analysis/video-analysis-review.service'
import { VideoAnalysisProcessor } from '../analysis/video-analysis.processor'
import type { ExtractFramesInput, ExtractFramesResult } from '../analysis/video-frame-extractor'
import type { VideoAnalysisEntity } from '../entities/video-analysis.entity'
import { VideoReviewProcessor } from '../review/video-review.processor'
import { VideoEvent } from '../video.events'
import { analysisResultSample } from './video-analysis.fixtures'
import { FakeQueue, fakeConfig, InMemoryRepository, MP4_BYTES } from './video-studio.fakes'

const RESULT: VideoAnalysisResult = normalizeAnalysisResult(analysisResultSample(), 10)

const STORAGE_KEY = 'video-analysis/a/source.mp4'

const analysisRow = (
  overrides: Partial<VideoAnalysisEntity> = {},
): Partial<VideoAnalysisEntity> => ({
  title: '参考视频',
  sourceUrl: 'https://example.com/v',
  note: '看开场',
  origin: VideoAnalysisOrigin.UPLOAD,
  socialVideoId: null,
  aspects: [VideoAnalysisAspect.AUDIOVISUAL, VideoAnalysisAspect.VIRALITY],
  reference: null,
  frameTimes: null,
  storageKey: STORAGE_KEY,
  contentType: 'video/mp4',
  bytes: MP4_BYTES.length,
  sha256: 'hash',
  mediaSimulated: false,
  durationSec: null,
  width: null,
  height: null,
  status: VideoAnalysisStatus.ANALYZING,
  error: null,
  engine: null,
  result: null,
  attempt: 1,
  reviewStatus: null,
  reviewScorecard: null,
  reviewError: null,
  reviewAttempt: 0,
  reviewUpdatedAt: null,
  candidateId: null,
  ...overrides,
})

const analyzedRow = (overrides: Partial<VideoAnalysisEntity> = {}): Partial<VideoAnalysisEntity> =>
  analysisRow({
    status: VideoAnalysisStatus.ANALYZED,
    durationSec: 10,
    width: 1080,
    height: 1920,
    frameTimes: [1, 4.2, 8],
    engine: 'mock',
    result: RESULT,
    reviewStatus: BotReviewStatus.PENDING,
    reviewAttempt: 1,
    ...overrides,
  })

const runJob = (data: { analysisId: string; attempt: number }) =>
  ({
    name: JobName.ANALYSIS_RUN,
    id: `${data.analysisId}-run-${data.attempt}`,
    data: { ...data, workspaceId: '00000000-0000-4000-8000-000000000001' },
    attemptsMade: 0,
    opts: { attempts: 1 },
  }) as never

const reviewJob = (data: { analysisId: string; reviewAttempt: number }, attemptsMade = 0) =>
  ({
    name: JobName.ANALYSIS_REVIEW,
    id: `${data.analysisId}-review-${data.reviewAttempt}`,
    data: { ...data, workspaceId: '00000000-0000-4000-8000-000000000001' },
    attemptsMade,
    opts: { attempts: 2 },
  }) as never

describe('视频分析执行与校验', () => {
  let analyses: InMemoryRepository<VideoAnalysisEntity>
  let reviewQueue: FakeQueue
  let storage: Map<string, Buffer>
  let agent: MockAgentAdapter
  let downloader: MockVideoDownloadAdapter
  let reviewer: MockReviewerAdapter
  let extract: jest.Mock<Promise<ExtractFramesResult>, [ExtractFramesInput]>
  let candidates: { submit: jest.Mock }
  let reviewService: VideoAnalysisReviewService
  let analysisProcessor: VideoAnalysisProcessor
  let reviewProcessor: VideoReviewProcessor
  let enterpriseProfiles: {
    resolveContentForPrompt: jest.Mock
    resolveContentOrNull: jest.Mock
    resolveKnowledgeOwner: jest.Mock
  }
  const PROFILE_ID = '00000000-0000-4000-8000-000000000001'
  const OWNER_PROFILE_ID = '00000000-0000-4000-8000-0000000000e1'
  /** 最小可用的企业画像内容，验证画像要点进入分析提示词 */
  const profileContent = () => ({
    name: 'DQSV',
    summary: '工业阀门制造商',
    industry: '工业阀门制造',
    products: [{ name: '单座控制阀', category: '控制阀', description: '' }],
    applications: ['油气'],
    targetCustomers: ['EPC 采购'],
    sellingPoints: ['按项目选型'],
    markets: ['全球'],
    keywords: ['control valve'],
    hashtags: ['#valve'],
    wantedContent: ['工厂生产与测试'],
    excludedContent: ['家装水管 DIY'],
    confidence: 'high',
    evidence: [],
  })
  let processorWith: (port: VideoDownloadPort) => VideoAnalysisProcessor
  let events: EventEmitter2

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    analyses = new InMemoryRepository<VideoAnalysisEntity>()
    reviewQueue = new FakeQueue()
    storage = new Map([[STORAGE_KEY, MP4_BYTES]])
    agent = new MockAgentAdapter()
    events = new EventEmitter2()
    downloader = new MockVideoDownloadAdapter()
    reviewer = new MockReviewerAdapter()
    extract = jest.fn<Promise<ExtractFramesResult>, [ExtractFramesInput]>(async () => ({
      probe: { durationSec: 10, width: 1080, height: 1920 },
      shots: [
        { startSec: 0, endSec: 5 },
        { startSec: 5, endSec: 10 },
      ],
      frames: [
        {
          timeSec: 2.5,
          shot: 0,
          role: 'middle' as const,
          image: { bytes: Buffer.from([1]), extension: 'jpg' as const },
        },
        {
          timeSec: 7.5,
          shot: 1,
          role: 'middle' as const,
          image: { bytes: Buffer.from([2]), extension: 'jpg' as const },
        },
      ],
    }))
    candidates = {
      submit: jest.fn(async (inputs: { sourceKey: string }[]) => ({
        created: 1,
        candidateIds: new Map(inputs.map(input => [input.sourceKey, 'candidate-1'])),
      })),
    }
    const config = fakeConfig({
      VIDEO_ANALYSIS_TIMEOUT_MS: 9000,
      VIDEO_ANALYSIS_FRAME_COUNT: 2,
      VIDEO_ANALYSIS_MAX_FRAMES: 6,
      VIDEO_ANALYSIS_SCENE_THRESHOLD: 0.3,
      VIDEO_DOWNLOAD_TIMEOUT_MS: 7000,
      RAKAZO_REVIEW_TIMEOUT_MS: 4321,
    })
    enterpriseProfiles = {
      resolveContentForPrompt: jest.fn(async () => null),
      resolveContentOrNull: jest.fn(async () => null),
      resolveKnowledgeOwner: jest.fn(async (id: string | null) => id ?? OWNER_PROFILE_ID),
    }
    reviewService = new VideoAnalysisReviewService(
      analyses as never,
      reviewQueue as never,
      reviewer,
      candidates as never,
      config,
      enterpriseProfiles as never,
    )
    const storagePort = {
      put: async (input: PutObjectInput) => {
        storage.set(input.key, input.body)
        return { key: input.key }
      },
      get: async (key: string) => storage.get(key) ?? null,
      putFile: jest.fn(),
      stat: jest.fn(),
      getStream: jest.fn(),
    }
    processorWith = port =>
      new VideoAnalysisProcessor(
        new VideoAnalysisJobService(
          analyses as never,
          agent,
          storagePort,
          port,
          { extract } as never,
          reviewService,
          config,
          events,
          enterpriseProfiles as never,
        ),
      )
    analysisProcessor = processorWith(downloader)
    reviewProcessor = new VideoReviewProcessor({} as never, reviewService, {} as never)
  })

  afterEach(() => jest.restoreAllMocks())

  it('按镜头抽帧后交给 Agent 分析，回写 analyzed 与关键帧时间点并提交第一次校验', async () => {
    const analyzeVideo = jest.spyOn(agent, 'analyzeVideo')
    const analyzed = jest.fn()
    events.on(VideoEvent.ANALYSIS_ANALYZED, analyzed)
    const download = jest.spyOn(downloader, 'download')
    const row = analyses.seed(analysisRow())

    await expect(
      analysisProcessor.process(runJob({ analysisId: row.id, attempt: 1 })),
    ).resolves.toEqual({ analysisId: row.id, skipped: false })

    expect(extract).toHaveBeenCalledWith({
      jobKey: `${row.id}-run-1`,
      video: MP4_BYTES,
      extension: 'mp4',
      minFrames: 2,
      maxFrames: 6,
      sceneThreshold: 0.3,
    })
    expect(download).not.toHaveBeenCalled()
    expect(analyzeVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `${row.id}-run-1`,
        timeoutMs: 9000,
        frames: [expect.objectContaining({ extension: 'jpg' }), expect.anything()],
        prompt: expect.stringContaining('第 2 张：0:07.5（镜头 2中段）'),
      }),
    )
    const outputSchema = analyzeVideo.mock.calls[0]?.[0].outputSchema as {
      properties: { aspects: { items: { properties: { aspect: { enum: string[] } } } } }
    }
    expect(outputSchema.properties.aspects.items.properties.aspect.enum).toEqual([
      'audiovisual',
      'virality',
    ])
    const saved = analyses.rows.get(row.id)
    expect(saved).toMatchObject({
      status: VideoAnalysisStatus.ANALYZED,
      durationSec: 10,
      width: 1080,
      height: 1920,
      frameTimes: [2.5, 7.5],
      error: null,
      reviewStatus: BotReviewStatus.PENDING,
      reviewAttempt: 1,
    })
    expect(saved?.result?.script.structure.length).toBeGreaterThan(0)
    expect(saved?.result?.cameraWork?.summary).toBeTruthy()
    expect(saved?.result?.aspects?.map(item => item.aspect)).toEqual(['audiovisual', 'virality'])
    expect(saved?.result?.tags.length).toBeGreaterThanOrEqual(10)
    expect(reviewQueue.jobs.map(job => job.opts.jobId)).toEqual([`${row.id}-review-1`])
    expect(analyzed).toHaveBeenCalledWith({ analysisId: row.id, socialVideoId: null })
  })

  it('结合分析指定的企业画像：提示词带画像要点', async () => {
    enterpriseProfiles.resolveContentOrNull.mockResolvedValue(profileContent())
    const analyzeVideo = jest.spyOn(agent, 'analyzeVideo')
    const row = analyses.seed(analysisRow({ profileId: PROFILE_ID }))

    await analysisProcessor.process(runJob({ analysisId: row.id, attempt: 1 }))

    expect(enterpriseProfiles.resolveContentOrNull).toHaveBeenCalledWith(PROFILE_ID)
    expect(analyzeVideo).toHaveBeenCalledWith(
      expect.objectContaining({ prompt: expect.stringContaining('<企业画像>') }),
    )
    expect(analyzeVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: expect.stringContaining('企业：DQSV（工业阀门制造）'),
      }),
    )
  })

  it('按链接分析时先下载视频写入存储，重新分析复用已下载的文件', async () => {
    const download = jest.spyOn(downloader, 'download')
    const row = analyses.seed(
      analysisRow({
        origin: VideoAnalysisOrigin.SOCIAL,
        sourceUrl: 'https://www.tiktok.com/@a/video/1',
        storageKey: null,
        contentType: null,
        bytes: null,
        sha256: null,
      }),
    )

    await expect(
      analysisProcessor.process(runJob({ analysisId: row.id, attempt: 1 })),
    ).resolves.toEqual({ analysisId: row.id, skipped: false })

    expect(download).toHaveBeenCalledWith({
      url: 'https://www.tiktok.com/@a/video/1',
      maxBytes: 100 * 1024 * 1024,
      timeoutMs: 7000,
      jobKey: `${row.id}-run-1`,
    })
    const storageKey = `video-analysis/${row.id}/source.mp4`
    const saved = analyses.rows.get(row.id)
    expect(saved).toMatchObject({
      status: VideoAnalysisStatus.ANALYZED,
      storageKey,
      contentType: 'video/mp4',
    })
    expect(saved?.bytes).toBe(storage.get(storageKey)?.length)
    expect(saved?.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(saved?.mediaSimulated).toBe(true)
    expect(extract).toHaveBeenCalledWith(
      expect.objectContaining({ video: storage.get(storageKey), extension: 'mp4' }),
    )

    analyses.rows.set(row.id, { ...saved!, status: VideoAnalysisStatus.ANALYZING, attempt: 2 })
    await analysisProcessor.process(runJob({ analysisId: row.id, attempt: 2 }))
    expect(download).toHaveBeenCalledTimes(1)
  })

  it('已有的是 mock 样例视频时，切换到真实下载后重新分析会重新下载；真实视频直接复用', async () => {
    const real = {
      engine: { id: 'ytdlp', label: 'yt-dlp' },
      simulated: false,
      download: jest.fn(async () => ({ bytes: MP4_BYTES, extension: 'mp4' })),
    }
    const processor = processorWith(real)
    const simulated = analyses.seed(
      analysisRow({
        origin: VideoAnalysisOrigin.SOCIAL,
        sourceUrl: 'https://www.youtube.com/shorts/abc',
        storageKey: 'video-analysis/s/source.mp4',
        sha256: 'mock-hash',
        mediaSimulated: true,
        attempt: 2,
      }),
    )
    storage.set('video-analysis/s/source.mp4', Buffer.from('sample'))

    await processor.process(runJob({ analysisId: simulated.id, attempt: 2 }))

    expect(real.download).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://www.youtube.com/shorts/abc' }),
    )
    const storageKey = `video-analysis/${simulated.id}/source.mp4`
    expect(storage.get(storageKey)).toBe(MP4_BYTES)
    expect(analyses.rows.get(simulated.id)).toMatchObject({
      status: VideoAnalysisStatus.ANALYZED,
      storageKey,
      mediaSimulated: false,
      bytes: MP4_BYTES.length,
    })
    expect(extract).toHaveBeenCalledWith(expect.objectContaining({ video: MP4_BYTES }))

    const downloaded = analyses.seed(
      analysisRow({ origin: VideoAnalysisOrigin.LINK, sourceUrl: 'https://example.com/v' }),
    )
    await processor.process(runJob({ analysisId: downloaded.id, attempt: 1 }))
    expect(real.download).toHaveBeenCalledTimes(1)
  })

  it('下载失败或下载到的不是视频时标记 failed', async () => {
    const linkRow = {
      sourceUrl: 'https://example.com/v',
      storageKey: null,
      contentType: null,
      bytes: null,
      sha256: null,
    }
    jest.spyOn(downloader, 'download').mockResolvedValueOnce({
      bytes: Buffer.from('<html></html>'),
      extension: 'mp4',
    })
    const html = analyses.seed(analysisRow(linkRow))
    await expect(
      analysisProcessor.process(runJob({ analysisId: html.id, attempt: 1 })),
    ).rejects.toThrow('不是 MP4、MOV 或 WebM 视频')
    expect(analyses.rows.get(html.id)).toMatchObject({
      status: VideoAnalysisStatus.FAILED,
      storageKey: null,
    })

    const missing = analyses.seed(analysisRow({ ...linkRow, sourceUrl: 'https://gone.invalid/v' }))
    await expect(
      analysisProcessor.process(runJob({ analysisId: missing.id, attempt: 1 })),
    ).rejects.toThrow()
    expect(analyses.rows.get(missing.id)?.status).toBe(VideoAnalysisStatus.FAILED)
    expect(extract).not.toHaveBeenCalled()
  })

  it('attempt 或状态不一致的过期任务直接跳过', async () => {
    const stale = analyses.seed(analysisRow({ attempt: 2 }))
    const done = analyses.seed(analysisRow({ status: VideoAnalysisStatus.FAILED }))
    for (const row of [stale, done]) {
      await expect(
        analysisProcessor.process(runJob({ analysisId: row.id, attempt: 1 })),
      ).resolves.toEqual({ analysisId: row.id, skipped: true })
    }
    expect(extract).not.toHaveBeenCalled()
  })

  it('Agent 结果不可用或抽帧失败时标记 failed 并抛给队列', async () => {
    jest.spyOn(agent, 'analyzeVideo').mockResolvedValueOnce({
      output: { summary: '' },
      engine: 'mock',
      durationMs: 1,
    } as never)
    const bad = analyses.seed(analysisRow())
    await expect(
      analysisProcessor.process(runJob({ analysisId: bad.id, attempt: 1 })),
    ).rejects.toThrow()
    expect(analyses.rows.get(bad.id)?.status).toBe(VideoAnalysisStatus.FAILED)

    extract.mockRejectedValueOnce(new Error('ffprobe 退出码 1'))
    const broken = analyses.seed(analysisRow())
    await expect(
      analysisProcessor.process(runJob({ analysisId: broken.id, attempt: 1 })),
    ).rejects.toThrow('ffprobe 退出码 1')
    expect(analyses.rows.get(broken.id)).toMatchObject({
      status: VideoAnalysisStatus.FAILED,
      error: 'ffprobe 退出码 1',
    })
    expect(reviewQueue.jobs).toHaveLength(0)
  })

  it('校验：bot 评分后提交入库审批，回写评分表与候选 id', async () => {
    const review = jest.spyOn(reviewer, 'review')
    const row = analyses.seed(analyzedRow())

    await expect(
      reviewProcessor.process(reviewJob({ analysisId: row.id, reviewAttempt: 1 })),
    ).resolves.toEqual({ id: row.id, skipped: false, candidateId: 'candidate-1' })

    expect(review).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `${row.id}-review-1`,
        subject: ScorecardSubject.VIDEO_ANALYSIS,
        dimensions: SCORECARD_DIMENSIONS[ScorecardSubject.VIDEO_ANALYSIS],
        timeoutMs: 4321,
        material: expect.stringContaining('3 张关键帧（时间点：0:01.0、0:04.2、0:08.0）'),
      }),
    )
    expect(candidates.submit).toHaveBeenCalledWith([
      expect.objectContaining({
        source: KnowledgeCandidateSource.VIDEO_ANALYSIS,
        sourceRef: row.id,
        sourceKey: `video-analysis:${row.id}`,
        kind: KnowledgeEntryKind.ANALYSIS,
        title: '视频分析：参考视频',
        category: 'video-analysis',
        sourceUrl: 'https://example.com/v',
        profileId: OWNER_PROFILE_ID,
        scorecard: expect.objectContaining({ subject: ScorecardSubject.VIDEO_ANALYSIS }),
      }),
    ])
    expect(analyses.rows.get(row.id)).toMatchObject({
      reviewStatus: BotReviewStatus.COMPLETED,
      reviewError: null,
      candidateId: 'candidate-1',
    })
    expect(analyses.rows.get(row.id)?.reviewScorecard?.subject).toBe(
      ScorecardSubject.VIDEO_ANALYSIS,
    )
  })

  it('爆款内容的校验材料带平台数据；早期结果没有运镜与关键帧记录时也能校验', async () => {
    const review = jest.spyOn(reviewer, 'review')
    const reference: VideoAnalysisReference = {
      platform: 'tiktok',
      placement: 'tiktok-feed',
      accountName: '好物君',
      publishedAt: null,
      views: 5000,
      likes: 100,
      comments: 10,
      shares: 1,
      hookSummary: '',
      popularityReason: '痛点共鸣',
      description: '',
      hashtags: [],
      contentTags: [],
      sampleComments: [],
    }
    const social = analyses.seed(
      analyzedRow({ origin: VideoAnalysisOrigin.SOCIAL, socialVideoId: 'sv-1', reference }),
    )
    await reviewProcessor.process(reviewJob({ analysisId: social.id, reviewAttempt: 1 }))
    expect(review.mock.calls[0]?.[0].material).toContain('- 互动数据：播放 5000，点赞 100')
    expect(candidates.submit).toHaveBeenLastCalledWith([
      expect.objectContaining({
        content: expect.stringContaining('- 采集时判断的走红原因：痛点共鸣'),
        metadata: expect.objectContaining({ origin: 'social', socialVideoId: 'sv-1' }),
      }),
    ])

    const { cameraWork: _cameraWork, aspects: _aspects, ...legacyResult } = RESULT
    const legacy = analyses.seed(analyzedRow({ result: legacyResult, frameTimes: null }))
    await expect(
      reviewProcessor.process(reviewJob({ analysisId: legacy.id, reviewAttempt: 1 })),
    ).resolves.toMatchObject({ skipped: false })
    const material = review.mock.calls[1]?.[0].material ?? ''
    expect(material).toContain('早期分析没有运镜维度')
    expect(material).toContain('2 张关键帧（时间点：0:02.5、0:07.5）')
  })

  it('分析指定了企业画像时候选归属该画像', async () => {
    const row = analyses.seed(analyzedRow({ profileId: PROFILE_ID }))
    await reviewProcessor.process(reviewJob({ analysisId: row.id, reviewAttempt: 1 }))
    expect(enterpriseProfiles.resolveKnowledgeOwner).toHaveBeenCalledWith(PROFILE_ID)
    expect(candidates.submit).toHaveBeenCalledWith([
      expect.objectContaining({ profileId: PROFILE_ID }),
    ])
  })

  it('还没有企业画像时跳过入库提交，校验照常完成', async () => {
    enterpriseProfiles.resolveKnowledgeOwner.mockResolvedValue(null)
    const row = analyses.seed(analyzedRow())
    await expect(
      reviewProcessor.process(reviewJob({ analysisId: row.id, reviewAttempt: 1 })),
    ).resolves.toEqual({ id: row.id, skipped: false, candidateId: null })
    expect(candidates.submit).not.toHaveBeenCalled()
    expect(analyses.rows.get(row.id)).toMatchObject({
      reviewStatus: BotReviewStatus.COMPLETED,
      candidateId: null,
    })
  })

  it('重新分析后的结果按分析次数作为新候选提交', async () => {
    const row = analyses.seed(analyzedRow({ attempt: 3 }))
    await reviewProcessor.process(reviewJob({ analysisId: row.id, reviewAttempt: 1 }))
    expect(candidates.submit).toHaveBeenCalledWith([
      expect.objectContaining({
        sourceKey: `video-analysis:${row.id}:3`,
        metadata: expect.objectContaining({ analysisAttempt: 3 }),
      }),
    ])
  })

  it('bot 校验期间分析被重新提交时作废本次校验，不提交旧结果', async () => {
    const row = analyses.seed(analyzedRow())
    jest.spyOn(reviewer, 'review').mockImplementationOnce(async input => {
      const current = analyses.rows.get(row.id)
      if (current) {
        analyses.rows.set(row.id, {
          ...current,
          attempt: 2,
          status: VideoAnalysisStatus.ANALYZING,
        })
      }
      return new MockReviewerAdapter().review(input)
    })

    await expect(
      reviewProcessor.process(reviewJob({ analysisId: row.id, reviewAttempt: 1 })),
    ).resolves.toEqual({ id: row.id, skipped: true })
    expect(candidates.submit).not.toHaveBeenCalled()
    expect(analyses.rows.get(row.id)).toMatchObject({
      reviewStatus: BotReviewStatus.FAILED,
      reviewError: '分析已重新提交，本次校验作废',
      reviewScorecard: null,
      candidateId: null,
    })
  })

  it('候选提交失败时不标记完成，留给队列重试', async () => {
    candidates.submit.mockRejectedValueOnce(new Error('db down'))
    const row = analyses.seed(analyzedRow())
    await expect(
      reviewProcessor.process(reviewJob({ analysisId: row.id, reviewAttempt: 1 })),
    ).rejects.toThrow('db down')
    expect(analyses.rows.get(row.id)).toMatchObject({
      reviewStatus: BotReviewStatus.RUNNING,
      candidateId: null,
    })
  })

  it('校验次数已变化、校验已结束、分析正在重新执行或没有分析结果时跳过', async () => {
    const review = jest.spyOn(reviewer, 'review')
    const rows = [
      analyses.seed(analyzedRow({ reviewAttempt: 2 })),
      analyses.seed(analyzedRow({ status: VideoAnalysisStatus.ANALYZING, attempt: 2 })),
      analyses.seed(analyzedRow({ reviewStatus: BotReviewStatus.COMPLETED })),
      analyses.seed(analyzedRow({ result: null })),
    ]
    for (const row of rows) {
      await expect(
        reviewProcessor.process(reviewJob({ analysisId: row.id, reviewAttempt: 1 })),
      ).resolves.toEqual({ id: row.id, skipped: true })
    }
    expect(review).not.toHaveBeenCalled()
    expect(candidates.submit).not.toHaveBeenCalled()
  })

  it('重试耗尽后把校验标记为 failed', async () => {
    const row = analyses.seed(analyzedRow({ reviewStatus: BotReviewStatus.RUNNING }))
    const data = { analysisId: row.id, reviewAttempt: 1 }
    await reviewProcessor.onFailed(reviewJob(data, 1), new Error('bot timeout'))
    expect(analyses.rows.get(row.id)?.reviewStatus).toBe(BotReviewStatus.RUNNING)
    await reviewProcessor.onFailed(reviewJob(data, 2), new Error('bot timeout'))
    expect(analyses.rows.get(row.id)).toMatchObject({
      reviewStatus: BotReviewStatus.FAILED,
      reviewError: 'bot timeout',
    })
  })
})

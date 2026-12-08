/**
 * @file 视频分析执行与校验测试
 * @description 验证分析任务的执行（抽帧 → Agent 分析 → 回写 analyzed → 提交校验）、过期任务跳过、分析失败标记 failed，以及分析校验的执行（bot 评分表 → 提交入库审批 → 回写评分表与候选 id）、候选提交失败时不标记完成、过期校验跳过与重试耗尽后标记 failed。
 */
import { Logger } from '@nestjs/common'
import {
  BotReviewStatus,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  SCORECARD_DIMENSIONS,
  ScorecardSubject,
  type VideoAnalysisResult,
  VideoAnalysisStatus,
} from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockReviewerAdapter } from '@integrations/reviewer/adapters/mock.adapter'
import type { PutObjectInput } from '@integrations/storage/storage.port'
import { normalizeAnalysisResult } from '../analysis/analysis-normalize'
import { VideoAnalysisJobService } from '../analysis/video-analysis-job.service'
import { VideoAnalysisReviewService } from '../analysis/video-analysis-review.service'
import { VideoAnalysisProcessor } from '../analysis/video-analysis.processor'
import type { ExtractFramesInput, ExtractFramesResult } from '../analysis/video-frame-extractor'
import type { VideoAnalysisEntity } from '../entities/video-analysis.entity'
import { VideoReviewProcessor } from '../review/video-review.processor'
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
  storageKey: STORAGE_KEY,
  contentType: 'video/mp4',
  bytes: MP4_BYTES.length,
  sha256: 'hash',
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
    data,
    attemptsMade: 0,
    opts: { attempts: 1 },
  }) as never

const reviewJob = (data: { analysisId: string; reviewAttempt: number }, attemptsMade = 0) =>
  ({
    name: JobName.ANALYSIS_REVIEW,
    id: `${data.analysisId}-review-${data.reviewAttempt}`,
    data,
    attemptsMade,
    opts: { attempts: 2 },
  }) as never

describe('视频分析执行与校验', () => {
  let analyses: InMemoryRepository<VideoAnalysisEntity>
  let reviewQueue: FakeQueue
  let storage: Map<string, Buffer>
  let agent: MockAgentAdapter
  let reviewer: MockReviewerAdapter
  let extract: jest.Mock<Promise<ExtractFramesResult>, [ExtractFramesInput]>
  let candidates: { submit: jest.Mock }
  let reviewService: VideoAnalysisReviewService
  let analysisProcessor: VideoAnalysisProcessor
  let reviewProcessor: VideoReviewProcessor

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    analyses = new InMemoryRepository<VideoAnalysisEntity>()
    reviewQueue = new FakeQueue()
    storage = new Map([[STORAGE_KEY, MP4_BYTES]])
    agent = new MockAgentAdapter()
    reviewer = new MockReviewerAdapter()
    extract = jest.fn<Promise<ExtractFramesResult>, [ExtractFramesInput]>(async () => ({
      probe: { durationSec: 10, width: 1080, height: 1920 },
      frames: [
        { timeSec: 2.5, image: { bytes: Buffer.from([1]), extension: 'jpg' as const } },
        { timeSec: 7.5, image: { bytes: Buffer.from([2]), extension: 'jpg' as const } },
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
      RAKAZO_REVIEW_TIMEOUT_MS: 4321,
    })
    reviewService = new VideoAnalysisReviewService(
      analyses as never,
      reviewQueue as never,
      reviewer,
      candidates as never,
      config,
    )
    const storagePort = {
      put: async (input: PutObjectInput) => ({ key: input.key }),
      get: async (key: string) => storage.get(key) ?? null,
    }
    const jobService = new VideoAnalysisJobService(
      analyses as never,
      agent,
      storagePort,
      { extract } as never,
      reviewService,
      config,
    )
    analysisProcessor = new VideoAnalysisProcessor(jobService)
    reviewProcessor = new VideoReviewProcessor({} as never, reviewService)
  })

  afterEach(() => jest.restoreAllMocks())

  it('抽帧后交给 Agent 分析，回写 analyzed 并提交第一次校验', async () => {
    const analyzeVideo = jest.spyOn(agent, 'analyzeVideo')
    const row = analyses.seed(analysisRow())

    await expect(
      analysisProcessor.process(runJob({ analysisId: row.id, attempt: 1 })),
    ).resolves.toEqual({ analysisId: row.id, skipped: false })

    expect(extract).toHaveBeenCalledWith({
      jobKey: `${row.id}-run-1`,
      video: MP4_BYTES,
      extension: 'mp4',
      frameCount: 2,
    })
    expect(analyzeVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `${row.id}-run-1`,
        timeoutMs: 9000,
        frames: [expect.objectContaining({ extension: 'jpg' }), expect.anything()],
      }),
    )
    const saved = analyses.rows.get(row.id)
    expect(saved).toMatchObject({
      status: VideoAnalysisStatus.ANALYZED,
      durationSec: 10,
      width: 1080,
      height: 1920,
      error: null,
      reviewStatus: BotReviewStatus.PENDING,
      reviewAttempt: 1,
    })
    expect(saved?.result?.script.structure.length).toBeGreaterThan(0)
    expect(saved?.result?.tags.length).toBeGreaterThanOrEqual(10)
    expect(reviewQueue.jobs.map(job => job.opts.jobId)).toEqual([`${row.id}-review-1`])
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

  it('校验次数已变化、校验已结束或没有分析结果时跳过', async () => {
    const review = jest.spyOn(reviewer, 'review')
    const rows = [
      analyses.seed(analyzedRow({ reviewAttempt: 2 })),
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

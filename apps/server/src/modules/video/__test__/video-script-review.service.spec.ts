/**
 * @file 视频脚本 bot 校验测试
 * @description 验证脚本校验的执行（置为 running → bot 评分表 → completed，幂等键与评分维度）、过期任务跳过、bot 失败时只在重试耗尽后标记 failed，以及 video-review 队列处理器的分派。
 */
import { Logger } from '@nestjs/common'
import { UnrecoverableError } from 'bullmq'
import {
  BotReviewStatus,
  SCORECARD_DIMENSIONS,
  ScorecardIssueSeverity,
  ScorecardSubject,
  ScorecardVerdict,
  VIDEO_MAX_REVISION_NOTE,
  VideoGenerationStage,
  VideoGenerationStatus,
  type Scorecard,
} from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { MockReviewerAdapter } from '@integrations/reviewer/adapters/mock.adapter'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoReviewProcessor } from '../review/video-review.processor'
import { buildAutoRevisionNote } from '../studio/script-auto-revise'
import { VideoScriptReviewService } from '../studio/video-script-review.service'
import { FakeQueue, fakeConfig, InMemoryRepository } from './video-studio.fakes'

const scripted = (
  overrides: Partial<VideoGenerationEntity> = {},
): Partial<VideoGenerationEntity> => ({
  status: VideoGenerationStatus.SCRIPTED,
  inputText: '降噪耳机',
  imageKey: null,
  imageDescription: '',
  durationSec: 10,
  aspectRatio: '9:16',
  placement: 'tiktok-feed',
  market: 'global',
  outputLanguage: 'en',
  title: 'Quiet',
  script: '脚本',
  shots: [{ startSec: 0, endSec: 10, visual: 'v', caption: 'c' }],
  videoPrompt: 'prompt',
  negativePrompt: '',
  publishCopy: null,
  hashtags: [],
  creativeBasis: null,
  attempt: 1,
  autoRevisionCount: 0,
  citations: [],
  personaCitation: null,
  trendCitation: null,
  scriptReviewStatus: BotReviewStatus.PENDING,
  scriptReviewScorecard: null,
  scriptReviewError: null,
  scriptReviewAttempt: 1,
  scriptReviewUpdatedAt: null,
  ...overrides,
})

const reviewJob = (
  data: { generationId: string; reviewAttempt: number },
  extra: { attemptsMade?: number; name?: string } = {},
) =>
  ({
    name: extra.name ?? JobName.STUDIO_SCRIPT_REVIEW,
    id: `${data.generationId}-script-review-${data.reviewAttempt}`,
    data,
    attemptsMade: extra.attemptsMade ?? 0,
    opts: { attempts: 2 },
  }) as never

describe('VideoScriptReviewService', () => {
  let generations: InMemoryRepository<VideoGenerationEntity>
  let studioQueue: FakeQueue
  let reviewer: MockReviewerAdapter
  let service: VideoScriptReviewService
  let processor: VideoReviewProcessor

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    studioQueue = new FakeQueue()
    reviewer = new MockReviewerAdapter()
    service = new VideoScriptReviewService(
      generations as never,
      new FakeQueue() as never,
      reviewer,
      fakeConfig({
        RAKAZO_REVIEW_TIMEOUT_MS: 4321,
        VIDEO_SCRIPT_AUTO_REVISE_ENABLED: true,
        VIDEO_SCRIPT_AUTO_REVISE_MIN_SCORE: 80,
        VIDEO_SCRIPT_AUTO_REVISE_MAX_ROUNDS: 2,
      }),
      studioQueue as never,
    )
    processor = new VideoReviewProcessor(service, {} as never)
  })

  afterEach(() => jest.restoreAllMocks())

  it('bot 按脚本维度评分，评分表写回并标记 completed', async () => {
    const review = jest.spyOn(reviewer, 'review')
    const row = generations.seed(scripted())
    const data = { generationId: row.id, reviewAttempt: 1 }

    await expect(processor.process(reviewJob(data))).resolves.toEqual({
      id: row.id,
      skipped: false,
    })

    expect(review).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `${row.id}-script-review-1`,
        subject: ScorecardSubject.VIDEO_SCRIPT,
        dimensions: SCORECARD_DIMENSIONS[ScorecardSubject.VIDEO_SCRIPT],
        timeoutMs: 4321,
        material: expect.stringContaining('[S1] 0–10s'),
      }),
    )
    const saved = generations.rows.get(row.id)
    expect(saved?.scriptReviewStatus).toBe(BotReviewStatus.COMPLETED)
    expect(saved?.scriptReviewScorecard?.subject).toBe(ScorecardSubject.VIDEO_SCRIPT)
    expect(saved?.scriptReviewUpdatedAt).toBeInstanceOf(Date)
  })

  it('校验次数已变化或校验已结束时跳过过期任务', async () => {
    const review = jest.spyOn(reviewer, 'review')
    const stale = generations.seed(scripted({ scriptReviewAttempt: 2 }))
    const done = generations.seed(scripted({ scriptReviewStatus: BotReviewStatus.COMPLETED }))
    for (const row of [stale, done]) {
      await expect(
        processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 })),
      ).resolves.toEqual({ id: row.id, skipped: true })
    }
    expect(review).not.toHaveBeenCalled()
  })

  it('bot 失败时抛给队列；重试耗尽或不可重试才标记 failed', async () => {
    jest.spyOn(reviewer, 'review').mockRejectedValue(new Error('bot timeout'))
    const row = generations.seed(scripted())
    const data = { generationId: row.id, reviewAttempt: 1 }
    await expect(processor.process(reviewJob(data))).rejects.toThrow('bot timeout')
    expect(generations.rows.get(row.id)?.scriptReviewStatus).toBe(BotReviewStatus.RUNNING)

    await processor.onFailed(reviewJob(data, { attemptsMade: 1 }), new Error('bot timeout'))
    expect(generations.rows.get(row.id)?.scriptReviewStatus).toBe(BotReviewStatus.RUNNING)

    await processor.onFailed(reviewJob(data, { attemptsMade: 2 }), new Error('bot timeout'))
    expect(generations.rows.get(row.id)).toMatchObject({
      scriptReviewStatus: BotReviewStatus.FAILED,
      scriptReviewError: 'bot timeout',
    })

    const other = generations.seed(scripted())
    await processor.onFailed(
      reviewJob({ generationId: other.id, reviewAttempt: 1 }),
      new UnrecoverableError('bad request'),
    )
    expect(generations.rows.get(other.id)?.scriptReviewStatus).toBe(BotReviewStatus.FAILED)
  })

  it('提交新校验后旧任务的失败不会覆盖新校验', async () => {
    const row = generations.seed(scripted({ scriptReviewAttempt: 2 }))
    await service.markFailed({ generationId: row.id, reviewAttempt: 1 }, new Error('old'))
    expect(generations.rows.get(row.id)?.scriptReviewStatus).toBe(BotReviewStatus.PENDING)
  })

  it('未知任务名直接失败且不重试', async () => {
    await expect(
      processor.process(reviewJob({ generationId: 'g', reviewAttempt: 1 }, { name: 'unknown' })),
    ).rejects.toBeInstanceOf(UnrecoverableError)
  })

  describe('bot 校验驱动的自动修订', () => {
    const lowScorecard = (overrides: Partial<Scorecard> = {}): Scorecard => ({
      subject: ScorecardSubject.VIDEO_SCRIPT,
      verdict: ScorecardVerdict.REVISE,
      score: 68,
      dimensions: [{ key: 'hook', label: '开场钩子', score: 65, comment: '不够抓人' }],
      issues: [
        {
          type: '钩子偏弱',
          severity: ScorecardIssueSeverity.HIGH,
          description: '前 3 秒缺少明确冲突或反转',
          ref: 'S1',
        },
      ],
      summary: '钩子吸引力不足，建议加强开头。',
      reviewer: { id: 'rakazo', label: 'Rakazo' },
      reviewedAt: '2026-01-01T00:00:00.000Z',
      ...overrides,
    })

    it('校验未达标时自动推进为 scripting、递增轮次并带着问题投递重写任务', async () => {
      const scorecard = lowScorecard()
      jest.spyOn(reviewer, 'review').mockResolvedValue({ scorecard, durationMs: 50 })
      const row = generations.seed(scripted({ attempt: 1, autoRevisionCount: 0 }))

      await processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 }))

      const saved = generations.rows.get(row.id)
      expect(saved).toMatchObject({
        status: VideoGenerationStatus.SCRIPTING,
        attempt: 2,
        autoRevisionCount: 1,
        scriptReviewStatus: BotReviewStatus.COMPLETED,
      })
      expect(studioQueue.jobs).toHaveLength(1)
      expect(studioQueue.jobs[0]).toMatchObject({
        name: JobName.STUDIO_SCRIPT,
        opts: expect.objectContaining({ jobId: `${row.id}-script-2`, attempts: 1 }),
        data: {
          generationId: row.id,
          attempt: 2,
          revisionNote: expect.stringContaining('前 3 秒缺少明确冲突或反转'),
        },
      })
    })

    it('达到最大自动修订轮数后不再自动触发重写', async () => {
      jest.spyOn(reviewer, 'review').mockResolvedValue({ scorecard: lowScorecard(), durationMs: 50 })
      const row = generations.seed(scripted({ attempt: 3, autoRevisionCount: 2 }))

      await processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 }))

      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.SCRIPTED)
      expect(studioQueue.jobs).toHaveLength(0)
    })

    it('任务已进入渲染时不触发自动修订', async () => {
      jest.spyOn(reviewer, 'review').mockResolvedValue({ scorecard: lowScorecard(), durationMs: 50 })
      const row = generations.seed(scripted({ status: VideoGenerationStatus.RENDERING }))

      await processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 }))

      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.RENDERING)
      expect(studioQueue.jobs).toHaveLength(0)
    })

    it('自动修订投递队列失败时标记为 failed（script 阶段），不影响评分表保存', async () => {
      jest.spyOn(reviewer, 'review').mockResolvedValue({ scorecard: lowScorecard(), durationMs: 50 })
      jest.spyOn(studioQueue, 'add').mockRejectedValue(new Error('redis down'))
      const row = generations.seed(scripted())

      await expect(
        processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 })),
      ).resolves.toEqual({ id: row.id, skipped: false })

      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.FAILED,
        failedStage: VideoGenerationStage.SCRIPT,
        scriptReviewStatus: BotReviewStatus.COMPLETED,
      })
    })

    it('buildAutoRevisionNote 超长时截断到上限', () => {
      const note = buildAutoRevisionNote(
        lowScorecard({
          summary: '很长的评价'.repeat(300),
        }),
      )
      expect(note.length).toBeLessThanOrEqual(VIDEO_MAX_REVISION_NOTE)
      expect(note.endsWith('…')).toBe(true)
    })
  })
})

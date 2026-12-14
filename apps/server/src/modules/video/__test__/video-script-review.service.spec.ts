/**
 * @file 视频脚本 bot 校验测试
 * @description 验证脚本初审的幂等、自动修订与事件，以及生成前审核使用当前视觉证据、仅供用户决策，失败重试时不误用旧结果。
 */
import { Logger } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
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
import { VideoEvent, type VideoScriptSettledEvent } from '../video.events'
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
  data: { generationId: string; reviewAttempt: number; production?: boolean },
  extra: { attemptsMade?: number; name?: string } = {},
) =>
  ({
    name: extra.name ?? JobName.STUDIO_SCRIPT_REVIEW,
    id: `${data.generationId}-script-review-${data.reviewAttempt}`,
    data: { ...data, workspaceId: '00000000-0000-4000-8000-000000000001' },
    attemptsMade: extra.attemptsMade ?? 0,
    opts: { attempts: 2 },
  }) as never

describe('VideoScriptReviewService', () => {
  let generations: InMemoryRepository<VideoGenerationEntity>
  let studioQueue: FakeQueue
  let reviewer: MockReviewerAdapter
  let service: VideoScriptReviewService
  let processor: VideoReviewProcessor
  let settled: VideoScriptSettledEvent[]
  let describeAssets: jest.Mock

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    studioQueue = new FakeQueue()
    reviewer = new MockReviewerAdapter()
    settled = []
    describeAssets = jest.fn(async () => '首帧只有正面，缺少耳机侧面细节')
    const events = new EventEmitter2()
    events.on(VideoEvent.SCRIPT_SETTLED, (event: VideoScriptSettledEvent) => settled.push(event))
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
      events,
      {
        loadForRender: jest.fn(async () => ({ references: [] })),
        loadNotes: jest.fn(async () => new Map()),
      } as never,
      { describe: describeAssets } as never,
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
    expect(describeAssets).not.toHaveBeenCalled()
    expect(saved?.scriptReviewScorecard).not.toHaveProperty('productionHash')
  })

  it('长片三批覆盖所有镜号，再按原维度做全片审核', async () => {
    const review = jest.spyOn(reviewer, 'review')
    const row = generations.seed(
      scripted({
        durationSec: 120,
        shots: Array.from({ length: 24 }, (_, i) => ({
          startSec: i * 5,
          endSec: i * 5 + 5,
          caption: '',
          visual: '画面',
        })),
      }),
    )
    await processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 }))
    expect(review).toHaveBeenCalledTimes(4)
    const materials = review.mock.calls.map(([request]) => request.material)
    expect(materials[1]).toContain('[S9] 40–45s')
    expect(materials[1]).not.toContain('[S8]')
    expect(materials[2]).toContain('[S24]')
    expect(materials[3]).toContain('S17–S24')
    expect(generations.rows.get(row.id)?.scriptReviewStatus).toBe(BotReviewStatus.COMPLETED)
  })

  it('第二批失败时禁止部分通过，重试复用同一批次键', async () => {
    const call = reviewer.review.bind(reviewer)
    const review = jest
      .spyOn(reviewer, 'review')
      .mockImplementationOnce(call)
      .mockRejectedValueOnce(new Error('批次失败'))
    const row = generations.seed(
      scripted({
        shots: Array.from({ length: 9 }, (_, i) => ({
          startSec: i,
          endSec: i + 1,
          caption: '',
          visual: 'v',
        })),
      }),
    )
    const data = { generationId: row.id, reviewAttempt: 1 }
    await expect(processor.process(reviewJob(data))).rejects.toThrow('批次失败')
    expect(generations.rows.get(row.id)?.scriptReviewStatus).toBe(BotReviewStatus.RUNNING)
    await processor.process(reviewJob(data, { attemptsMade: 1 }))
    expect(review.mock.calls[1]![0].idempotencyKey).toBe(review.mock.calls[3]![0].idempotencyKey)
    expect(generations.rows.get(row.id)?.scriptReviewStatus).toBe(BotReviewStatus.COMPLETED)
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
    // 脚本初审结束后通知写稿方，生成前仍需完成素材审核。
    expect(settled).toEqual([
      { generationId: row.id, error: null },
      { generationId: other.id, error: null },
    ])
  })

  it('视觉核验失败不把空证据送给 Bot，重试耗尽后不触发脚本落定或自动改写', async () => {
    const review = jest.spyOn(reviewer, 'review')
    const row = generations.seed(scripted())
    const data = { generationId: row.id, reviewAttempt: 1, production: true }
    const failure = new Error('无法读取图片')
    describeAssets.mockRejectedValue(failure)
    await expect(processor.process(reviewJob(data))).rejects.toThrow('无法读取图片')
    await processor.onFailed(reviewJob(data, { attemptsMade: 1 }), failure)
    expect(row.scriptReviewStatus).toBe(BotReviewStatus.RUNNING)
    await processor.onFailed(reviewJob(data, { attemptsMade: 2 }), failure)
    expect(row.scriptReviewStatus).toBe(BotReviewStatus.FAILED)
    expect(row.scriptReviewScorecard).toBeNull()
    expect(review).not.toHaveBeenCalled()
    expect(studioQueue.jobs).toHaveLength(0)
    expect(settled).toEqual([])
  })

  it('提交新校验后旧任务的失败不会覆盖新校验', async () => {
    const row = generations.seed(scripted({ scriptReviewAttempt: 2 }))
    await service.markFailed({ generationId: row.id, reviewAttempt: 1 }, new Error('old'))
    expect(generations.rows.get(row.id)?.scriptReviewStatus).toBe(BotReviewStatus.PENDING)
    expect(settled).toEqual([])
  })

  it('初审自动投递不能覆盖更新的脚本或已开始的生成前审核', async () => {
    const row = generations.seed(scripted({ attempt: 2, scriptReviewStatus: null }))
    await service.submitQuietly(row.id, 1)
    expect(row.scriptReviewStatus).toBeNull()
    row.scriptReviewStatus = BotReviewStatus.RUNNING
    await service.submitQuietly(row.id, 2)
    expect(row.scriptReviewStatus).toBe(BotReviewStatus.RUNNING)
    expect(row.scriptReviewAttempt).toBe(1)
  })

  it('校验已完成时，延迟到达的失败回调不降级结果', async () => {
    const row = generations.seed(scripted({ scriptReviewStatus: BotReviewStatus.COMPLETED }))
    await service.markFailed({ generationId: row.id, reviewAttempt: 1 }, new Error('late'))
    expect(row.scriptReviewStatus).toBe(BotReviewStatus.COMPLETED)
    expect(settled).toEqual([])
  })

  it('提交校验失败时脚本视为已落定', async () => {
    const row = generations.seed(scripted({ script: null }))
    await service.submitQuietly(row.id, row.attempt)
    expect(settled).toEqual([{ generationId: row.id, error: null }])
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

    it('生成前审核把真实素材证据交给 Bot，低分建议保留给用户且不自动改稿', async () => {
      const scorecard = lowScorecard()
      const review = jest.spyOn(reviewer, 'review').mockResolvedValue({ scorecard, durationMs: 50 })
      const row = generations.seed(
        scripted({ clipGuideMode: 'first_frame', clipSplitMode: 'single', clipAudio: true }),
      )
      const data = { generationId: row.id, reviewAttempt: 1, production: true }
      await processor.process(reviewJob(data))
      const reviewKey = `${row.id}-script-review-1-${row.scriptReviewScorecard?.productionHash?.slice(0, 32)}`
      expect(describeAssets).toHaveBeenCalledWith(
        expect.objectContaining({ id: row.id }),
        { references: [] },
        reviewKey,
        new Map(),
      )
      expect(review.mock.calls[0]![0].idempotencyKey).toBe(reviewKey)
      const material = review.mock.calls[0]![0].material
      expect(material).toContain('缺少耳机侧面细节')
      expect(material).toContain('首帧优先')
      expect(material).toContain('整段一次生成')
      expect(review.mock.calls[0]![0].guidance).toContain('素材、剧本和运镜')
      expect(row.scriptReviewScorecard?.productionHash).toMatch(/^[a-f0-9]{64}$/)
      expect(row.scriptReviewScorecard?.issues).toEqual(scorecard.issues)
      expect(row).toMatchObject({
        status: VideoGenerationStatus.SCRIPTED,
        scriptReviewStatus: BotReviewStatus.COMPLETED,
        attempt: 1,
        autoRevisionCount: 0,
      })
      expect(studioQueue.jobs).toHaveLength(0)
      expect(settled).toEqual([])
    })

    it('校验通过不需要修订时发布脚本落定事件', async () => {
      jest.spyOn(reviewer, 'review').mockResolvedValue({
        scorecard: lowScorecard({ verdict: ScorecardVerdict.PASS, score: 92, issues: [] }),
        durationMs: 50,
      })
      const row = generations.seed(scripted())

      await processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 }))

      expect(studioQueue.jobs).toHaveLength(0)
      expect(settled).toEqual([{ generationId: row.id, error: null }])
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
      expect(settled).toEqual([])
    })

    it('达到最大自动修订轮数后不再自动触发重写', async () => {
      jest
        .spyOn(reviewer, 'review')
        .mockResolvedValue({ scorecard: lowScorecard(), durationMs: 50 })
      const row = generations.seed(scripted({ attempt: 3, autoRevisionCount: 2 }))

      await processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 }))

      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.SCRIPTED)
      expect(studioQueue.jobs).toHaveLength(0)
      expect(settled).toEqual([{ generationId: row.id, error: null }])
    })

    it('任务已进入渲染时不触发自动修订', async () => {
      jest
        .spyOn(reviewer, 'review')
        .mockResolvedValue({ scorecard: lowScorecard(), durationMs: 50 })
      const row = generations.seed(scripted({ status: VideoGenerationStatus.RENDERING }))

      await processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 }))

      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.RENDERING)
      expect(studioQueue.jobs).toHaveLength(0)
      expect(settled).toEqual([])
    })

    it('自动修订投递队列失败时标记为 failed（script 阶段），不影响评分表保存', async () => {
      jest
        .spyOn(reviewer, 'review')
        .mockResolvedValue({ scorecard: lowScorecard(), durationMs: 50 })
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
      expect(settled).toEqual([
        { generationId: row.id, error: expect.stringContaining('redis down') },
      ])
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

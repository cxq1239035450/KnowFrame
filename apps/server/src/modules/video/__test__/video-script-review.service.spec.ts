/**
 * @file 视频生成前审核测试
 * @description 验证生成前审核使用当前视觉证据评分并记录审核版本、附上企业画像（读取失败时不附）、总分与结论由服务端计算、审核完成时间与评分规则版本由服务端写入并在回写成功后检查审核经验自动整理、仅供用户决策不自动改稿、不发布脚本落定事件，失败重试时不误用旧结果，以及停用前排队的脚本初审任务被跳过并还原审核状态。核对成功、过期和重试时的脚本反馈。
 */
import { Logger } from '@nestjs/common'
import { UnrecoverableError } from 'bullmq'
import {
  AgentFeedbackKind,
  BotReviewStatus,
  SCORECARD_DIMENSIONS,
  SCRIPT_REVIEW_RUBRIC_VERSION,
  ScorecardIssueSeverity,
  ScorecardSubject,
  ScorecardVerdict,
  VideoGenerationStatus,
  type Scorecard,
} from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { MockReviewerAdapter } from '@integrations/reviewer/adapters/mock.adapter'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoReviewProcessor } from '../review/video-review.processor'
import { VideoScriptReviewService } from '../studio/video-script-review.service'
import { createDraftHistory, FakeQueue, fakeConfig, InMemoryRepository } from './video-studio.fakes'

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
    data: { production: true, ...data, workspaceId: '00000000-0000-4000-8000-000000000001' },
    attemptsMade: extra.attemptsMade ?? 0,
    opts: { attempts: 2 },
  }) as never

const lowScorecard = (overrides: Partial<Scorecard> = {}): Scorecard => ({
  subject: ScorecardSubject.VIDEO_SCRIPT,
  verdict: ScorecardVerdict.REVISE,
  score: 68,
  dimensions: [
    { key: 'materials', label: '素材', score: 6, comment: '缺少侧面' },
    { key: 'script', label: '剧本', score: 7, comment: '钩子不够抓人' },
    { key: 'camera', label: '运镜', score: 7, comment: '可执行' },
  ],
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

describe('VideoScriptReviewService', () => {
  let feedback: jest.Mock
  let generations: InMemoryRepository<VideoGenerationEntity>
  let reviewQueue: FakeQueue
  let reviewer: MockReviewerAdapter
  let service: VideoScriptReviewService
  let processor: VideoReviewProcessor
  let describeAssets: jest.Mock
  let resolveProfile: jest.Mock
  let triggerLessons: jest.Mock

  beforeEach(() => {
    feedback = jest.fn()
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    reviewQueue = new FakeQueue()
    reviewer = new MockReviewerAdapter()
    describeAssets = jest.fn(async () => '首帧只有正面，缺少耳机侧面细节')
    resolveProfile = jest.fn(async () => null)
    triggerLessons = jest.fn(async () => undefined)
    service = new VideoScriptReviewService(
      generations as never,
      reviewQueue as never,
      reviewer,
      fakeConfig({ RAKAZO_REVIEW_TIMEOUT_MS: 4321 }),
      {
        loadForRender: jest.fn(async () => ({ references: [] })),
        loadNotes: jest.fn(async () => new Map()),
      } as never,
      { describe: describeAssets } as never,
      createDraftHistory(generations),
      { resolveContentOrNull: resolveProfile } as never,
      { triggerIfDue: triggerLessons } as never,
      { feedback } as never,
    )
    processor = new VideoReviewProcessor(service, {} as never, {} as never)
  })

  afterEach(() => jest.restoreAllMocks())

  it('提交时保存草稿、推进版本并投递带 production 标记的审核任务', async () => {
    const row = generations.seed(
      scripted({ scriptReviewStatus: null, scriptReviewAttempt: 0, draftRevision: 3 }),
    )
    await expect(service.submit(row as VideoGenerationEntity, { script: '新脚本' })).resolves.toBe(
      1,
    )
    expect(row).toMatchObject({
      script: '新脚本',
      attempt: 2,
      draftRevision: 4,
      scriptReviewStatus: BotReviewStatus.PENDING,
      scriptReviewAttempt: 1,
    })
    expect(reviewQueue.jobs).toHaveLength(1)
    expect(reviewQueue.jobs[0]).toMatchObject({
      name: JobName.STUDIO_SCRIPT_REVIEW,
      data: { generationId: row.id, reviewAttempt: 1, production: true },
      opts: expect.objectContaining({ jobId: `${row.id}-script-review-1` }),
    })
  })

  it('草稿已被其他请求修改时拒绝提交', async () => {
    const row = generations.seed(scripted({ draftRevision: 2 }))
    const stale = { ...row, draftRevision: 1 } as VideoGenerationEntity
    await expect(service.submit(stale, { script: '新脚本' })).rejects.toThrow('草稿已更新')
    expect(reviewQueue.jobs).toHaveLength(0)
  })

  it('bot 按脚本维度评分，评分表写回并记录审核版本', async () => {
    const review = jest.spyOn(reviewer, 'review')
    const row = generations.seed(scripted({ draftRevision: 7 }))
    const data = { generationId: row.id, reviewAttempt: 1 }

    await expect(processor.process(reviewJob(data))).resolves.toEqual({
      id: row.id,
      skipped: false,
    })

    expect(review).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: ScorecardSubject.VIDEO_SCRIPT,
        dimensions: SCORECARD_DIMENSIONS[ScorecardSubject.VIDEO_SCRIPT],
        timeoutMs: 4321,
        material: expect.stringContaining('[S1] 0–10s'),
      }),
    )
    const material = review.mock.calls[0]![0].material
    expect(material).toContain('## 生成前素材核查')
    expect(material).not.toContain('脚本初审')
    const saved = generations.rows.get(row.id)
    expect(saved?.scriptReviewStatus).toBe(BotReviewStatus.COMPLETED)
    expect(saved?.scriptReviewScorecard?.subject).toBe(ScorecardSubject.VIDEO_SCRIPT)
    expect(saved?.scriptReviewScorecard?.productionHash).toMatch(/^[a-f0-9]{64}$/)
    expect(feedback).toHaveBeenCalledWith(
      { operation: 'draftVideoScript', subjectId: row.id, revision: 7 },
      expect.objectContaining({
        kind: AgentFeedbackKind.REVIEW,
        score: saved?.scriptReviewScorecard?.score,
        fingerprint: saved?.scriptReviewScorecard?.productionHash,
        revision: 7,
      }),
    )
    expect(saved?.scriptReviewUpdatedAt).toBeInstanceOf(Date)
    // 审核完成时间由服务端写入（mock bot 自报 1970 年），与状态更新时间一致
    expect(saved?.scriptReviewScorecard?.reviewedAt).toBe(
      saved?.scriptReviewUpdatedAt?.toISOString(),
    )
    expect(saved?.scriptReviewScorecard?.rubricVersion).toBe(SCRIPT_REVIEW_RUBRIC_VERSION)
    expect(triggerLessons).toHaveBeenCalledTimes(1)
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
    expect(feedback).not.toHaveBeenCalled()
    expect(generations.rows.get(row.id)?.scriptReviewStatus).toBe(BotReviewStatus.RUNNING)
    await processor.process(reviewJob(data, { attemptsMade: 1 }))
    expect(feedback).toHaveBeenCalledTimes(1)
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
    expect(feedback).not.toHaveBeenCalled()
    expect(triggerLessons).not.toHaveBeenCalled()
  })

  it('Bot 返回时已是新轮次，旧评分既不写回也不归因', async () => {
    const row = generations.seed(scripted({ draftRevision: 7 }))
    const review = reviewer.review.bind(reviewer)
    jest.spyOn(reviewer, 'review').mockImplementationOnce(input => {
      row.scriptReviewAttempt += 1
      return review(input)
    })
    await processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 }))
    expect(row.scriptReviewScorecard).toBeNull()
    expect(feedback).not.toHaveBeenCalled()
  })

  it('停用前排队的脚本初审任务不再执行，审核状态还原为未提交', async () => {
    const review = jest.spyOn(reviewer, 'review')
    const row = generations.seed(scripted())
    await expect(
      processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1, production: false })),
    ).resolves.toEqual({ id: row.id, skipped: true })
    expect(review).not.toHaveBeenCalled()
    expect(describeAssets).not.toHaveBeenCalled()
    expect(row).toMatchObject({
      scriptReviewStatus: null,
      scriptReviewScorecard: null,
      scriptReviewAttempt: 1,
    })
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

  it('视觉核验失败不把空证据送给 Bot，重试耗尽后标记 failed', async () => {
    const review = jest.spyOn(reviewer, 'review')
    const row = generations.seed(scripted())
    const data = { generationId: row.id, reviewAttempt: 1 }
    const failure = new Error('无法读取图片')
    describeAssets.mockRejectedValue(failure)
    await expect(processor.process(reviewJob(data))).rejects.toThrow('无法读取图片')
    await processor.onFailed(reviewJob(data, { attemptsMade: 1 }), failure)
    expect(row.scriptReviewStatus).toBe(BotReviewStatus.RUNNING)
    await processor.onFailed(reviewJob(data, { attemptsMade: 2 }), failure)
    expect(row.scriptReviewStatus).toBe(BotReviewStatus.FAILED)
    expect(row.scriptReviewScorecard).toBeNull()
    expect(review).not.toHaveBeenCalled()
  })

  it('提交新校验后旧任务的失败不会覆盖新校验', async () => {
    const row = generations.seed(scripted({ scriptReviewAttempt: 2 }))
    await service.markFailed({ generationId: row.id, reviewAttempt: 1 }, new Error('old'))
    expect(generations.rows.get(row.id)?.scriptReviewStatus).toBe(BotReviewStatus.PENDING)
  })

  it('校验已完成时，延迟到达的失败回调不降级结果', async () => {
    const row = generations.seed(scripted({ scriptReviewStatus: BotReviewStatus.COMPLETED }))
    await service.markFailed({ generationId: row.id, reviewAttempt: 1 }, new Error('late'))
    expect(row.scriptReviewStatus).toBe(BotReviewStatus.COMPLETED)
  })

  it('未知任务名直接失败且不重试', async () => {
    await expect(
      processor.process(reviewJob({ generationId: 'g', reviewAttempt: 1 }, { name: 'unknown' })),
    ).rejects.toBeInstanceOf(UnrecoverableError)
  })

  it('把真实素材证据交给 Bot，低分建议保留给用户且不自动改稿', async () => {
    const scorecard = lowScorecard()
    const review = jest.spyOn(reviewer, 'review').mockResolvedValue({ scorecard, durationMs: 50 })
    const row = generations.seed(
      scripted({ clipGuideMode: 'first_frame', clipSplitMode: 'single', clipAudio: true }),
    )
    await processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 }))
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
    expect(row.scriptReviewScorecard?.issues).toEqual(scorecard.issues)
    expect(row.scriptReviewScorecard).toMatchObject({ score: 67, verdict: ScorecardVerdict.REVISE })
    expect(row).toMatchObject({
      status: VideoGenerationStatus.SCRIPTED,
      scriptReviewStatus: BotReviewStatus.COMPLETED,
      attempt: 1,
    })
    expect(reviewQueue.jobs).toHaveLength(0)
  })

  it('按维度分重算总分与结论：维度达标且无高严重度问题时合格，不沿用 bot 的低分结论', async () => {
    const scorecard = lowScorecard({
      verdict: ScorecardVerdict.FAIL,
      score: 39,
      dimensions: [
        { key: 'materials', label: '素材', score: 7, comment: '' },
        { key: 'script', label: '剧本', score: 8, comment: '' },
        { key: 'camera', label: '运镜', score: 8, comment: '' },
      ],
      issues: [
        { type: '运镜', severity: ScorecardIssueSeverity.LOW, description: '可放慢', ref: 'S1' },
      ],
    })
    jest.spyOn(reviewer, 'review').mockResolvedValue({ scorecard, durationMs: 50 })
    const row = generations.seed(scripted())
    await processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 }))
    expect(row.scriptReviewScorecard).toMatchObject({ score: 77, verdict: ScorecardVerdict.PASS })
  })

  it('把写脚本时使用的企业画像交给 Bot；读取失败时照常审核且不附画像', async () => {
    const review = jest.spyOn(reviewer, 'review')
    resolveProfile.mockResolvedValueOnce({
      name: 'DQSV',
      industry: '工业阀门',
      summary: '始创于 2010 年',
      products: [],
      applications: [],
      targetCustomers: [],
      sellingPoints: [],
      keywords: [],
      hashtags: [],
      wantedContent: [],
      excludedContent: [],
    })
    const profileId = '00000000-0000-4000-8000-000000000001'
    const row = generations.seed(scripted({ enterpriseProfileId: profileId }))
    await processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 }))
    expect(resolveProfile).toHaveBeenCalledWith(profileId)
    expect(review.mock.calls[0]![0].material).toContain('简介：始创于 2010 年')

    resolveProfile.mockRejectedValueOnce(new Error('画像读取失败'))
    const other = generations.seed(scripted({ enterpriseProfileId: profileId }))
    await processor.process(reviewJob({ generationId: other.id, reviewAttempt: 1 }))
    expect(review.mock.calls.at(-1)![0].material).not.toContain('企业画像（由企业官网整理）')
    expect(other.scriptReviewStatus).toBe(BotReviewStatus.COMPLETED)
  })

  it('没有关联企业画像的自由创作不读取画像', async () => {
    const row = generations.seed(scripted({ enterpriseProfileId: null, tradeOptions: null }))
    await processor.process(reviewJob({ generationId: row.id, reviewAttempt: 1 }))
    expect(resolveProfile).not.toHaveBeenCalled()
  })
})

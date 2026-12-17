/**
 * @file 审核经验整理服务测试
 * @description 验证新增问题达到阈值才自动整理且同一企业同时只有一条进行中的整理、忽略的问题与旧评分规则不计数、手动整理的问题下限与冲突、丢失的整理被标记失败后可重新整理、下发失败时标记失败；整理任务快照问题交给 Agent（幂等键为 jobId）、保存经验后逐条提交 review-lesson 入库候选并记录候选 id，已完成未提交时只补做提交，没有企业画像时跳过提交，问题不足或结果不可用判定为不可重试，最终失败只标记进行中的记录；以及概况、列表与处理器分派。
 */
import { Logger } from '@nestjs/common'
import { UnrecoverableError } from 'bullmq'
import {
  BotReviewStatus,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  type Scorecard,
  ScorecardIssueSeverity,
  ScorecardSubject,
  ScorecardVerdict,
  VideoReviewLessonRunStatus,
  VideoReviewLessonTrigger,
  VideoReviewSuggestionStatus,
} from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import type { SubmitKnowledgeCandidateInput } from '@modules/knowledge/candidates/knowledge-candidate.service'
import { FakeQueue, fakeConfig, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoReviewLessonRunEntity } from '../entities/video-review-lesson-run.entity'
import { VideoReviewProcessor } from '../review/video-review.processor'
import { VideoReviewLessonService } from '../review-lessons/video-review-lesson.service'

const MINUTE = 60_000

/** 每次审核两条中、高严重度问题（素材组）与一条低严重度问题 */
const reviewed = (
  minutesAgo: number,
  overrides: Partial<Scorecard> = {},
): Partial<VideoGenerationEntity> => {
  const at = new Date(Date.now() - minutesAgo * MINUTE)
  return {
    scriptReviewStatus: BotReviewStatus.COMPLETED,
    scriptReviewUpdatedAt: at,
    scriptReviewSuggestions: null,
    placement: 'tiktok-feed',
    scriptReviewScorecard: {
      subject: ScorecardSubject.VIDEO_SCRIPT,
      verdict: ScorecardVerdict.REVISE,
      score: 60,
      dimensions: [],
      issues: [
        {
          type: '缺少实拍',
          severity: ScorecardIssueSeverity.HIGH,
          description: '没有实拍图',
          ref: null,
        },
        {
          type: '参考图不足',
          severity: ScorecardIssueSeverity.MEDIUM,
          description: '没有侧面',
          ref: null,
        },
        {
          type: '字幕偏长',
          severity: ScorecardIssueSeverity.LOW,
          description: '超过一行',
          ref: null,
        },
      ],
      summary: '',
      reviewer: { id: 'bot', label: 'Bot' },
      reviewedAt: at.toISOString(),
      rubricVersion: 2,
      ...overrides,
    },
  }
}

const fakeCandidates = () => ({
  submit: jest.fn(async (inputs: SubmitKnowledgeCandidateInput[]) => ({
    created: inputs.length,
    candidateIds: new Map(inputs.map((input, index) => [input.sourceKey, `cand-${index + 1}`])),
  })),
})

describe('VideoReviewLessonService', () => {
  let runs: InMemoryRepository<VideoReviewLessonRunEntity>
  let generations: InMemoryRepository<VideoGenerationEntity>
  let queue: FakeQueue
  let agent: MockAgentAdapter
  let candidates: ReturnType<typeof fakeCandidates>
  let owner: jest.Mock
  let service: VideoReviewLessonService

  const seedReviews = (count: number, overrides: Partial<Scorecard> = {}): void => {
    for (let i = 0; i < count; i++) generations.seed(reviewed(i + 1, overrides))
  }

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    runs = new InMemoryRepository<VideoReviewLessonRunEntity>({
      issueCount: 0,
      issues: null,
      lessons: [],
      candidateIds: null,
      error: null,
      completedAt: null,
    })
    generations = new InMemoryRepository<VideoGenerationEntity>()
    queue = new FakeQueue()
    agent = new MockAgentAdapter()
    candidates = fakeCandidates()
    owner = jest.fn(async () => 'profile-1')
    service = new VideoReviewLessonService(
      runs as never,
      generations as never,
      queue as never,
      agent,
      candidates as never,
      { resolveKnowledgeOwner: owner } as never,
      fakeConfig({ VIDEO_REVIEW_LESSON_TIMEOUT_MS: 1234 }) as never,
    )
  })

  afterEach(() => jest.restoreAllMocks())

  const onlyRun = (): VideoReviewLessonRunEntity => {
    const [run] = runs.all()
    if (!run) throw new Error('没有整理记录')
    return run
  }

  describe('自动整理', () => {
    it('新增中、高严重度问题不足阈值时不整理，达到后投递一次整理任务', async () => {
      seedReviews(9)
      await service.triggerIfDue()
      expect(runs.all()).toHaveLength(0)

      seedReviews(1)
      await service.triggerIfDue()
      await service.triggerIfDue()
      const run = onlyRun()
      expect(run).toMatchObject({
        trigger: VideoReviewLessonTrigger.AUTO,
        status: VideoReviewLessonRunStatus.PENDING,
      })
      expect(queue.jobs).toEqual([
        {
          name: JobName.REVIEW_LESSONS_SUMMARIZE,
          data: { runId: run.id },
          opts: expect.objectContaining({ jobId: `${run.id}-review-lessons`, attempts: 2 }),
        },
      ])
    })

    it('忽略的问题、低严重度问题与旧评分规则的审核不计数', async () => {
      seedReviews(5, { rubricVersion: undefined })
      for (let i = 0; i < 10; i++) {
        const row = generations.seed(reviewed(i + 1))
        row.scriptReviewSuggestions = {
          reviewedAt: row.scriptReviewScorecard!.reviewedAt,
          statuses: { 'issue-0': VideoReviewSuggestionStatus.IGNORED },
        }
      }
      await service.triggerIfDue()
      expect(runs.all()).toHaveLength(0)
      await expect(service.overview()).resolves.toMatchObject({ newIssueCount: 10 })
    })

    it('只统计上次完成整理之后的审核', async () => {
      seedReviews(10)
      runs.seed({
        trigger: VideoReviewLessonTrigger.MANUAL,
        status: VideoReviewLessonRunStatus.COMPLETED,
        cutoffAt: new Date(Date.now() - 0.5 * MINUTE),
        candidateIds: [],
      })
      seedReviews(1)
      await expect(service.overview()).resolves.toMatchObject({ newIssueCount: 0 })
      generations.seed(reviewed(0.1))
      await expect(service.overview()).resolves.toMatchObject({ newIssueCount: 2 })
    })

    it('检查出错时只记录日志，不影响审核', async () => {
      jest.spyOn(generations, 'find').mockRejectedValue(new Error('db down'))
      await expect(service.triggerIfDue()).resolves.toBeUndefined()
    })
  })

  describe('手动整理', () => {
    it('问题不足下限时返回 409，足够时新建手动整理', async () => {
      seedReviews(2)
      await expect(service.createManual()).rejects.toMatchObject({ errorCode: 'INVALID_STATE' })
      seedReviews(1)
      const run = await service.createManual()
      expect(run).toMatchObject({
        trigger: VideoReviewLessonTrigger.MANUAL,
        status: VideoReviewLessonRunStatus.PENDING,
        issueCount: 0,
        lessons: [],
        candidateIds: [],
      })
      await expect(service.createManual()).rejects.toMatchObject({ errorCode: 'INVALID_STATE' })
    })

    it('丢失队列任务的整理超过宽限期后标记失败，可以重新整理', async () => {
      seedReviews(3)
      const lost = runs.seed({
        trigger: VideoReviewLessonTrigger.AUTO,
        status: VideoReviewLessonRunStatus.PENDING,
        cutoffAt: new Date(),
      })
      const run = await service.createManual()
      expect(runs.rows.get(lost.id)).toMatchObject({
        status: VideoReviewLessonRunStatus.FAILED,
        error: '整理任务已丢失，请重新整理',
      })
      expect(run.status).toBe(VideoReviewLessonRunStatus.PENDING)
    })

    it('下发任务失败时把记录标记为失败并抛出', async () => {
      seedReviews(3)
      queue.add.mockRejectedValueOnce(new Error('redis down'))
      await expect(service.createManual()).rejects.toThrow('redis down')
      expect(onlyRun()).toMatchObject({
        status: VideoReviewLessonRunStatus.FAILED,
        error: '下发整理任务失败：redis down',
      })
    })
  })

  describe('整理任务', () => {
    const startRun = async (): Promise<VideoReviewLessonRunEntity> => {
      seedReviews(3)
      await service.createManual()
      return onlyRun()
    }

    it('快照问题交给 Agent，保存经验并逐条提交 review-lesson 入库候选', async () => {
      const run = await startRun()
      const summarize = jest.spyOn(agent, 'summarizeReviewLessons')

      const result = await service.run({ runId: run.id }, `${run.id}-review-lessons`)

      expect(summarize).toHaveBeenCalledWith(
        expect.objectContaining({ idempotencyKey: `${run.id}-review-lessons`, timeoutMs: 1234 }),
      )
      expect(summarize.mock.calls[0]![0].prompt).toContain('- [I6] 分组=materials')
      const saved = runs.rows.get(run.id)!
      expect(saved).toMatchObject({
        status: VideoReviewLessonRunStatus.COMPLETED,
        issueCount: 6,
        candidateIds: ['cand-1'],
        error: null,
      })
      expect(saved.completedAt).toBeInstanceOf(Date)
      expect(saved.lessons).toEqual([
        expect.objectContaining({ group: 'materials', occurrences: 6 }),
      ])
      expect(result).toEqual({ id: run.id, skipped: false, candidateId: 'cand-1' })
      expect(owner).toHaveBeenCalledWith(null)
      expect(candidates.submit).toHaveBeenCalledWith([
        expect.objectContaining({
          source: KnowledgeCandidateSource.VIDEO_REVIEW,
          sourceRef: run.id,
          sourceKey: `video-review-lesson:${run.id}-0`,
          kind: KnowledgeEntryKind.REVIEW_LESSON,
          category: 'review-lesson',
          profileId: 'profile-1',
          scorecard: null,
          metadata: expect.objectContaining({
            runId: run.id,
            group: 'materials',
            occurrences: 6,
            rubricVersion: 2,
            inferred: true,
          }),
        }),
      ])
      const metadata = candidates.submit.mock.calls[0]![0][0]!.metadata
      expect(metadata.generationIds).toHaveLength(3)
    })

    it('已完成但尚未提交候选时只补做提交，不再调用 Agent', async () => {
      const run = await startRun()
      await service.run({ runId: run.id }, 'job')
      runs.rows.get(run.id)!.candidateIds = null
      const summarize = jest.spyOn(agent, 'summarizeReviewLessons')

      const result = await service.run({ runId: run.id }, 'job')

      expect(summarize).not.toHaveBeenCalled()
      expect(result.candidateId).toBe('cand-1')
      expect(candidates.submit).toHaveBeenCalledTimes(2)
    })

    it('重试复用首次快照的问题', async () => {
      const run = await startRun()
      jest.spyOn(agent, 'summarizeReviewLessons').mockRejectedValueOnce(new Error('timeout'))
      await expect(service.run({ runId: run.id }, 'job')).rejects.toThrow('timeout')
      const snapshot = runs.rows.get(run.id)!.issues
      seedReviews(5)
      const summarize = jest.spyOn(agent, 'summarizeReviewLessons')
      await service.run({ runId: run.id }, 'job')
      expect(summarize.mock.calls.at(-1)![0].prompt).not.toContain('[I7]')
      expect(runs.rows.get(run.id)!.issues).toEqual(snapshot)
    })

    it('没有企业画像时保存经验但跳过入库提交', async () => {
      owner.mockResolvedValue(null)
      const run = await startRun()
      await service.run({ runId: run.id }, 'job')
      expect(candidates.submit).not.toHaveBeenCalled()
      expect(runs.rows.get(run.id)).toMatchObject({
        status: VideoReviewLessonRunStatus.COMPLETED,
        candidateIds: [],
      })
    })

    it('问题不足或结果不可用时判定为不可重试，已结束的记录直接跳过', async () => {
      const run = await startRun()
      for (const row of generations.all()) {
        row.scriptReviewSuggestions = {
          reviewedAt: row.scriptReviewScorecard!.reviewedAt,
          statuses: { 'issue-0': VideoReviewSuggestionStatus.IGNORED },
        }
      }
      await expect(service.run({ runId: run.id }, 'job')).rejects.toBeInstanceOf(UnrecoverableError)
      expect(runs.rows.get(run.id)!.status).toBe(VideoReviewLessonRunStatus.RUNNING)

      const other = runs.seed({
        trigger: VideoReviewLessonTrigger.AUTO,
        status: VideoReviewLessonRunStatus.RUNNING,
        cutoffAt: new Date(),
      })
      seedReviews(3)
      jest
        .spyOn(agent, 'summarizeReviewLessons')
        .mockResolvedValue({ output: { lessons: 'bad' }, engine: 'mock', durationMs: 0 })
      await expect(service.run({ runId: other.id }, 'job')).rejects.toBeInstanceOf(
        UnrecoverableError,
      )

      const done = runs.seed({
        trigger: VideoReviewLessonTrigger.AUTO,
        status: VideoReviewLessonRunStatus.FAILED,
        cutoffAt: new Date(),
      })
      await expect(service.run({ runId: done.id }, 'job')).resolves.toEqual({
        id: done.id,
        skipped: true,
      })
    })

    it('最终失败只标记仍在进行中的记录', async () => {
      const active = runs.seed({
        trigger: VideoReviewLessonTrigger.AUTO,
        status: VideoReviewLessonRunStatus.RUNNING,
        cutoffAt: new Date(),
      })
      const done = runs.seed({
        trigger: VideoReviewLessonTrigger.AUTO,
        status: VideoReviewLessonRunStatus.COMPLETED,
        cutoffAt: new Date(),
        candidateIds: [],
      })
      await service.markFailed({ runId: active.id }, new Error('timeout'))
      await service.markFailed({ runId: done.id }, new Error('timeout'))
      expect(runs.rows.get(active.id)).toMatchObject({
        status: VideoReviewLessonRunStatus.FAILED,
        error: 'timeout',
      })
      expect(runs.rows.get(done.id)!.status).toBe(VideoReviewLessonRunStatus.COMPLETED)
    })

    it('处理器按任务名分派整理任务与最终失败', async () => {
      const lessons = {
        run: jest.fn(async () => ({ id: 'r', skipped: false })),
        markFailed: jest.fn(),
      }
      const processor = new VideoReviewProcessor({} as never, {} as never, lessons as never)
      const job = {
        name: JobName.REVIEW_LESSONS_SUMMARIZE,
        id: 'r-review-lessons',
        data: { runId: 'r', workspaceId: '00000000-0000-4000-8000-000000000001' },
        attemptsMade: 2,
        opts: { attempts: 2 },
      } as never
      await processor.process(job)
      expect(lessons.run).toHaveBeenCalledWith(
        expect.objectContaining({ runId: 'r' }),
        'r-review-lessons',
      )
      await processor.onFailed(job, new Error('boom'))
      expect(lessons.markFailed).toHaveBeenCalled()
    })
  })

  it('概况返回阈值、下限与最近一次整理，列表按创建时间倒序分页', async () => {
    const first = runs.seed({
      trigger: VideoReviewLessonTrigger.AUTO,
      status: VideoReviewLessonRunStatus.COMPLETED,
      cutoffAt: new Date(Date.now() - 10 * MINUTE),
      candidateIds: [],
      lessons: [
        { title: 't', rule: 'r', group: 'script', occurrences: 2, issueRefs: ['I1', 'I2'] },
      ],
    })
    const second = runs.seed({
      trigger: VideoReviewLessonTrigger.MANUAL,
      status: VideoReviewLessonRunStatus.FAILED,
      cutoffAt: new Date(),
      error: 'x',
    })
    const overview = await service.overview()
    expect(overview).toMatchObject({ rubricVersion: 2, threshold: 20, minIssues: 5 })
    expect(overview.latestRun?.id).toBe(second.id)
    const page = await service.list({ page: 1, pageSize: 1 })
    expect(page).toMatchObject({ total: 2, page: 1, pageSize: 1 })
    expect(page.items.map(item => item.id)).toEqual([second.id])
    const older = await service.list({ page: 2, pageSize: 1 })
    expect(older.items[0]).toMatchObject({
      id: first.id,
      lessons: [{ title: 't', rule: 'r', group: 'script', occurrences: 2 }],
    })
    expect(older.items[0]?.lessons[0]).not.toHaveProperty('issueRefs')
  })
})

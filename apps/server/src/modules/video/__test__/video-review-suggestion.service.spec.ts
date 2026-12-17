/**
 * @file 生成前审核建议处理状态测试
 * @description 验证建议标记只接受与当前评分表同一轮、且指向实际存在的问题（没有问题时为维度与总结）的键，整体替换后保存；审核未完成、轮次不一致或期间重新提交时返回 409；任务详情只返回与当前评分表同一轮的标记；定向优化合并已处理标记时保留本轮其他标记、丢弃上一轮。
 */
import {
  BotReviewStatus,
  type Scorecard,
  ScorecardIssueSeverity,
  ScorecardSubject,
  ScorecardVerdict,
  VideoReviewSuggestionStatus,
} from '@knowframe/shared'
import { InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import {
  markSuggestionsDone,
  suggestionKeysOf,
  VideoReviewSuggestionService,
} from '../studio/video-review-suggestion.service'
import { toVideoGenerationView } from '../studio/video-studio.mapper'

const REVIEWED_AT = '2026-05-01T00:00:00.000Z'

const scorecard = (overrides: Partial<Scorecard> = {}): Scorecard => ({
  subject: ScorecardSubject.VIDEO_SCRIPT,
  verdict: ScorecardVerdict.REVISE,
  score: 60,
  dimensions: [{ key: 'script', label: '剧本', score: 6, comment: '钩子弱' }],
  issues: [
    {
      type: '缺少实拍',
      severity: ScorecardIssueSeverity.HIGH,
      description: '没有实拍图',
      ref: null,
    },
    {
      type: '钩子偏弱',
      severity: ScorecardIssueSeverity.MEDIUM,
      description: '开头没有冲突',
      ref: null,
    },
  ],
  summary: '需修改',
  reviewer: { id: 'bot', label: 'Bot' },
  reviewedAt: REVIEWED_AT,
  rubricVersion: 2,
  ...overrides,
})

describe('VideoReviewSuggestionService', () => {
  let generations: InMemoryRepository<VideoGenerationEntity>
  let service: VideoReviewSuggestionService

  const seed = (overrides: Partial<VideoGenerationEntity> = {}): VideoGenerationEntity =>
    generations.seed({
      scriptReviewStatus: BotReviewStatus.COMPLETED,
      scriptReviewAttempt: 2,
      scriptReviewScorecard: scorecard(),
      scriptReviewSuggestions: null,
      ...overrides,
    })

  beforeEach(() => {
    generations = new InMemoryRepository<VideoGenerationEntity>()
    service = new VideoReviewSuggestionService(generations as never)
  })

  it('整体替换当前一轮的标记', async () => {
    const row = seed({
      scriptReviewSuggestions: {
        reviewedAt: REVIEWED_AT,
        statuses: { 'issue-0': VideoReviewSuggestionStatus.DONE },
      },
    })
    const input = {
      reviewedAt: REVIEWED_AT,
      statuses: { 'issue-1': VideoReviewSuggestionStatus.IGNORED },
    }
    await expect(service.update(row.id, input)).resolves.toEqual(input)
    expect(generations.rows.get(row.id)?.scriptReviewSuggestions).toEqual(input)
  })

  it('轮次不一致、审核未完成或建议不存在时返回 409，任务不存在时返回 404', async () => {
    const row = seed()
    const running = seed({ scriptReviewStatus: BotReviewStatus.RUNNING })
    const statuses = { 'issue-0': VideoReviewSuggestionStatus.DONE }
    await expect(
      service.update(row.id, { reviewedAt: '2026-04-01T00:00:00.000Z', statuses }),
    ).rejects.toMatchObject({ errorCode: 'INVALID_STATE' })
    await expect(
      service.update(running.id, { reviewedAt: REVIEWED_AT, statuses }),
    ).rejects.toMatchObject({ errorCode: 'INVALID_STATE' })
    await expect(
      service.update(row.id, {
        reviewedAt: REVIEWED_AT,
        statuses: { 'issue-2': VideoReviewSuggestionStatus.DONE },
      }),
    ).rejects.toMatchObject({ errorCode: 'INVALID_STATE' })
    await expect(
      service.update('00000000-0000-4000-8000-000000000000', { reviewedAt: REVIEWED_AT, statuses }),
    ).rejects.toMatchObject({ errorCode: 'NOT_FOUND' })
    expect(generations.rows.get(row.id)?.scriptReviewSuggestions).toBeNull()
  })

  it('读取后到写入前重新提交了审核时返回 409', async () => {
    const row = seed()
    const findOne = generations.findOne.bind(generations)
    jest.spyOn(generations, 'findOne').mockImplementationOnce(async options => {
      const found = await findOne(options)
      row.scriptReviewAttempt = 3
      return found ? { ...found, scriptReviewAttempt: 2 } : null
    })
    await expect(
      service.update(row.id, {
        reviewedAt: REVIEWED_AT,
        statuses: { 'issue-0': VideoReviewSuggestionStatus.DONE },
      }),
    ).rejects.toMatchObject({ errorCode: 'INVALID_STATE' })
  })

  it('有问题列表时按问题序号，没有时为维度与总结', () => {
    expect([...suggestionKeysOf(scorecard())]).toEqual(['issue-0', 'issue-1'])
    expect([...suggestionKeysOf(scorecard({ issues: [] }))]).toEqual(['summary', 'dim-script'])
  })

  it('任务详情只返回与当前评分表同一轮的标记', () => {
    const view = (suggestionsAt: string) =>
      toVideoGenerationView(
        {
          ...seed({
            scriptReviewSuggestions: {
              reviewedAt: suggestionsAt,
              statuses: { 'issue-0': VideoReviewSuggestionStatus.DONE },
            },
          }),
          createdAt: new Date(),
          updatedAt: new Date(),
          shots: [],
          citations: [],
          hashtags: [],
        } as VideoGenerationEntity,
        { running: false, interrupted: false, scriptReviewRunning: false },
      ).scriptReviewSuggestions
    expect(view(REVIEWED_AT)?.statuses).toEqual({ 'issue-0': VideoReviewSuggestionStatus.DONE })
    expect(view('2026-04-01T00:00:00.000Z')).toBeNull()
  })
  it('定向优化合并已处理标记：保留本轮其他标记，丢弃上一轮，未知键返回 409', () => {
    const card = scorecard()
    expect(
      markSuggestionsDone(
        card,
        { reviewedAt: REVIEWED_AT, statuses: { 'issue-1': VideoReviewSuggestionStatus.IGNORED } },
        ['issue-0'],
      ),
    ).toEqual({
      reviewedAt: REVIEWED_AT,
      statuses: {
        'issue-0': VideoReviewSuggestionStatus.DONE,
        'issue-1': VideoReviewSuggestionStatus.IGNORED,
      },
    })
    expect(
      markSuggestionsDone(
        card,
        {
          reviewedAt: '2026-04-01T00:00:00.000Z',
          statuses: { 'issue-1': VideoReviewSuggestionStatus.IGNORED },
        },
        ['issue-0'],
      ),
    ).toEqual({ reviewedAt: REVIEWED_AT, statuses: { 'issue-0': VideoReviewSuggestionStatus.DONE } })
    expect(() => markSuggestionsDone(card, null, ['issue-9'])).toThrow(
      expect.objectContaining({ errorCode: 'INVALID_STATE' }),
    )
  })
})

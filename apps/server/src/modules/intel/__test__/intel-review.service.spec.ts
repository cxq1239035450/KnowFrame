/**
 * @file 采集批次校验服务测试
 * @description 验证 bot 校验保存评分表、把新资料连同评分表提交为入库候选（沿用来源批次的企业，原企业不可用时跳过提交，批次照常完成、候选数为 0）并完成批次；过期轮次跳过；提交失败后重试不重复校验；最终失败时区分校验失败与提交失败。爆款内容批次不提交内容，而是为每个有内容的版位（沿用批次的配置、市场与语言）创建画像并投递推断任务，重试复用已创建的画像。按原批次和轮次验证 Agent 评分反馈。
 */
import {
  AgentFeedbackKind,
  AudiencePersonaStatus,
  BotReviewStatus,
  IntelCollectionStatus,
  IntelCollector,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  ScorecardSubject,
  SocialPlacement,
} from '@knowframe/shared'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockReviewerAdapter } from '@integrations/reviewer/adapters/mock.adapter'
import type { SubmitKnowledgeCandidateInput } from '@modules/knowledge/candidates/knowledge-candidate.service'
import { FakeQueue, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { IntelAudiencePersonaEntity } from '../entities/intel-audience-persona.entity'
import type { IntelCollectionEntity } from '../entities/intel-collection.entity'
import type { IntelItemEntity } from '../entities/intel-item.entity'
import type { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import type { IntelTopicEntity } from '../entities/intel-topic.entity'
import { AudiencePersonaService } from '../personas/audience-persona.service'
import { IntelReviewService } from '../review/intel-review.service'
import {
  collectionRow,
  itemRow,
  personaRow,
  socialCollectionRow,
  socialConfig,
  fakeEnterpriseOwner,
  OWNER_PROFILE_ID,
  topicRow,
  videoRow,
} from './intel.fixtures'

describe('IntelReviewService', () => {
  let collections: InMemoryRepository<IntelCollectionEntity>
  let items: InMemoryRepository<IntelItemEntity>
  let topics: InMemoryRepository<IntelTopicEntity>
  let videos: InMemoryRepository<IntelSocialVideoEntity>
  let personas: InMemoryRepository<IntelAudiencePersonaEntity>
  let queue: FakeQueue
  let reviewer: MockReviewerAdapter
  let candidates: { submit: jest.Mock }
  let enterpriseProfiles: { resolveKnowledgeOwner: jest.Mock }
  let service: IntelReviewService
  const feedback = jest.fn()

  const reviewing = (overrides: Partial<IntelCollectionEntity> = {}): IntelCollectionEntity => {
    const collection = collections.seed(
      collectionRow({
        status: IntelCollectionStatus.REVIEWING,
        reviewAttempt: 1,
        newItemCount: 2,
        itemCount: 2,
        ...overrides,
      }),
    )
    items.seed(itemRow(collection.id, 1))
    items.seed(itemRow(collection.id, 2))
    return collection
  }

  beforeEach(() => {
    feedback.mockClear()
    collections = new InMemoryRepository<IntelCollectionEntity>()
    items = new InMemoryRepository<IntelItemEntity>()
    topics = new InMemoryRepository<IntelTopicEntity>()
    videos = new InMemoryRepository<IntelSocialVideoEntity>()
    personas = new InMemoryRepository<IntelAudiencePersonaEntity>({}, [
      ['placement', 'market', 'languageKey', 'topicKey', 'version'],
      ['collectionId', 'placement'],
    ])
    queue = new FakeQueue()
    reviewer = new MockReviewerAdapter()
    enterpriseProfiles = fakeEnterpriseOwner()
    candidates = {
      submit: jest.fn(async (inputs: SubmitKnowledgeCandidateInput[]) => ({
        created: inputs.length,
        candidateIds: new Map(inputs.map((input, index) => [input.sourceKey, `cand-${index}`])),
      })),
    }
    const config = socialConfig()
    service = new IntelReviewService(
      collections as never,
      items as never,
      reviewer,
      candidates as never,
      config as never,
      videos as never,
      topics as never,
      new AudiencePersonaService(
        personas as never,
        topics as never,
        videos as never,
        collections as never,
        queue as never,
        new MockAgentAdapter(),
        candidates as never,
        config as never,
        enterpriseProfiles as never,
      ),
      enterpriseProfiles as never,
      { feedback } as never,
    )
  })

  describe('爆款内容批次', () => {
    const reviewingSocial = (): IntelCollectionEntity => {
      const topic = topics.seed(topicRow('户外储能'))
      const tiktok = [1, 2].map(i => videos.seed(videoRow(topic.id, i)))
      const shorts = videos.seed(
        videoRow(topic.id, 3, {
          placement: SocialPlacement.YOUTUBE_SHORTS,
          url: 'https://www.youtube.com/shorts/abc',
        }),
      )
      const reels = videos.seed(
        videoRow(topic.id, 4, {
          placement: SocialPlacement.INSTAGRAM_REELS,
          url: 'https://www.instagram.com/reel/abc',
        }),
      )
      return collections.seed(
        socialCollectionRow(topic.id, {
          status: IntelCollectionStatus.REVIEWING,
          reviewAttempt: 1,
          itemCount: 4,
          newItemCount: 4,
          placements: [
            SocialPlacement.TIKTOK_FEED,
            SocialPlacement.YOUTUBE_SHORTS,
            SocialPlacement.INSTAGRAM_REELS,
          ],
          videoIds: [...tiktok, shorts, reels].map(video => video.id),
        }),
      )
    }

    it('以爆款内容材料校验，为每个有内容的版位创建画像并投递推断，不提交内容', async () => {
      const collection = reviewingSocial()
      const review = jest.spyOn(reviewer, 'review')

      const result = await service.review({ collectionId: collection.id, attempt: 1 })

      expect(review).toHaveBeenCalledWith(
        expect.objectContaining({
          subject: ScorecardSubject.INTEL_SOCIAL,
          material: expect.stringContaining('# 爆款内容采集批次'),
        }),
      )
      expect(candidates.submit).not.toHaveBeenCalled()
      expect(feedback).toHaveBeenCalledWith(
        { operation: 'collectSocialVideos', key: `${collection.id}-social` },
        {
          kind: AgentFeedbackKind.REVIEW,
          eventKey: `${collection.id}-review-1`,
          revision: 1,
          score: collections.rows.get(collection.id)!.reviewScorecard!.score,
        },
      )
      expect(personas.all()).toHaveLength(3)
      expect(personas.all().every(p => p.status === AudiencePersonaStatus.GENERATING)).toBe(true)
      expect(personas.all().every(p => p.collectionId === collection.id && p.version === 1)).toBe(
        true,
      )
      expect(personas.all().map(p => p.placement)).toEqual(collection.placements)
      expect(
        personas
          .all()
          .every(p => p.topicId === collection.topicId && p.market === collection.market),
      ).toBe(true)
      expect(queue.jobs.map(job => job.name)).toEqual([
        'intel-persona',
        'intel-persona',
        'intel-persona',
      ])
      expect(queue.jobs[0]!.opts.jobId).toBe(`${personas.all()[0]!.id}-persona`)
      expect(collections.rows.get(collection.id)).toMatchObject({
        status: IntelCollectionStatus.COMPLETED,
        reviewStatus: BotReviewStatus.COMPLETED,
        personaCount: 3,
        candidateCount: 0,
      })
      expect(result).toMatchObject({ collectionId: collection.id, skipped: false })
    })

    it('已有历史版本时新画像版本号递增；重新校验复用本批次已创建的画像', async () => {
      const collection = reviewingSocial()
      personas.seed(personaRow(collection.topicId, { status: AudiencePersonaStatus.COMPLETED }))

      await service.review({ collectionId: collection.id, attempt: 1 })
      const created = personas.all().filter(p => p.collectionId === collection.id)
      expect(created.find(p => p.placement === SocialPlacement.TIKTOK_FEED)!.version).toBe(2)

      Object.assign(collections.rows.get(collection.id)!, {
        status: IntelCollectionStatus.REVIEWING,
        reviewAttempt: 2,
        reviewStatus: BotReviewStatus.PENDING,
      })
      await service.review({ collectionId: collection.id, attempt: 2 })
      expect(personas.all().filter(p => p.collectionId === collection.id)).toHaveLength(3)
      expect(queue.jobs).toHaveLength(3)
    })

    it('评分表已保存但生成画像失败时，最终失败记录为生成用户画像失败', async () => {
      const collection = reviewingSocial()
      collections.rows.get(collection.id)!.reviewStatus = BotReviewStatus.COMPLETED
      await service.markFailed({ collectionId: collection.id, attempt: 1 }, new Error('redis'))
      expect(collections.rows.get(collection.id)!.error).toBe('生成用户画像失败：redis')
    })
  })

  it('保存评分表，把新资料提交为入库候选并完成批次', async () => {
    const collection = reviewing()
    const review = jest.spyOn(reviewer, 'review')

    const result = await service.review({ collectionId: collection.id, attempt: 1 })

    expect(review).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `${collection.id}-review-1`,
        subject: ScorecardSubject.INTEL_COLLECTION,
        timeoutMs: 1000,
        material: expect.stringContaining('## [2] 资料 2'),
      }),
    )
    const saved = collections.rows.get(collection.id)!
    expect(saved).toMatchObject({
      status: IntelCollectionStatus.COMPLETED,
      reviewStatus: BotReviewStatus.COMPLETED,
      candidateCount: 2,
    })
    expect(saved.reviewScorecard?.subject).toBe(ScorecardSubject.INTEL_COLLECTION)
    expect(feedback).toHaveBeenCalledWith(
      { operation: 'collectIntel', key: `${collection.id}-collect` },
      {
        kind: AgentFeedbackKind.REVIEW,
        eventKey: `${collection.id}-review-1`,
        revision: 1,
        score: saved.reviewScorecard!.score,
      },
    )
    expect(result).toEqual({ collectionId: collection.id, candidateCount: 2, skipped: false })

    const inputs = candidates.submit.mock.calls[0]![0] as SubmitKnowledgeCandidateInput[]
    expect(inputs).toHaveLength(2)
    expect(inputs[0]).toMatchObject({
      source: KnowledgeCandidateSource.INTEL,
      sourceKey: 'intel:hash-1',
      kind: KnowledgeEntryKind.SOURCE,
      title: '资料 1',
      category: 'industry',
      sourceUrl: 'https://example.com/1',
      profileId: OWNER_PROFILE_ID,
      scorecard: saved.reviewScorecard,
      metadata: {
        contentHash: 'hash-1',
        collectionId: collection.id,
        collector: IntelCollector.AGENT,
        provenance: expect.objectContaining({ sourceUrl: 'https://example.com/1' }),
      },
    })
  })

  it('爬虫采集不记 Agent 批次反馈，也不为候选关联 Agent 采集调用', async () => {
    const collection = reviewing({ collector: IntelCollector.CRAWLER })
    await service.review({ collectionId: collection.id, attempt: 1 })
    expect(feedback).not.toHaveBeenCalled()
    const inputs = candidates.submit.mock.calls[0]![0] as SubmitKnowledgeCandidateInput[]
    expect(inputs[0]!.metadata).toMatchObject({ collector: IntelCollector.CRAWLER })
  })

  it('候选归属批次指定的企业画像', async () => {
    const profileId = '00000000-0000-4000-8000-0000000000e2'
    const collection = reviewing({ profileId })
    await service.review({ collectionId: collection.id, attempt: 1 })
    expect(enterpriseProfiles.resolveKnowledgeOwner).toHaveBeenCalledWith(profileId)
    const inputs = candidates.submit.mock.calls[0]![0] as SubmitKnowledgeCandidateInput[]
    expect(inputs.map(input => input.profileId)).toEqual([profileId, profileId])
  })

  it('还没有企业画像时跳过入库提交，批次照常完成且候选数为 0', async () => {
    enterpriseProfiles.resolveKnowledgeOwner.mockResolvedValue(null)
    const collection = reviewing()
    const result = await service.review({ collectionId: collection.id, attempt: 1 })
    expect(candidates.submit).not.toHaveBeenCalled()
    expect(result).toEqual({ collectionId: collection.id, candidateCount: 0, skipped: false })
    expect(collections.rows.get(collection.id)).toMatchObject({
      status: IntelCollectionStatus.COMPLETED,
      reviewStatus: BotReviewStatus.COMPLETED,
      candidateCount: 0,
    })
  })

  it('跳过过期轮次或不在校验中的批次', async () => {
    const retried = reviewing({ reviewAttempt: 2 })
    const done = reviewing({ status: IntelCollectionStatus.COMPLETED })
    const review = jest.spyOn(reviewer, 'review')

    expect((await service.review({ collectionId: retried.id, attempt: 1 })).skipped).toBe(true)
    expect((await service.review({ collectionId: done.id, attempt: 1 })).skipped).toBe(true)
    expect(review).not.toHaveBeenCalled()
    expect(candidates.submit).not.toHaveBeenCalled()
    expect(feedback).not.toHaveBeenCalled()
  })

  it('评分表已保存但提交候选失败时，重试只补做提交', async () => {
    const collection = reviewing()
    candidates.submit.mockRejectedValueOnce(new Error('db down'))
    await expect(service.review({ collectionId: collection.id, attempt: 1 })).rejects.toThrow(
      'db down',
    )
    expect(collections.rows.get(collection.id)).toMatchObject({
      status: IntelCollectionStatus.REVIEWING,
      reviewStatus: BotReviewStatus.COMPLETED,
    })

    const review = jest.spyOn(reviewer, 'review')
    await service.review({ collectionId: collection.id, attempt: 1 })
    expect(review).not.toHaveBeenCalled()
    expect(feedback).toHaveBeenCalledTimes(1)
    expect(collections.rows.get(collection.id)).toMatchObject({
      status: IntelCollectionStatus.COMPLETED,
      candidateCount: 2,
    })
  })

  it('bot 校验失败时抛出错误交给队列重试', async () => {
    const collection = reviewing()
    jest.spyOn(reviewer, 'review').mockRejectedValue(new Error('bot timeout'))
    await expect(service.review({ collectionId: collection.id, attempt: 1 })).rejects.toThrow(
      'bot timeout',
    )
    expect(collections.rows.get(collection.id)!.reviewStatus).toBe(BotReviewStatus.RUNNING)
    expect(candidates.submit).not.toHaveBeenCalled()
  })

  it('最终失败：校验未完成时记录校验失败，资料不提交；评分表已保存时保留评分表只记录错误', async () => {
    const failedReview = reviewing({ reviewStatus: BotReviewStatus.RUNNING })
    await service.markFailed({ collectionId: failedReview.id, attempt: 1 }, new Error('bot down'))
    expect(collections.rows.get(failedReview.id)).toMatchObject({
      status: IntelCollectionStatus.COMPLETED,
      reviewStatus: BotReviewStatus.FAILED,
      reviewError: 'bot down',
      candidateCount: 0,
    })

    const failedSubmit = reviewing({ reviewStatus: BotReviewStatus.COMPLETED })
    await service.markFailed({ collectionId: failedSubmit.id, attempt: 1 }, new Error('db down'))
    expect(collections.rows.get(failedSubmit.id)).toMatchObject({
      status: IntelCollectionStatus.COMPLETED,
      reviewStatus: BotReviewStatus.COMPLETED,
      error: '提交入库审批失败：db down',
    })
  })
})

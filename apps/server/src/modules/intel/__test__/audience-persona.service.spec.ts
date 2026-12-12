/**
 * @file 用户画像服务测试
 * @description 验证推断任务取该槽位（配置 × 版位 × 市场 × 语言）播放量高的内容交给 Agent（幂等键 <画像 id>-persona）、保存画像并提交为 persona 类型的入库候选（沿用批次或当前工作空间的企业，原企业不可用时跳过提交；元数据带槽位键、版位、市场、语言与版本，标记为推断、附批次评分表）、累加批次候选数；批次按版位创建画像且重复执行复用；已完成但未提交时重试只补做提交；非 generating 跳过；结果不可用判定为不可重试；最终失败标记 failed；重新生成的 404 / 409 与版本递增；列表默认只返回每个槽位的最新版本。
 */
import { UnrecoverableError } from 'bullmq'
import {
  AudiencePersonaStatus,
  ErrorCode,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  OutputLanguage,
  PersonaConfidence,
  PublishMarket,
  SCORECARD_DIMENSIONS,
  ScorecardSubject,
  SocialPlacement,
  SocialPlatform,
} from '@knowframe/shared'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockReviewerAdapter } from '@integrations/reviewer/adapters/mock.adapter'
import type { SubmitKnowledgeCandidateInput } from '@modules/knowledge/candidates/knowledge-candidate.service'
import { FakeQueue, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { IntelAudiencePersonaEntity } from '../entities/intel-audience-persona.entity'
import type { IntelCollectionEntity } from '../entities/intel-collection.entity'
import type { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import type { IntelTopicEntity } from '../entities/intel-topic.entity'
import { AudiencePersonaService } from '../personas/audience-persona.service'
import type { PersonaSlot } from '../personas/persona-knowledge'
import {
  fakeEnterpriseOwner,
  OWNER_PROFILE_ID,
  personaRow,
  socialCollectionRow,
  socialConfig,
  topicRow,
  videoRow,
} from './intel.fixtures'

describe('AudiencePersonaService', () => {
  let personas: InMemoryRepository<IntelAudiencePersonaEntity>
  let topics: InMemoryRepository<IntelTopicEntity>
  let videos: InMemoryRepository<IntelSocialVideoEntity>
  let collections: InMemoryRepository<IntelCollectionEntity>
  let queue: FakeQueue
  let agent: MockAgentAdapter
  let candidates: { submit: jest.Mock }
  let enterpriseProfiles: { resolveKnowledgeOwner: jest.Mock }
  let service: AudiencePersonaService
  let topic: IntelTopicEntity

  const slotOf = (overrides: Partial<PersonaSlot> = {}): PersonaSlot => ({
    topicId: topic.id,
    placement: SocialPlacement.TIKTOK_FEED,
    market: PublishMarket.US,
    language: OutputLanguage.EN,
    ...overrides,
  })

  const expectConflict = async (promise: Promise<unknown>): Promise<void> => {
    await expect(promise).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
  }

  beforeEach(() => {
    personas = new InMemoryRepository<IntelAudiencePersonaEntity>({}, [
      ['placement', 'market', 'languageKey', 'topicKey', 'version'],
      ['collectionId', 'placement'],
    ])
    topics = new InMemoryRepository<IntelTopicEntity>()
    videos = new InMemoryRepository<IntelSocialVideoEntity>()
    collections = new InMemoryRepository<IntelCollectionEntity>()
    queue = new FakeQueue()
    agent = new MockAgentAdapter()
    enterpriseProfiles = fakeEnterpriseOwner()
    candidates = {
      submit: jest.fn(async (inputs: SubmitKnowledgeCandidateInput[]) => ({
        created: inputs.length,
        candidateIds: new Map(inputs.map(input => [input.sourceKey, 'cand-1'])),
      })),
    }
    service = new AudiencePersonaService(
      personas as never,
      topics as never,
      videos as never,
      collections as never,
      queue as never,
      agent,
      candidates as never,
      socialConfig({ INTEL_PERSONA_MAX_VIDEOS: 2 }) as never,
      enterpriseProfiles as never,
    )
    topic = topics.seed(topicRow('户外储能'))
  })

  describe('run', () => {
    it('取该槽位播放量最高的内容推断，保存画像并提交入库审批，累加批次候选数', async () => {
      for (const index of [1, 2, 3]) videos.seed(videoRow(topic.id, index))
      // 其他版位与其他配置的内容不作为依据
      videos.seed(
        videoRow(topic.id, 9, {
          placement: SocialPlacement.YOUTUBE_SHORTS,
          url: 'https://www.youtube.com/shorts/x9',
        }),
      )
      videos.seed(videoRow('other', 8, { url: 'https://www.tiktok.com/@x/video/8' }))
      const scorecard = await new MockReviewerAdapter().review({
        idempotencyKey: 'k',
        subject: ScorecardSubject.INTEL_SOCIAL,
        material: 'm',
        dimensions: SCORECARD_DIMENSIONS[ScorecardSubject.INTEL_SOCIAL],
        timeoutMs: 1,
      })
      const collection = collections.seed(
        socialCollectionRow(topic.id, { reviewScorecard: scorecard.scorecard }),
      )
      const persona = personas.seed(personaRow(topic.id, { collectionId: collection.id }))
      const infer = jest.spyOn(agent, 'inferAudiencePersona')

      const result = await service.run({ personaId: persona.id })

      expect(infer).toHaveBeenCalledWith(
        expect.objectContaining({ idempotencyKey: `${persona.id}-persona`, timeoutMs: 1000 }),
      )
      const prompt = infer.mock.calls[0]![0].prompt
      expect(prompt).toContain('「户外储能」行业在 TikTok 信息流 版位上')
      expect(prompt).toContain('/video/3')
      expect(prompt).toContain('/video/2')
      expect(prompt).not.toContain('/video/1')
      expect(prompt).not.toContain('/video/8')
      expect(prompt).not.toContain('/shorts/x9')
      expect(personas.rows.get(persona.id)).toMatchObject({
        status: AudiencePersonaStatus.COMPLETED,
        engine: 'mock',
        videoCount: 2,
        candidateId: 'cand-1',
        profile: expect.objectContaining({ confidence: PersonaConfidence.LOW }),
      })
      expect(result).toEqual({ personaId: persona.id, candidateId: 'cand-1', skipped: false })
      expect(collections.rows.get(collection.id)!.candidateCount).toBe(1)

      const [input] = candidates.submit.mock.calls[0]![0] as SubmitKnowledgeCandidateInput[]
      expect(input).toMatchObject({
        source: KnowledgeCandidateSource.AUDIENCE_PERSONA,
        sourceRef: persona.id,
        sourceKey: `audience-persona:${persona.id}`,
        kind: KnowledgeEntryKind.PERSONA,
        title: '户外储能 · TikTok 信息流 · 美国 · English 用户画像 v1',
        category: 'persona',
        profileId: OWNER_PROFILE_ID,
        scorecard: scorecard.scorecard,
        metadata: expect.objectContaining({
          slotKey: `persona:${topic.id}:tiktok-feed:us:en`,
          placement: SocialPlacement.TIKTOK_FEED,
          platform: SocialPlatform.TIKTOK,
          market: PublishMarket.US,
          language: OutputLanguage.EN,
          topicId: topic.id,
          topicName: '户外储能',
          personaId: persona.id,
          personaVersion: 1,
          collectionId: collection.id,
          inferred: true,
        }),
      })
      expect(input!.content).toContain('不是平台统计数据')
    })

    it('还没有企业画像时画像照常完成，但跳过入库提交', async () => {
      enterpriseProfiles.resolveKnowledgeOwner.mockResolvedValue(null)
      videos.seed(videoRow(topic.id, 1))
      const collection = collections.seed(socialCollectionRow(topic.id))
      const persona = personas.seed(personaRow(topic.id, { collectionId: collection.id }))
      await expect(service.run({ personaId: persona.id })).resolves.toEqual({
        personaId: persona.id,
        candidateId: null,
        skipped: false,
      })
      expect(candidates.submit).not.toHaveBeenCalled()
      expect(personas.rows.get(persona.id)).toMatchObject({
        status: AudiencePersonaStatus.COMPLETED,
        candidateId: null,
      })
      expect(collections.rows.get(collection.id)!.candidateCount).toBe(0)
    })

    it('通用画像不限配置取内容', async () => {
      videos.seed(videoRow('other', 1))
      const persona = personas.seed(personaRow(null))
      await service.run({ personaId: persona.id })
      expect(personas.rows.get(persona.id)).toMatchObject({
        status: AudiencePersonaStatus.COMPLETED,
        videoCount: 1,
      })
    })

    it('已完成但提交失败时，重试只补做提交且只累加一次候选数', async () => {
      videos.seed(videoRow(topic.id, 1))
      const collection = collections.seed(socialCollectionRow(topic.id))
      const persona = personas.seed(personaRow(topic.id, { collectionId: collection.id }))
      candidates.submit.mockRejectedValueOnce(new Error('db down'))
      await expect(service.run({ personaId: persona.id })).rejects.toThrow('db down')
      expect(personas.rows.get(persona.id)!.status).toBe(AudiencePersonaStatus.COMPLETED)

      const infer = jest.spyOn(agent, 'inferAudiencePersona')
      await service.run({ personaId: persona.id })
      await service.run({ personaId: persona.id })
      expect(infer).not.toHaveBeenCalled()
      expect(personas.rows.get(persona.id)!.candidateId).toBe('cand-1')
      expect(collections.rows.get(collection.id)!.candidateCount).toBe(1)
    })

    it('跳过已失败的画像；结果不可用、没有内容或配置已删除时判定为不可重试', async () => {
      const failed = personas.seed(personaRow(topic.id, { status: AudiencePersonaStatus.FAILED }))
      expect((await service.run({ personaId: failed.id })).skipped).toBe(true)

      const noVideos = personas.seed(personaRow(topic.id, { version: 2 }))
      await expect(service.run({ personaId: noVideos.id })).rejects.toBeInstanceOf(
        UnrecoverableError,
      )

      const orphan = personas.seed(personaRow('00000000-0000-4000-8000-000000000999'))
      await expect(service.run({ personaId: orphan.id })).rejects.toBeInstanceOf(UnrecoverableError)

      videos.seed(videoRow(topic.id, 1))
      jest
        .spyOn(agent, 'inferAudiencePersona')
        .mockResolvedValue({ output: { summary: '' }, engine: 'agy', durationMs: 1 })
      await expect(service.run({ personaId: noVideos.id })).rejects.toBeInstanceOf(
        UnrecoverableError,
      )
    })

    it('最终失败只标记仍在推断中的画像', async () => {
      const generating = personas.seed(personaRow(topic.id))
      const done = personas.seed(
        personaRow(topic.id, { version: 2, status: AudiencePersonaStatus.COMPLETED }),
      )
      await service.markFailed({ personaId: generating.id }, new Error('timeout'))
      await service.markFailed({ personaId: done.id }, new Error('timeout'))
      expect(personas.rows.get(generating.id)).toMatchObject({
        status: AudiencePersonaStatus.FAILED,
        error: 'timeout',
      })
      expect(personas.rows.get(done.id)!.status).toBe(AudiencePersonaStatus.COMPLETED)
    })
  })

  describe('createForCollection', () => {
    it('每个版位一个画像版本并投递推断任务，重复执行复用已创建的版本', async () => {
      personas.seed(personaRow(topic.id, { status: AudiencePersonaStatus.COMPLETED }))
      const slots = [slotOf(), slotOf({ placement: SocialPlacement.YOUTUBE_SHORTS }), slotOf()]

      const first = await service.createForCollection('c1', slots)
      const again = await service.createForCollection('c1', slots)

      expect(first.map(p => [p.placement, p.version])).toEqual([
        [SocialPlacement.TIKTOK_FEED, 2],
        [SocialPlacement.YOUTUBE_SHORTS, 1],
      ])
      expect(again.map(p => p.id)).toEqual(first.map(p => p.id))
      expect(personas.all()).toHaveLength(3)
      expect(queue.jobs.map(job => job.opts.jobId).sort()).toEqual(
        first.map(p => `${p.id}-persona`).sort(),
      )
    })
  })

  describe('regenerate', () => {
    const request = (): PersonaSlot => slotOf()

    it('创建下一个版本并投递推断任务', async () => {
      videos.seed(videoRow(topic.id, 1))
      personas.seed(personaRow(topic.id, { status: AudiencePersonaStatus.COMPLETED }))

      const view = await service.regenerate(request())

      expect(view).toMatchObject({
        topicName: '户外储能',
        placement: SocialPlacement.TIKTOK_FEED,
        version: 2,
        status: AudiencePersonaStatus.GENERATING,
        collectionId: null,
      })
      expect(queue.jobs).toEqual([
        {
          name: 'intel-persona',
          data: { personaId: view.id },
          opts: { jobId: `${view.id}-persona` },
        },
      ])
    })

    it('配置不存在返回 404；没有内容或已在生成中返回 409', async () => {
      await expect(
        service.regenerate({ ...request(), topicId: '00000000-0000-4000-8000-000000000999' }),
      ).rejects.toMatchObject({ errorCode: ErrorCode.NOT_FOUND })
      await expectConflict(service.regenerate(request()))

      videos.seed(videoRow(topic.id, 1))
      personas.seed(personaRow(topic.id))
      await expectConflict(service.regenerate(request()))
      expect(queue.jobs).toHaveLength(0)
    })

    it('下发失败时把新版本标记为 failed', async () => {
      videos.seed(videoRow(topic.id, 1))
      queue.add.mockRejectedValueOnce(new Error('redis down'))
      await expect(service.regenerate(request())).rejects.toThrow('redis down')
      expect(personas.all()[0]).toMatchObject({
        status: AudiencePersonaStatus.FAILED,
        error: '下发画像生成失败：redis down',
      })
    })
  })

  it('列表默认只返回每个槽位的最新版本，latest=false 返回全部版本', async () => {
    personas.seed(personaRow(topic.id, { version: 1 }))
    const latest = personas.seed(personaRow(topic.id, { version: 2 }))
    const shorts = personas.seed(
      personaRow(topic.id, { placement: SocialPlacement.YOUTUBE_SHORTS }),
    )
    const anyLanguage = personas.seed(personaRow(topic.id, { language: null }))

    const page = await service.list({ page: 1, pageSize: 20, latest: true })
    expect(page.total).toBe(3)
    expect(page.items.map(item => item.id).sort()).toEqual(
      [latest.id, shorts.id, anyLanguage.id].sort(),
    )
    expect(page.items[0]).toMatchObject({ topicName: '户外储能' })

    const all = await service.list({ page: 1, pageSize: 20, latest: false })
    expect(all.total).toBe(4)
  })
})

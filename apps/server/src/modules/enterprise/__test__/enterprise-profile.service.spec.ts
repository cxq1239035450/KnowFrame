/**
 * @file 企业画像服务测试
 * @description 验证画像创建与生成任务、按官网去重、失败处理、重新生成、人工编辑、提交入库审批、列表与删除；覆盖任务幂等、版本递增、候选结构和统一对外视图。
 */
import { UnrecoverableError } from 'bullmq'
import {
  EnterpriseProfileStatus,
  ErrorCode,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  PersonaConfidence,
} from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import type { SubmitKnowledgeCandidateInput } from '@modules/knowledge/candidates/knowledge-candidate.service'
import { FakeQueue, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { EnterpriseProfileEntity } from '../entities/enterprise-profile.entity'
import { EnterpriseProfileService } from '../profiles/enterprise-profile.service'
import { enterpriseConfig, profileContent, profileRow } from './enterprise.fixtures'

describe('EnterpriseProfileService', () => {
  let profiles: InMemoryRepository<EnterpriseProfileEntity>
  let queue: FakeQueue
  let agent: MockAgentAdapter
  let candidates: { submit: jest.Mock }
  let service: EnterpriseProfileService

  const expectConflict = async (promise: Promise<unknown>): Promise<void> => {
    await expect(promise).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
  }

  beforeEach(() => {
    profiles = new InMemoryRepository<EnterpriseProfileEntity>({}, ['websiteHost'])
    queue = new FakeQueue()
    agent = new MockAgentAdapter()
    candidates = {
      submit: jest.fn(async (inputs: SubmitKnowledgeCandidateInput[]) => ({
        created: inputs.length,
        candidateIds: new Map(inputs.map(input => [input.sourceKey, `cand-${input.sourceKey}`])),
      })),
    }
    service = new EnterpriseProfileService(
      profiles as never,
      queue as never,
      agent,
      candidates as never,
      enterpriseConfig(),
    )
  })

  describe('create', () => {
    it('保存为 generating 并在新企业的工作空间投递第 1 次生成任务', async () => {
      const previous = '00000000-0000-4000-8000-000000000001'
      const profile = await runInWorkspace(previous, () =>
        service.create({
          website: 'https://www.dqsvalve.com/',
          note: '主推控制阀',
        }),
      )
      expect(profile.id).not.toBe(previous)
      expect(profile).toMatchObject({
        status: EnterpriseProfileStatus.GENERATING,
        content: null,
        revision: 0,
        note: '主推控制阀',
      })
      expect(profiles.rows.get(profile.id)).toMatchObject({
        websiteHost: 'dqsvalve.com',
        attempt: 1,
      })
      expect(queue.jobs).toEqual([
        {
          name: 'enterprise-profile',
          data: { workspaceId: profile.id, profileId: profile.id, attempt: 1 },
          opts: { jobId: `${profile.id}-profile-1` },
        },
      ])
    })

    it('同一官网（不区分 www. 与大小写）返回 409', async () => {
      await service.create({ website: 'https://dqsvalve.com/', note: null })
      await expectConflict(service.create({ website: 'https://WWW.DQSVALVE.com/en', note: null }))
      expect(queue.jobs).toHaveLength(1)
    })

    it('投递失败时把画像标记为 failed', async () => {
      queue.add.mockRejectedValueOnce(new Error('redis down'))
      await expect(
        service.create({ website: 'https://dqsvalve.com/', note: null }),
      ).rejects.toThrow('redis down')
      expect(profiles.all()[0]).toMatchObject({
        status: EnterpriseProfileStatus.FAILED,
        error: '下发画像生成失败：redis down',
      })
    })
  })

  describe('run', () => {
    it('调用 Agent 生成画像，保存为 completed 且版本加 1', async () => {
      const row = profiles.seed(
        profileRow({
          status: EnterpriseProfileStatus.GENERATING,
          content: null,
          revision: 0,
          attempt: 2,
        }),
      )
      const profile = jest.spyOn(agent, 'profileEnterprise')
      const result = await service.run({ profileId: row.id, attempt: 2 })
      expect(result).toEqual({ profileId: row.id, skipped: false })
      expect(profile).toHaveBeenCalledWith(
        expect.objectContaining({ idempotencyKey: `${row.id}-profile-2`, timeoutMs: 900 }),
      )
      expect(profile.mock.calls[0]![0].prompt).toContain('官网：https://dqsvalve.com/')
      expect(profiles.rows.get(row.id)).toMatchObject({
        status: EnterpriseProfileStatus.COMPLETED,
        revision: 1,
        edited: false,
        engine: 'mock',
        content: expect.objectContaining({ confidence: PersonaConfidence.LOW }),
      })
    })

    it('次数不一致或不在生成中时跳过', async () => {
      const row = profiles.seed(
        profileRow({ status: EnterpriseProfileStatus.GENERATING, attempt: 3 }),
      )
      const profile = jest.spyOn(agent, 'profileEnterprise')
      expect(await service.run({ profileId: row.id, attempt: 2 })).toEqual({
        profileId: row.id,
        skipped: true,
      })
      const done = profiles.seed(profileRow({ websiteHost: 'b.com' }))
      expect((await service.run({ profileId: done.id, attempt: 1 })).skipped).toBe(true)
      expect(profile).not.toHaveBeenCalled()
    })

    it('Agent 结果不可用时判定为不可重试', async () => {
      const row = profiles.seed(
        profileRow({ status: EnterpriseProfileStatus.GENERATING, content: null }),
      )
      jest
        .spyOn(agent, 'profileEnterprise')
        .mockResolvedValue({ output: { name: 'x' }, engine: 'mock', durationMs: 0 })
      await expect(service.run({ profileId: row.id, attempt: 1 })).rejects.toBeInstanceOf(
        UnrecoverableError,
      )
      expect(profiles.rows.get(row.id)!.status).toBe(EnterpriseProfileStatus.GENERATING)
    })
  })

  it('markFailed 只标记次数一致、仍在生成中的画像', async () => {
    const row = profiles.seed(
      profileRow({ status: EnterpriseProfileStatus.GENERATING, attempt: 2 }),
    )
    await service.markFailed({ profileId: row.id, attempt: 1 }, new Error('old'))
    expect(profiles.rows.get(row.id)!.status).toBe(EnterpriseProfileStatus.GENERATING)
    await service.markFailed({ profileId: row.id, attempt: 2 }, new Error('timeout'))
    expect(profiles.rows.get(row.id)).toMatchObject({
      status: EnterpriseProfileStatus.FAILED,
      error: 'timeout',
    })
  })

  describe('regenerate', () => {
    it('生成任务仍在执行时返回 409；任务已结束时次数加 1、更新说明并保留原内容', async () => {
      const row = profiles.seed(
        profileRow({ status: EnterpriseProfileStatus.GENERATING, attempt: 1 }),
      )
      queue.states.set(`${row.id}-profile-1`, 'active')
      await expectConflict(service.regenerate(row.id, {}))

      queue.states.set(`${row.id}-profile-1`, 'failed')
      const profile = await service.regenerate(row.id, { note: '主推球阀' })
      expect(profile).toMatchObject({
        status: EnterpriseProfileStatus.GENERATING,
        note: '主推球阀',
        content: expect.objectContaining({ name: 'DQSV' }),
      })
      expect(profiles.rows.get(row.id)!.attempt).toBe(2)
      expect(queue.jobs.at(-1)!.opts.jobId).toBe(`${row.id}-profile-2`)
    })

    it('不传说明时沿用原说明', async () => {
      const row = profiles.seed(profileRow({ note: '原说明' }))
      expect((await service.regenerate(row.id, {})).note).toBe('原说明')
    })

    it('画像不存在返回 404', async () => {
      await expect(
        service.regenerate('00000000-0000-4000-8000-000000000000', {}),
      ).rejects.toMatchObject({ errorCode: ErrorCode.NOT_FOUND })
    })
  })

  describe('update', () => {
    it('整体替换可编辑内容，保留置信度与依据，版本加 1 并标记为已编辑', async () => {
      const row = profiles.seed(
        profileRow({ status: EnterpriseProfileStatus.FAILED, error: '上次失败' }),
      )
      const {
        confidence: _confidence,
        evidence: _evidence,
        ...editable
      } = profileContent({
        name: 'DQSV Valve',
        keywords: ['gate valve'],
      })
      const profile = await service.update(row.id, editable)
      expect(profile).toMatchObject({
        status: EnterpriseProfileStatus.COMPLETED,
        revision: 2,
        edited: true,
        error: null,
        content: {
          name: 'DQSV Valve',
          keywords: ['gate valve'],
          confidence: PersonaConfidence.MEDIUM,
          evidence: [{ url: 'https://dqsvalve.com/products', note: '产品列表' }],
        },
      })
    })

    it('生成中或还没有内容时返回 409', async () => {
      const { confidence: _c, evidence: _e, ...editable } = profileContent()
      const generating = profiles.seed(profileRow({ status: EnterpriseProfileStatus.GENERATING }))
      await expectConflict(service.update(generating.id, editable))
      const empty = profiles.seed(
        profileRow({ websiteHost: 'b.com', status: EnterpriseProfileStatus.FAILED, content: null }),
      )
      await expectConflict(service.update(empty.id, editable))
    })
  })

  describe('submitCandidate', () => {
    it('提交 enterprise 类型候选（槽位键按画像），同一版本只提交一次，编辑后按新版本提交', async () => {
      const row = profiles.seed(profileRow({ revision: 2 }))
      const profile = await service.submitCandidate(row.id)
      expect(profile).toMatchObject({
        candidateId: `cand-enterprise-profile:${row.id}-2`,
        candidateRevision: 2,
      })
      const [input] = candidates.submit.mock.calls[0]![0] as SubmitKnowledgeCandidateInput[]
      expect(input).toMatchObject({
        source: KnowledgeCandidateSource.ENTERPRISE_PROFILE,
        sourceRef: row.id,
        sourceKey: `enterprise-profile:${row.id}-2`,
        kind: KnowledgeEntryKind.ENTERPRISE,
        title: 'DQSV 企业画像 v2',
        sourceUrl: 'https://dqsvalve.com/',
        category: 'enterprise',
        profileId: row.id,
        scorecard: null,
        metadata: expect.objectContaining({
          slotKey: `enterprise:${row.id}`,
          personaVersion: 2,
          confidence: PersonaConfidence.MEDIUM,
        }),
      })

      await service.submitCandidate(row.id)
      expect(candidates.submit).toHaveBeenCalledTimes(1)

      const { confidence: _c, evidence: _e, ...editable } = profileContent()
      await service.update(row.id, editable)
      expect((await service.submitCandidate(row.id)).candidateRevision).toBe(3)
      expect(candidates.submit).toHaveBeenCalledTimes(2)
    })

    it('生成中返回 409', async () => {
      const row = profiles.seed(profileRow({ status: EnterpriseProfileStatus.GENERATING }))
      await expectConflict(service.submitCandidate(row.id))
    })
  })

  it('列表项与详情使用一致的对外视图', async () => {
    const row = profiles.seed(profileRow())
    const page = await service.list({ page: 1, pageSize: 20 })
    expect(page.items[0]).toEqual(await service.get(row.id))
  })

  it('只删除目标画像', async () => {
    const row = profiles.seed(profileRow())
    const other = profiles.seed(profileRow({ websiteHost: 'b.com' }))
    await service.remove(row.id)
    expect(profiles.rows.has(row.id)).toBe(false)
    expect(profiles.rows.has(other.id)).toBe(true)
  })
})

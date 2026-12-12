/**
 * @file 知识候选企业隔离测试
 * @description 验证相同来源在不同企业中独立提交、去重与回查，不接受含有其他企业归属的批量提交。
 */
import { KnowledgeCandidateSource, KnowledgeEntryKind } from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { BusinessException } from '@exceptions/business.exception'
import { FakeQueue, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import {
  KnowledgeCandidateService,
  type SubmitKnowledgeCandidateInput,
} from '../candidates/knowledge-candidate.service'
import type { KnowledgeCandidateEntity } from '../entities/knowledge-candidate.entity'
import type { KnowledgeEntryEntity } from '../entities/knowledge-entry.entity'
import { OWNER_PROFILE_ID } from './knowledge-candidate.fixtures'

const OTHER = '00000000-0000-4000-8000-0000000000e2'
const input: SubmitKnowledgeCandidateInput = {
  source: KnowledgeCandidateSource.INTEL,
  sourceRef: 'item-1',
  sourceKey: 'intel:hash-1',
  kind: KnowledgeEntryKind.SOURCE,
  title: '行业观察',
  content: '行业最新动态',
  sourceUrl: 'https://example.com/a',
  category: 'industry',
  profileId: null,
  metadata: {},
  scorecard: null,
}

describe('KnowledgeCandidateService 企业隔离', () => {
  const setup = () => {
    const candidates = new InMemoryRepository<KnowledgeCandidateEntity>({}, [
      ['profileId', 'sourceKey'],
    ])
    const entries = new InMemoryRepository<KnowledgeEntryEntity>()
    const queue = new FakeQueue()
    const service = new KnowledgeCandidateService(
      candidates as never,
      entries as never,
      queue as never,
    )
    return { candidates, entries, queue, service }
  }

  it('其他企业已有的条目不影响当前提交，每个企业重试时只返回自己的候选', async () => {
    const { entries, candidates, queue, service } = setup()
    const submit = (id: string) => runInWorkspace(id, () => service.submit([input]))
    const first = await submit(OWNER_PROFILE_ID)
    entries.seed({ profileId: OWNER_PROFILE_ID, sourceKey: input.sourceKey })
    const second = await submit(OTHER)
    expect(first.created).toBe(1)
    expect(second.created).toBe(1)
    expect(first.candidateIds).not.toEqual(second.candidateIds)
    expect(await submit(OWNER_PROFILE_ID)).toEqual({ ...first, created: 0 })
    expect(await submit(OTHER)).toEqual({ ...second, created: 0 })
    expect(candidates.all().map(row => row.profileId)).toEqual([OWNER_PROFILE_ID, OTHER])
    expect(queue.jobs).toHaveLength(2)
  })

  it('同一键重复出现时也要先校验所有归属，拒绝后整批不写库、不入队', async () => {
    const { candidates, queue, service } = setup()
    await expect(
      runInWorkspace(OWNER_PROFILE_ID, () =>
        service.submit([{ ...input, profileId: OTHER }, input]),
      ),
    ).rejects.toBeInstanceOf(BusinessException)
    expect(candidates.all()).toEqual([])
    expect(queue.jobs).toEqual([])
  })
})

/**
 * @file 企业画像查询服务测试
 * @description 验证任务按工作空间固定企业、画像删除或不可用时不把资料转交其他企业，以及关联行业配置的读写与配置删除后解除关联。
 */
import { EnterpriseProfileStatus, ErrorCode } from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { EnterpriseProfileEntity } from '../entities/enterprise-profile.entity'
import { EnterpriseProfileQueryService } from '../profiles/enterprise-profile-query.service'
import { profileRow } from './enterprise.fixtures'

describe('EnterpriseProfileQueryService', () => {
  let profiles: InMemoryRepository<EnterpriseProfileEntity>
  let service: EnterpriseProfileQueryService

  beforeEach(() => {
    profiles = new InMemoryRepository<EnterpriseProfileEntity>()
    service = new EnterpriseProfileQueryService(profiles as never)
  })

  it('显式 id 返回已完成画像的内容', async () => {
    const profile = profiles.seed(profileRow())
    await expect(service.resolveContentForPrompt(profile.id)).resolves.toBe(profile.content)
  })

  it('显式 id 不存在、未完成或没有内容时抛出业务错误', async () => {
    await expect(
      service.resolveContentForPrompt('00000000-0000-4000-8000-000000000000'),
    ).rejects.toMatchObject({ errorCode: ErrorCode.NOT_FOUND })
    const generating = profiles.seed(profileRow({ status: EnterpriseProfileStatus.GENERATING }))
    await expect(service.resolveContentForPrompt(generating.id)).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
    const failed = profiles.seed(
      profileRow({ websiteHost: 'failed.com', status: EnterpriseProfileStatus.FAILED }),
    )
    await expect(service.resolveContentForPrompt(failed.id)).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
    const empty = profiles.seed(profileRow({ websiteHost: 'empty.com', content: null }))
    await expect(service.resolveContentForPrompt(empty.id)).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
  })

  it('自动选择只取当前空间的画像和归属，其他企业更新不影响排队中的任务', async () => {
    const current = profiles.seed(profileRow({ updatedAt: new Date('2026-01-01') }))
    const newer = profiles.seed(
      profileRow({ websiteHost: 'newer.example', updatedAt: new Date('2026-03-01') }),
    )
    await runInWorkspace(current.id, async () => {
      await expect(service.resolveContentForPrompt()).resolves.toBe(current.content)
      await expect(service.resolveKnowledgeOwner(null)).resolves.toBe(current.id)
      await expect(service.resolveContentOrNull(newer.id)).rejects.toMatchObject({
        errorCode: ErrorCode.INVALID_STATE,
      })
      await expect(service.resolveKnowledgeOwner(newer.id)).rejects.toMatchObject({
        errorCode: ErrorCode.INVALID_STATE,
      })
      await expect(service.getLinkedTopicId(newer.id)).rejects.toMatchObject({
        errorCode: ErrorCode.INVALID_STATE,
      })
      await expect(service.attachTopic(newer.id, 'other-topic')).rejects.toMatchObject({
        errorCode: ErrorCode.INVALID_STATE,
      })
      profiles.rows.delete(current.id)
      await expect(service.resolveContentOrNull(current.id)).resolves.toBeNull()
      await expect(service.resolveKnowledgeOwner(current.id)).resolves.toBeNull()
    })
  })

  it('容错解析：显式画像不可用时返回 null，可用时返回内容', async () => {
    await expect(
      service.resolveContentOrNull('00000000-0000-4000-8000-000000000000'),
    ).resolves.toBeNull()
    const generating = profiles.seed(profileRow({ status: EnterpriseProfileStatus.GENERATING }))
    await expect(service.resolveContentOrNull(generating.id)).resolves.toBeNull()
    const completed = profiles.seed(
      profileRow({ websiteHost: 'done.com', updatedAt: new Date('2026-02-01T00:00:00.000Z') }),
    )
    await expect(service.resolveContentOrNull(completed.id)).resolves.toBe(completed.content)
    await expect(service.resolveContentOrNull(null)).resolves.toBeNull()
  })

  it('没有明确归属时不取其他企业，已指定但正在生成的画像仍可归属', async () => {
    const generating = profiles.seed(profileRow({ status: EnterpriseProfileStatus.GENERATING }))
    await expect(service.resolveKnowledgeOwner(generating.id)).resolves.toBe(generating.id)
    await expect(service.resolveKnowledgeOwner(null)).resolves.toBeNull()
    await expect(
      service.resolveKnowledgeOwner('00000000-0000-4000-8000-000000000000'),
    ).resolves.toBeNull()
  })

  it('读取并更新画像关联的行业采集配置', async () => {
    const profile = profiles.seed(profileRow())
    await expect(service.getLinkedTopicId(profile.id)).resolves.toBeNull()
    await service.attachTopic(profile.id, '00000000-0000-4000-8000-0000000000a0')
    expect(profiles.rows.get(profile.id)?.topicId).toBe('00000000-0000-4000-8000-0000000000a0')
    await expect(service.getLinkedTopicId(profile.id)).resolves.toBe(
      '00000000-0000-4000-8000-0000000000a0',
    )
  })

  it('配置删除后解除关联它的画像，其他画像不受影响', async () => {
    const topicId = '00000000-0000-4000-8000-0000000000a0'
    const linked = profiles.seed(profileRow({ topicId }))
    const other = profiles.seed(
      profileRow({ websiteHost: 'other.com', topicId: '00000000-0000-4000-8000-0000000000b0' }),
    )
    await expect(service.detachTopic(topicId)).resolves.toBe(1)
    expect(profiles.rows.get(linked.id)?.topicId).toBeNull()
    expect(profiles.rows.get(other.id)?.topicId).toBe('00000000-0000-4000-8000-0000000000b0')
    await expect(service.detachTopic(topicId)).resolves.toBe(0)
  })

  it('关联配置时画像不存在返回 404', async () => {
    const id = '00000000-0000-4000-8000-000000000000'
    await expect(service.attachTopic(id, 'topic-1')).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
    await expect(service.getLinkedTopicId(id)).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
  })
})

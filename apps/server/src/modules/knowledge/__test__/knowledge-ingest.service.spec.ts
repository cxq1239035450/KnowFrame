/**
 * @file 知识入库服务测试
 * @description 验证向量维度校验、作品归档与入库候选写入（条目带候选的归属企业）的幂等性（只在调用方传入的事务内写库、不开启新事务、不生成向量），以及带 slotKey 的候选按槽位追加版本（新建、并发新建冲突后追加、移动当前版本、旧画像不移动、重复入库幂等）。
 */
import type { EntityManager } from 'typeorm'
import { KnowledgeEntryKind } from '@knowframe/shared'
import { IntegrationError } from '@integrations/integration.error'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { MockLlmAdapter } from '@integrations/llm/adapters/mock.adapter'
import type { LlmPort } from '@integrations/llm/llm.port'
import { KnowledgeEntryEntity } from '../entities/knowledge-entry.entity'
import { KnowledgeVersionEntity } from '../entities/knowledge-version.entity'
import {
  candidateEmbeddingText,
  KnowledgeIngestService,
  shouldMoveCurrentVersion,
  slotKeyOf,
} from '../ingest/knowledge-ingest.service'
import { EMBEDDING_DIMENSIONS } from '../knowledge.constants'

const EMBEDDING = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.01)

describe('KnowledgeIngestService', () => {
  let saved: Array<{ entity: unknown; data: Record<string, unknown> }>
  let inserted: Array<Record<string, unknown>>
  /** 忽略冲突插入的返回行；为空表示幂等键冲突 */
  let insertReturns: Array<{ id: string }> | null
  let entryRepository: { exists: jest.Mock }
  let manager: {
    findOne: jest.Mock
    createQueryBuilder: () => unknown
    create: (
      entity: unknown,
      data: Record<string, unknown>,
    ) => { entity: unknown; data: Record<string, unknown> }
    save: jest.Mock
    findOneOrFail: jest.Mock
    find: jest.Mock
    update: jest.Mock
  }
  let dataSource: { transaction: jest.Mock }
  let llm: LlmPort
  let service: KnowledgeIngestService

  beforeEach(() => {
    saved = []
    inserted = []
    insertReturns = null
    const builder = {
      insert: () => builder,
      into: () => builder,
      values: (values: Record<string, unknown>) => {
        inserted.push(values)
        return builder
      },
      orIgnore: () => builder,
      returning: () => builder,
      execute: async () => ({ raw: insertReturns ?? [{ id: `entry-new-${inserted.length}` }] }),
    }
    manager = {
      findOne: jest.fn().mockResolvedValue(null),
      createQueryBuilder: () => builder,
      create: (entity: unknown, data: Record<string, unknown>) => ({ entity, data }),
      save: jest.fn(async (row: { entity: unknown; data: Record<string, unknown> }) => {
        saved.push(row)
        return { id: `id-${saved.length}`, ...row.data }
      }),
      findOneOrFail: jest.fn(async () => ({ id: 'entry-1', currentVersion: 2 })),
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
    }
    dataSource = {
      transaction: jest.fn(async (fn: (m: typeof manager) => unknown) => fn(manager)),
    }
    entryRepository = { exists: jest.fn().mockResolvedValue(false) }
    llm = new MockLlmAdapter()
    service = new KnowledgeIngestService(dataSource as never, entryRepository as never, llm)
  })

  it('同一任务的作品只归档一次', async () => {
    entryRepository.exists.mockResolvedValue(true)
    await service.archiveWork({
      taskId: 't1',
      title: '作品',
      requirement: '需求',
      round: 0,
      reviewComments: '',
      deliverable: {
        script: '脚本',
        storyboard: [],
        shotKeys: [],
        voiceoverKey: 'v',
        subtitles: '',
        videoKey: 'k',
        qc: { score: 100, passed: true, issues: [] },
        citations: [],
      },
    })
    expect(saved).toHaveLength(0)
  })

  it('作品归档在自己的事务内新建条目与版本', async () => {
    await service.archiveWork({
      taskId: 't2',
      title: '作品',
      requirement: '需求',
      round: 1,
      reviewComments: '',
      deliverable: {
        script: '脚本',
        storyboard: [],
        shotKeys: [],
        voiceoverKey: 'v',
        subtitles: '',
        videoKey: 'k',
        qc: { score: 90, passed: true, issues: [] },
        citations: [],
      },
    })
    expect(dataSource.transaction).toHaveBeenCalledTimes(1)
    expect(inserted).toEqual([
      expect.objectContaining({ sourceKey: 'task:t2', profileId: null, currentVersion: 1 }),
    ])
    expect(saved[0]).toMatchObject({
      entity: KnowledgeVersionEntity,
      data: { entryId: 'entry-new-1', version: 1 },
    })
  })

  describe('embedCandidate', () => {
    it('按标题与正文生成向量', async () => {
      const embed = jest.spyOn(llm, 'embed')
      const vector = await service.embedCandidate({
        sourceKey: 'intel:a',
        kind: KnowledgeEntryKind.SOURCE,
        title: '标题',
        category: null,
        content: '正文',
        sourceUrl: null,
        profileId: null,
        metadata: {},
      })
      expect(vector).toHaveLength(EMBEDDING_DIMENSIONS)
      expect(embed).toHaveBeenCalledWith({
        texts: ['标题\n正文'],
        dimensions: EMBEDDING_DIMENSIONS,
      })
      expect(candidateEmbeddingText({ title: '标题', content: '正文' })).toBe('标题\n正文')
    })

    it('向量维度不符时抛出不可重试的接入错误', async () => {
      jest.spyOn(llm, 'embed').mockResolvedValue([[0.1, 0.2]])
      await expect(
        service.embedCandidate({
          sourceKey: 'intel:a',
          kind: KnowledgeEntryKind.SOURCE,
          title: '标题',
          category: null,
          content: '正文',
          sourceUrl: null,
          profileId: null,
          metadata: {},
        }),
      ).rejects.toBeInstanceOf(IntegrationError)
    })
  })

  describe('ingestCandidate', () => {
    const candidate = {
      sourceKey: 'intel:a',
      kind: KnowledgeEntryKind.SOURCE,
      title: '资料 a',
      category: 'industry',
      content: '内容 a',
      sourceUrl: 'https://example.com/a',
      profileId: 'profile-dqs',
      metadata: { candidateId: 'c1' },
    }
    const ingest = (input: Parameters<KnowledgeIngestService['ingestCandidate']>[1]) =>
      service.ingestCandidate(manager as unknown as EntityManager, input, EMBEDDING)

    it('在传入的事务内新建条目（带归属企业）与首个版本，不开启新事务也不生成向量', async () => {
      const embed = jest.spyOn(llm, 'embed')
      expect(await ingest(candidate)).toEqual({ entryId: 'entry-new-1', created: true })
      expect(inserted).toEqual([
        expect.objectContaining({
          sourceKey: 'intel:a',
          kind: KnowledgeEntryKind.SOURCE,
          title: '资料 a',
          category: 'industry',
          profileId: 'profile-dqs',
          currentVersion: 1,
        }),
      ])
      const version = saved.find(row => row.entity === KnowledgeVersionEntity)?.data
      expect(version).toMatchObject({
        entryId: 'entry-new-1',
        version: 1,
        content: '内容 a',
        metadata: { candidateId: 'c1' },
        embedding: EMBEDDING,
      })
      expect(dataSource.transaction).not.toHaveBeenCalled()
      expect(embed).not.toHaveBeenCalled()
    })

    it('预先生成的向量维度不符时拒绝写入', async () => {
      await expect(
        service.ingestCandidate(manager as unknown as EntityManager, candidate, [0.1]),
      ).rejects.toThrow('维度')
      expect(inserted).toHaveLength(0)
    })

    it('幂等键已存在时返回已有条目，不写入', async () => {
      manager.findOne.mockResolvedValue({ id: 'entry-9' })
      expect(await ingest(candidate)).toEqual({ entryId: 'entry-9', created: false })
      expect(inserted).toHaveLength(0)
      expect(saved).toHaveLength(0)
    })

    it('并发写入同一幂等键（忽略冲突未插入）时返回已有条目，不写版本', async () => {
      insertReturns = []
      manager.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'entry-raced' })
      expect(await ingest(candidate)).toEqual({ entryId: 'entry-raced', created: false })
      expect(saved).toHaveLength(0)
    })
  })

  describe('ingestCandidate 槽位写入', () => {
    const persona = (personaVersion: number | undefined, id = `p${personaVersion}`) => ({
      sourceKey: `audience-persona:${id}`,
      kind: KnowledgeEntryKind.PERSONA,
      title: `画像 ${id}`,
      category: 'audience-persona',
      content: `画像正文 ${id}`,
      sourceUrl: null,
      profileId: 'profile-dqs',
      metadata: {
        slotKey: 'persona:general:tiktok-feed:us:en',
        placement: 'tiktok-feed',
        market: 'us',
        language: 'en',
        ...(personaVersion !== undefined && { personaVersion }),
      },
    })
    const ingest = (input: ReturnType<typeof persona>) =>
      service.ingestCandidate(manager as unknown as EntityManager, input, EMBEDDING)

    it('相同画像槽位按企业查找和加锁，不接受其他企业的候选', async () => {
      const owner = '00000000-0000-4000-8000-0000000000e1'
      await runInWorkspace(owner, async () => {
        await expect(ingest(persona(1))).rejects.toThrow('工作空间不一致')
        expect(manager.findOne).not.toHaveBeenCalled()
        manager.findOne.mockResolvedValueOnce({ id: 'entry-owner' })
        await ingest({ ...persona(1), profileId: owner })
        expect(manager.findOne).toHaveBeenCalledWith(
          KnowledgeEntryEntity,
          expect.objectContaining({
            where: { profileId: owner, sourceKey: 'persona:general:tiktok-feed:us:en' },
          }),
        )
        expect(manager.findOneOrFail).toHaveBeenCalledWith(KnowledgeEntryEntity, {
          where: { profileId: owner, id: 'entry-owner' },
          lock: { mode: 'pessimistic_write' },
        })
      })
    })

    it('槽位条目不存在时以 slotKey 新建条目，版本元数据记录 candidateSourceKey', async () => {
      expect(await ingest(persona(1))).toEqual({ entryId: 'entry-new-1', created: true })
      expect(manager.findOne).toHaveBeenCalledWith(
        KnowledgeEntryEntity,
        expect.objectContaining({ where: { sourceKey: 'persona:general:tiktok-feed:us:en' } }),
      )
      expect(inserted[0]).toMatchObject({
        sourceKey: 'persona:general:tiktok-feed:us:en',
        kind: KnowledgeEntryKind.PERSONA,
        currentVersion: 1,
      })
      expect(saved.find(row => row.entity === KnowledgeVersionEntity)?.data).toMatchObject({
        version: 1,
        metadata: { candidateSourceKey: 'audience-persona:p1', personaVersion: 1 },
      })
    })

    it('并发新建同一槽位冲突时改为在行锁内追加版本', async () => {
      insertReturns = []
      manager.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'entry-1' })
      manager.findOneOrFail.mockResolvedValue({ id: 'entry-1', currentVersion: 1 })
      manager.find.mockResolvedValue([
        { version: 1, metadata: { candidateSourceKey: 'audience-persona:p1', personaVersion: 1 } },
      ])
      expect(await ingest(persona(2))).toEqual({ entryId: 'entry-1', created: true })
      expect(saved).toHaveLength(1)
      expect(saved[0]?.data).toMatchObject({ entryId: 'entry-1', version: 2 })
    })

    it('槽位条目已存在时在行锁内追加版本，画像版本更新时移动当前版本与标题', async () => {
      manager.findOne.mockResolvedValue({ id: 'entry-1' })
      manager.find.mockResolvedValue([
        { version: 1, metadata: { candidateSourceKey: 'audience-persona:p1', personaVersion: 1 } },
        { version: 2, metadata: { candidateSourceKey: 'audience-persona:p2', personaVersion: 2 } },
      ])
      expect(await ingest(persona(3))).toEqual({ entryId: 'entry-1', created: true })
      expect(manager.findOneOrFail).toHaveBeenCalledWith(KnowledgeEntryEntity, {
        where: { id: 'entry-1' },
        lock: { mode: 'pessimistic_write' },
      })
      expect(dataSource.transaction).not.toHaveBeenCalled()
      expect(saved).toHaveLength(1)
      expect(saved[0]).toMatchObject({
        entity: KnowledgeVersionEntity,
        data: {
          entryId: 'entry-1',
          version: 3,
          content: '画像正文 p3',
          metadata: { candidateSourceKey: 'audience-persona:p3', personaVersion: 3 },
        },
      })
      expect(manager.update).toHaveBeenCalledWith(
        KnowledgeEntryEntity,
        { id: 'entry-1' },
        { currentVersion: 3, title: '画像 p3' },
      )
    })

    it('晚审批的旧画像只追加版本，不移动当前版本；版本号取已有最大版本之后', async () => {
      manager.findOne.mockResolvedValue({ id: 'entry-1' })
      manager.findOneOrFail.mockResolvedValue({ id: 'entry-1', currentVersion: 2 })
      manager.find.mockResolvedValue([
        { version: 1, metadata: { candidateSourceKey: 'audience-persona:p1', personaVersion: 1 } },
        { version: 2, metadata: { candidateSourceKey: 'audience-persona:p5', personaVersion: 5 } },
        { version: 3, metadata: { candidateSourceKey: 'audience-persona:p3', personaVersion: 3 } },
      ])
      expect(await ingest(persona(4))).toEqual({ entryId: 'entry-1', created: true })
      expect(saved[0]?.data).toMatchObject({ version: 4 })
      expect(manager.update).not.toHaveBeenCalled()
    })

    it('同一候选已写入槽位条目时幂等返回，不再追加', async () => {
      manager.findOne.mockResolvedValue({ id: 'entry-1' })
      manager.find.mockResolvedValue([
        { version: 1, metadata: { candidateSourceKey: 'audience-persona:p2' } },
      ])
      expect(await ingest(persona(2))).toEqual({ entryId: 'entry-1', created: false })
      expect(saved).toHaveLength(0)
    })
  })
  describe('shouldMoveCurrentVersion', () => {
    it('画像版本号不小于当前版本时移动，任一方缺少版本号时移动', () => {
      expect(shouldMoveCurrentVersion({ personaVersion: 2 }, { personaVersion: 2 })).toBe(true)
      expect(shouldMoveCurrentVersion({ personaVersion: 3 }, { personaVersion: 2 })).toBe(true)
      expect(shouldMoveCurrentVersion({ personaVersion: 1 }, { personaVersion: 2 })).toBe(false)
      expect(shouldMoveCurrentVersion({}, { personaVersion: 2 })).toBe(true)
      expect(shouldMoveCurrentVersion({ personaVersion: 1 }, null)).toBe(true)
    })

    it('slotKeyOf 只接受非空字符串', () => {
      expect(slotKeyOf({ slotKey: ' persona:a ' })).toBe('persona:a')
      expect(slotKeyOf({ slotKey: '  ' })).toBeNull()
      expect(slotKeyOf({ slotKey: 1 })).toBeNull()
      expect(slotKeyOf({})).toBeNull()
    })
  })
})

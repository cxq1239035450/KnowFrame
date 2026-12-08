/**
 * @file 知识入库服务测试
 * @description 验证向量维度校验、作品归档与入库候选写入的幂等性，以及带 slotKey 的候选按槽位追加版本（新建、移动当前版本、旧画像不移动、重复入库幂等）。
 */
import { KnowledgeEntryKind } from '@knowframe/shared'
import { IntegrationError } from '@integrations/integration.error'
import { MockLlmAdapter } from '@integrations/llm/adapters/mock.adapter'
import type { LlmPort } from '@integrations/llm/llm.port'
import { KnowledgeEntryEntity } from '../entities/knowledge-entry.entity'
import { KnowledgeVersionEntity } from '../entities/knowledge-version.entity'
import {
  KnowledgeIngestService,
  shouldMoveCurrentVersion,
  slotKeyOf,
} from '../ingest/knowledge-ingest.service'
import { EMBEDDING_DIMENSIONS } from '../knowledge.constants'

describe('KnowledgeIngestService', () => {
  let saved: Array<{ entity: unknown; data: Record<string, unknown> }>
  let entryRepository: { exists: jest.Mock; findOne: jest.Mock }
  let manager: {
    create: (
      entity: unknown,
      data: Record<string, unknown>,
    ) => { entity: unknown; data: Record<string, unknown> }
    save: jest.Mock
    findOneOrFail: jest.Mock
    find: jest.Mock
    update: jest.Mock
  }
  let dataSource: { transaction: jest.Mock; query: jest.Mock }
  let llm: LlmPort
  let service: KnowledgeIngestService

  beforeEach(() => {
    saved = []
    manager = {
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
      query: jest.fn().mockResolvedValue([]),
    }
    entryRepository = {
      exists: jest.fn().mockResolvedValue(false),
      findOne: jest.fn().mockResolvedValue(null),
    }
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

  describe('ingestCandidate', () => {
    const candidate = {
      sourceKey: 'intel:a',
      kind: KnowledgeEntryKind.SOURCE,
      title: '资料 a',
      category: 'industry',
      content: '内容 a',
      sourceUrl: 'https://example.com/a',
      metadata: { candidateId: 'c1' },
    }

    it('新建条目与首个版本，返回条目 id', async () => {
      expect(await service.ingestCandidate(candidate)).toEqual({ entryId: 'id-1', created: true })
      expect(saved.find(row => row.entity === KnowledgeEntryEntity)?.data).toMatchObject({
        sourceKey: 'intel:a',
        kind: KnowledgeEntryKind.SOURCE,
        title: '资料 a',
        category: 'industry',
      })
      const version = saved.find(row => row.entity === KnowledgeVersionEntity)?.data
      expect(version).toMatchObject({
        version: 1,
        content: '内容 a',
        metadata: { candidateId: 'c1' },
      })
      expect((version?.embedding as number[]).length).toBe(EMBEDDING_DIMENSIONS)
    })

    it('向量维度不符时拒绝入库', async () => {
      jest.spyOn(llm, 'embed').mockResolvedValue([[0.1, 0.2]])
      await expect(service.ingestCandidate(candidate)).rejects.toBeInstanceOf(IntegrationError)
      expect(saved).toHaveLength(0)
    })

    it('幂等键已存在时返回已有条目，不生成向量也不写入', async () => {
      entryRepository.findOne.mockResolvedValue({ id: 'entry-9' })
      const embed = jest.spyOn(llm, 'embed')
      expect(await service.ingestCandidate(candidate)).toEqual({
        entryId: 'entry-9',
        created: false,
      })
      expect(embed).not.toHaveBeenCalled()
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
      metadata: {
        slotKey: 'persona:general:tiktok-feed:us:en',
        placement: 'tiktok-feed',
        market: 'us',
        language: 'en',
        ...(personaVersion !== undefined && { personaVersion }),
      },
    })

    it('槽位条目不存在时以 slotKey 新建条目，版本元数据记录 candidateSourceKey', async () => {
      expect(await service.ingestCandidate(persona(1))).toEqual({ entryId: 'id-1', created: true })
      expect(entryRepository.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { sourceKey: 'persona:general:tiktok-feed:us:en' } }),
      )
      expect(saved.find(row => row.entity === KnowledgeEntryEntity)?.data).toMatchObject({
        sourceKey: 'persona:general:tiktok-feed:us:en',
        kind: KnowledgeEntryKind.PERSONA,
        currentVersion: 1,
      })
      expect(saved.find(row => row.entity === KnowledgeVersionEntity)?.data).toMatchObject({
        version: 1,
        metadata: { candidateSourceKey: 'audience-persona:p1', personaVersion: 1 },
      })
    })

    it('槽位条目已存在时在行锁内追加版本，画像版本更新时移动当前版本与标题', async () => {
      entryRepository.findOne.mockResolvedValue({ id: 'entry-1' })
      manager.find.mockResolvedValue([
        { version: 1, metadata: { candidateSourceKey: 'audience-persona:p1', personaVersion: 1 } },
        { version: 2, metadata: { candidateSourceKey: 'audience-persona:p2', personaVersion: 2 } },
      ])
      expect(await service.ingestCandidate(persona(3))).toEqual({
        entryId: 'entry-1',
        created: true,
      })
      expect(manager.findOneOrFail).toHaveBeenCalledWith(KnowledgeEntryEntity, {
        where: { id: 'entry-1' },
        lock: { mode: 'pessimistic_write' },
      })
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
      entryRepository.findOne.mockResolvedValue({ id: 'entry-1' })
      manager.findOneOrFail.mockResolvedValue({ id: 'entry-1', currentVersion: 2 })
      manager.find.mockResolvedValue([
        { version: 1, metadata: { candidateSourceKey: 'audience-persona:p1', personaVersion: 1 } },
        { version: 2, metadata: { candidateSourceKey: 'audience-persona:p5', personaVersion: 5 } },
        { version: 3, metadata: { candidateSourceKey: 'audience-persona:p3', personaVersion: 3 } },
      ])
      expect(await service.ingestCandidate(persona(4))).toEqual({
        entryId: 'entry-1',
        created: true,
      })
      expect(saved[0]?.data).toMatchObject({ version: 4 })
      expect(manager.update).not.toHaveBeenCalled()
    })

    it('同一候选重复入库时幂等返回，不生成向量也不写入', async () => {
      entryRepository.findOne.mockResolvedValue({ id: 'entry-1' })
      dataSource.query.mockResolvedValue([{ '?column?': 1 }])
      const embed = jest.spyOn(llm, 'embed')
      expect(await service.ingestCandidate(persona(2))).toEqual({
        entryId: 'entry-1',
        created: false,
      })
      expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining('candidateSourceKey'), [
        'entry-1',
        'audience-persona:p2',
      ])
      expect(embed).not.toHaveBeenCalled()
      expect(saved).toHaveLength(0)
    })

    it('行锁内发现该候选已写入（并发审批）时不再追加', async () => {
      entryRepository.findOne.mockResolvedValue({ id: 'entry-1' })
      manager.find.mockResolvedValue([
        { version: 1, metadata: { candidateSourceKey: 'audience-persona:p2' } },
      ])
      expect(await service.ingestCandidate(persona(2))).toEqual({
        entryId: 'entry-1',
        created: false,
      })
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

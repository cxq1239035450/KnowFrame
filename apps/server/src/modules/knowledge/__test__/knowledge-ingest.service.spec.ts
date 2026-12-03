/**
 * @file 知识入库服务测试
 * @description 验证资料去重、幂等跳过、向量维度校验与作品归档的幂等性。
 */
import { IntelSourceType } from '@knowframe/shared'
import { IntegrationError } from '@integrations/integration.error'
import { MockLlmAdapter } from '@integrations/llm/adapters/mock.adapter'
import type { LlmPort } from '@integrations/llm/llm.port'
import { KnowledgeEntryEntity } from '../entities/knowledge-entry.entity'
import { KnowledgeVersionEntity } from '../entities/knowledge-version.entity'
import {
  type IngestSourceInput,
  KnowledgeIngestService,
  sourceKeyOfIntel,
} from '../ingest/knowledge-ingest.service'
import { EMBEDDING_DIMENSIONS } from '../knowledge.constants'

const source = (hash: string): IngestSourceInput => ({
  title: `资料 ${hash}`,
  content: `内容 ${hash}`,
  contentHash: hash,
  provenance: {
    sourceType: IntelSourceType.INDUSTRY,
    sourceUrl: `https://example.com/${hash}`,
    sourceName: '示例',
    fetchedAt: '2026-01-01T00:00:00.000Z',
    publishedAt: null,
  },
})

describe('KnowledgeIngestService', () => {
  let saved: Array<{ entity: unknown; data: Record<string, unknown> }>
  let entryRepository: { find: jest.Mock; exists: jest.Mock }
  let llm: LlmPort
  let service: KnowledgeIngestService

  beforeEach(() => {
    saved = []
    const manager = {
      create: (entity: unknown, data: Record<string, unknown>) => ({ entity, data }),
      save: jest.fn(async (row: { entity: unknown; data: Record<string, unknown> }) => {
        saved.push(row)
        return { id: `id-${saved.length}`, ...row.data }
      }),
    }
    const dataSource = { transaction: jest.fn(async (fn: (m: typeof manager) => unknown) => fn(manager)) }
    entryRepository = { find: jest.fn().mockResolvedValue([]), exists: jest.fn().mockResolvedValue(false) }
    llm = new MockLlmAdapter()
    service = new KnowledgeIngestService(dataSource as never, entryRepository as never, llm)
  })

  it('同一批次内重复的内容哈希只入库一次，并写入条目与首个版本', async () => {
    const created = await service.ingestSources([source('a'), source('a'), source('b')])
    expect(created).toBe(2)
    const entries = saved.filter(row => row.entity === KnowledgeEntryEntity)
    const versions = saved.filter(row => row.entity === KnowledgeVersionEntity)
    expect(entries.map(row => row.data.sourceKey)).toEqual([sourceKeyOfIntel('a'), sourceKeyOfIntel('b')])
    expect(versions.every(row => row.data.version === 1)).toBe(true)
    expect((versions[0]!.data.embedding as number[]).length).toBe(EMBEDDING_DIMENSIONS)
  })

  it('跳过已入库的内容哈希', async () => {
    entryRepository.find.mockResolvedValue([{ sourceKey: sourceKeyOfIntel('a') }])
    expect(await service.ingestSources([source('a')])).toBe(0)
    expect(saved).toHaveLength(0)
  })

  it('向量维度不符时拒绝入库', async () => {
    jest.spyOn(llm, 'embed').mockResolvedValue([[0.1, 0.2]])
    await expect(service.ingestSources([source('a')])).rejects.toBeInstanceOf(IntegrationError)
    expect(saved).toHaveLength(0)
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
})

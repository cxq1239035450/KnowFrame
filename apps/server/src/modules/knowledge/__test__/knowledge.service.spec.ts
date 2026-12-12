/**
 * @file 知识图谱查询测试
 * @description 用内存仓储替身验证企业范围、标题筛选、当前版本批量读取和显式引用过滤，不连接数据库。
 */
import { ILike } from 'typeorm'
import { KNOWLEDGE_GRAPH_LIMIT, KnowledgeEntryKind, KnowledgeGraphSchema } from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { KnowledgeService } from '../knowledge.service'

const profileId = '11111111-1111-4111-8111-111111111111'
const source = {
  id: '22222222-2222-4222-8222-222222222222',
  title: '阀门选型',
  kind: KnowledgeEntryKind.SOURCE,
  currentVersion: 2,
  category: '行业',
  profileId: null,
  sourceKey: 'private',
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-02'),
}
const work = {
  ...source,
  id: '33333333-3333-4333-8333-333333333333',
  title: '阀门应用',
  kind: KnowledgeEntryKind.WORK,
  currentVersion: 1,
  profileId,
}

describe('KnowledgeService.graph', () => {
  const entries = { findAndCount: jest.fn() }
  const versions = { find: jest.fn() }
  const service = new KnowledgeService(entries as never, versions as never)
  beforeEach(() => jest.clearAllMocks())

  it('按更新时间限制节点数，按企业筛选时不含未归属条目，搜索通配符按原文匹配', async () => {
    entries.findAndCount.mockResolvedValueOnce([[], 0])
    const kind = KnowledgeEntryKind.SOURCE
    const title = ILike('%50\\%\\_a\\\\b%')
    expect(await service.graph({ kind, profileId, keyword: '50%_a\\b' })).toEqual({
      total: 0,
      entries: [],
    })
    expect(entries.findAndCount).toHaveBeenCalledWith({
      where: { kind, title, profileId },
      order: { updatedAt: 'DESC', id: 'DESC' },
      take: KNOWLEDGE_GRAPH_LIMIT,
    })
    expect(versions.find).not.toHaveBeenCalled()
  })

  it('不传企业也会按工作空间过滤，显式请求其他企业时不查库', async () => {
    await runInWorkspace(profileId, async () => {
      entries.findAndCount.mockResolvedValueOnce([[], 0])
      await service.graph({})
      expect(entries.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({ where: { profileId } }),
      )
      await expect(service.graph({ profileId: source.id })).rejects.toThrow('工作空间不一致')
      expect(entries.findAndCount).toHaveBeenCalledTimes(1)
    })
  })

  it('一次读取当前版本，引用只保留可见条目，排除重复、无效、自身和范围外的 ID', async () => {
    entries.findAndCount.mockResolvedValueOnce([[work, source], 180])
    versions.find.mockResolvedValueOnce([
      { entryId: source.id, sourceUrl: 'https://example.org/', metadata: null },
      {
        entryId: work.id,
        sourceUrl: null,
        metadata: {
          citations: [
            { entryId: source.id, version: 1, title: source.title, sourceUrl: null },
            { entryId: source.id },
            { entryId: work.id },
            { entryId: '44444444-4444-4444-8444-444444444444' },
            null,
            { entryId: 'bad' },
          ],
        },
      },
    ])
    const graph = await service.graph({})
    expect(versions.find).toHaveBeenCalledTimes(1)
    expect(versions.find).toHaveBeenCalledWith({
      select: { entryId: true, sourceUrl: true, metadata: true },
      where: [
        { entryId: work.id, version: 1 },
        { entryId: source.id, version: 2 },
      ],
    })
    expect(graph).toMatchObject({
      total: 180,
      entries: [
        { id: work.id, relatedIds: [source.id], sourceUrl: null },
        { id: source.id, relatedIds: [], sourceUrl: 'https://example.org/' },
      ],
    })
    expect(KnowledgeGraphSchema.parse(graph)).toEqual(graph)
  })

  it('版本缺失、元数据格式异常或非网页来源时仍然展示节点', async () => {
    entries.findAndCount.mockResolvedValueOnce([[work, source], 2])
    versions.find.mockResolvedValueOnce([
      { entryId: source.id, sourceUrl: 'file:///tmp/old', metadata: { citations: 'legacy' } },
    ])
    expect((await service.graph({})).entries).toMatchObject([
      { id: work.id, sourceUrl: null, relatedIds: [] },
      { id: source.id, sourceUrl: null, relatedIds: [] },
    ])
  })
})

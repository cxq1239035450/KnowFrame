/**
 * @file 知识库 schema 测试
 * @description 校验知识条目、检索与入库候选的企业归属，以及图谱筛选参数和返回的节点、引用范围。
 */
import { describe, expect, it } from 'vitest'
import {
  KNOWLEDGE_GRAPH_LIMIT,
  KnowledgeCandidateListQuerySchema,
  KnowledgeEntrySchema,
  KnowledgeGraphQuerySchema,
  KnowledgeGraphSchema,
  KnowledgeListQuerySchema,
  KnowledgeSearchRequestSchema,
} from '../index'

const PROFILE_ID = '11111111-1111-4111-8111-111111111111'

const entry = {
  id: '22222222-2222-4222-8222-222222222222',
  kind: 'source',
  title: '控制阀选型',
  category: 'industry',
  profileId: PROFILE_ID,
  currentVersion: 2,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
}

describe('KnowledgeEntrySchema', () => {
  it('接受归属企业，归属为空表示通用内容', () => {
    expect(KnowledgeEntrySchema.parse(entry).profileId).toBe(PROFILE_ID)
    expect(KnowledgeEntrySchema.parse({ ...entry, profileId: null }).profileId).toBeNull()
  })

  it('缺少归属字段或归属不是 uuid 时拒绝', () => {
    const { profileId: _omitted, ...withoutProfile } = entry
    expect(KnowledgeEntrySchema.safeParse(withoutProfile).success).toBe(false)
    expect(KnowledgeEntrySchema.safeParse({ ...entry, profileId: 'dqs' }).success).toBe(false)
  })
})

describe('知识图谱', () => {
  it('可按企业、类型和标题筛选，标题去除首尾空格', () => {
    const query = { profileId: PROFILE_ID, kind: 'source', keyword: ' 阀门 ' }
    expect(KnowledgeGraphQuerySchema.parse(query)).toEqual({ ...query, keyword: '阀门' })
    expect(KnowledgeGraphQuerySchema.parse({})).toEqual({})
    for (const invalid of [{ profileId: 'x' }, { kind: 'x' }, { keyword: 'a'.repeat(101) }]) {
      expect(KnowledgeGraphQuerySchema.safeParse(invalid).success).toBe(false)
    }
  })

  it('总数可以超过视图上限，节点数量与引用 ID 必须合法', () => {
    const source = { ...entry, sourceUrl: 'https://example.org/', relatedIds: [] }
    const work = {
      ...entry,
      id: '33333333-3333-4333-8333-333333333333',
      kind: 'work',
      sourceUrl: null,
      relatedIds: [source.id],
    }
    const graph = { total: 300, entries: [source, work] }
    expect(KnowledgeGraphSchema.parse(graph)).toEqual(graph)
    expect(KnowledgeGraphSchema.parse({ total: 0, entries: [] })).toEqual({ total: 0, entries: [] })
    for (const entries of [
      Array(KNOWLEDGE_GRAPH_LIMIT + 1).fill(source),
      [{ ...source, relatedIds: ['bad'] }],
      [{ ...source, sourceUrl: 'bad' }],
    ]) {
      expect(KnowledgeGraphSchema.safeParse({ ...graph, entries }).success).toBe(false)
    }
  })
})

describe('按企业筛选与检索', () => {
  it('条目列表与候选列表接受可选的归属企业', () => {
    expect(KnowledgeListQuerySchema.parse({ profileId: PROFILE_ID }).profileId).toBe(PROFILE_ID)
    expect(KnowledgeListQuerySchema.parse({}).profileId).toBeUndefined()
    expect(KnowledgeCandidateListQuerySchema.parse({ profileId: PROFILE_ID }).profileId).toBe(
      PROFILE_ID,
    )
  })

  it('检索请求接受可选的归属企业，非 uuid 时拒绝', () => {
    expect(
      KnowledgeSearchRequestSchema.parse({ query: '阀门', profileId: PROFILE_ID }),
    ).toMatchObject({ topK: 5, profileId: PROFILE_ID })
    expect(KnowledgeSearchRequestSchema.parse({ query: '阀门' }).profileId).toBeUndefined()
    expect(
      KnowledgeSearchRequestSchema.safeParse({ query: '阀门', profileId: '德谦盛' }).success,
    ).toBe(false)
  })
})

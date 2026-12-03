/**
 * @file 共享 schema 测试
 * @description 验证各 schema 对合法与非法样例的校验结果，保证前后端契约稳定。
 */
import { describe, expect, it } from 'vitest'
import {
  CreateReviewSchema,
  CreateTaskSchema,
  KnowledgeSearchRequestSchema,
  PaginationQuerySchema,
  ProvenanceSchema,
  QcIssueSchema,
  ReviewDecision,
} from '../index'

describe('PaginationQuerySchema', () => {
  it('把 query 字符串转换为数字并填充默认值', () => {
    expect(PaginationQuerySchema.parse({ page: '2' })).toEqual({ page: 2, pageSize: 20 })
  })

  it('拒绝超出上限的 pageSize', () => {
    expect(PaginationQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false)
  })
})

describe('CreateTaskSchema', () => {
  it('接受合法任务并去除首尾空格', () => {
    const result = CreateTaskSchema.parse({
      title: '  新品发布视频 ',
      requirement: '制作 60 秒产品介绍',
      keywords: ['新品'],
    })
    expect(result.title).toBe('新品发布视频')
  })

  it('拒绝空关键词列表', () => {
    const result = CreateTaskSchema.safeParse({ title: 'a', requirement: 'b', keywords: [] })
    expect(result.success).toBe(false)
  })
})

describe('ProvenanceSchema', () => {
  const valid = {
    sourceType: 'industry',
    sourceUrl: 'https://example.com/a',
    sourceName: '示例站点',
    fetchedAt: '2026-01-01T00:00:00Z',
    publishedAt: null,
  }

  it('允许发布时间为空', () => {
    expect(ProvenanceSchema.safeParse(valid).success).toBe(true)
  })

  it('拒绝缺少来源地址的资料', () => {
    expect(ProvenanceSchema.safeParse({ ...valid, sourceUrl: 'not-a-url' }).success).toBe(false)
  })

  it('拒绝未知的来源类型', () => {
    expect(ProvenanceSchema.safeParse({ ...valid, sourceType: 'rumor' }).success).toBe(false)
  })
})

describe('CreateReviewSchema', () => {
  it('通过时不要求问题列表', () => {
    const result = CreateReviewSchema.parse({ decision: ReviewDecision.APPROVED })
    expect(result).toEqual({ decision: 'approved', comments: '', issues: [] })
  })

  it('打回时必须提供至少一个问题', () => {
    const result = CreateReviewSchema.safeParse({ decision: ReviewDecision.REJECTED })
    expect(result.success).toBe(false)
  })

  it('打回且带问题时校验通过', () => {
    const result = CreateReviewSchema.safeParse({
      decision: ReviewDecision.REJECTED,
      issues: ['字幕与配音不同步'],
    })
    expect(result.success).toBe(true)
  })
})

describe('KnowledgeSearchRequestSchema', () => {
  it('拒绝只有空白的查询', () => {
    expect(KnowledgeSearchRequestSchema.safeParse({ query: '   ' }).success).toBe(false)
  })
})

describe('QcIssueSchema', () => {
  it('要求时间码为 HH:MM:SS 格式', () => {
    const base = { type: 'subtitle', description: '字幕错字' }
    expect(QcIssueSchema.safeParse({ ...base, timecode: '00:00:05' }).success).toBe(true)
    expect(QcIssueSchema.safeParse({ ...base, timecode: '5s' }).success).toBe(false)
  })
})

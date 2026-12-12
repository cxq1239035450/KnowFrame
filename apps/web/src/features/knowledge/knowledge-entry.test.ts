/**
 * @file 知识条目展示配置与纯函数测试
 * @description 覆盖分类中文映射与去重、当前/历史版本拆分、版本元数据溯源信息提取（含不合法字段的忽略）。
 */
import { KnowledgeEntryKind, type KnowledgeVersion } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { entryCategoryLabel, extractProvenance, KIND_META, splitVersions } from './knowledge-entry'

function version(no: number, metadata: KnowledgeVersion['metadata'] = null): KnowledgeVersion {
  return {
    entryId: '00000000-0000-4000-8000-000000000001',
    version: no,
    content: `v${no}`,
    sourceUrl: null,
    metadata,
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

describe('KIND_META', () => {
  it('每种条目类型都有中文标签', () => {
    Object.values(KnowledgeEntryKind).forEach(kind => expect(KIND_META[kind].label).toBeTruthy())
  })
})

describe('entryCategoryLabel', () => {
  it('机器分类值映射为中文', () => {
    expect(entryCategoryLabel({ kind: 'source', category: 'industry' })).toBe('行业资讯')
    expect(entryCategoryLabel({ kind: 'work', category: 'video' })).toBe('视频作品')
  })

  it('与类型同义或为空时不展示', () => {
    expect(entryCategoryLabel({ kind: 'analysis', category: 'video-analysis' })).toBeUndefined()
    expect(entryCategoryLabel({ kind: 'persona', category: 'audience-persona' })).toBeUndefined()
    expect(entryCategoryLabel({ kind: 'trend', category: 'trend' })).toBeUndefined()
    expect(entryCategoryLabel({ kind: 'source', category: null })).toBeUndefined()
    expect(entryCategoryLabel({ kind: 'source', category: '  ' })).toBeUndefined()
  })

  it('人工填写的分类原样展示', () => {
    expect(entryCategoryLabel({ kind: 'source', category: '彩妆' })).toBe('彩妆')
  })
})

describe('splitVersions', () => {
  it('按条目记录的版本号取当前版本，其余从新到旧', () => {
    const { current, history } = splitVersions([version(1), version(3), version(2)], 2)
    expect(current?.version).toBe(2)
    expect(history.map(item => item.version)).toEqual([3, 1])
  })

  it('没有记录版本号时取最大版本，空列表返回空', () => {
    expect(splitVersions([version(1), version(2)]).current?.version).toBe(2)
    expect(splitVersions([])).toEqual({ current: undefined, history: [] })
  })
})

describe('extractProvenance', () => {
  it('提取评估分、bot 结论与参考证据', () => {
    const result = extractProvenance({
      assessment: { score: 78, recommendation: 'accept' },
      scorecard: { score: 70, verdict: 'revise' },
      evidence: [{ url: 'https://example.com/a', note: '说明' }, { url: 'not-a-url' }, 'x'],
    })
    expect(result).toEqual({
      assessmentScore: 78,
      scorecard: { score: 70, verdictLabel: expect.any(String) },
      evidence: [{ url: 'https://example.com/a', note: '说明' }],
    })
  })

  it('元数据为空或字段不合法时返回空值', () => {
    expect(extractProvenance(null)).toEqual({
      assessmentScore: undefined,
      scorecard: undefined,
      evidence: [],
    })
    expect(extractProvenance({ scorecard: null, assessment: 'x', evidence: {} }).evidence).toEqual(
      [],
    )
  })
})

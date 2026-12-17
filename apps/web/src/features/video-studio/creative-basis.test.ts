/**
 * @file 创作依据与发布文案展示测试
 * @description 覆盖资料编号到引用的对应（含失效编号）、参考资料列表顺序、审核经验编号、发布文本拼接，以及发布文案表单的规范化与校验提示。
 */
import { VIDEO_MAX_HASHTAGS } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildPublishCopyRequest,
  formatPublishText,
  listReferencedSources,
  resolveCreativeRef,
  reviewLessonRef,
} from './creative-basis'

const citation = (title: string) => ({
  entryId: '00000000-0000-4000-8000-000000000001',
  version: 1,
  title,
  sourceUrl: null,
})

const generation = {
  personaCitation: citation('画像'),
  trendCitation: null,
  citations: [citation('资料一'), citation('资料二')],
}

describe('resolveCreativeRef', () => {
  it('P1、T1、Kn 分别对应画像、爆款规律与第 n 条知识库资料', () => {
    expect(resolveCreativeRef(generation, 'P1')).toMatchObject({
      kind: 'persona',
      kindLabel: '行业版位画像',
      citation: { title: '画像' },
    })
    expect(resolveCreativeRef(generation, 'K2').citation?.title).toBe('资料二')
  })

  it('没有保存对应引用的编号返回 null 引用', () => {
    expect(resolveCreativeRef(generation, 'T1')).toMatchObject({ kind: 'trend', citation: null })
    expect(resolveCreativeRef(generation, 'K9').citation).toBeNull()
  })
})

describe('listReferencedSources', () => {
  it('按 P1、T1、K1… 顺序列出有的资料', () => {
    expect(listReferencedSources(generation).map(item => item.ref)).toEqual(['P1', 'K1', 'K2'])
  })
})

describe('formatPublishText', () => {
  it('文案与 Hashtag 之间空一行，缺任一项时只输出另一项', () => {
    expect(formatPublishText(' 新品上市 ', ['#a', '#b'])).toBe('新品上市\n\n#a #b')
    expect(formatPublishText(null, ['#a'])).toBe('#a')
    expect(formatPublishText('文案', [])).toBe('文案')
  })
})

describe('buildPublishCopyRequest', () => {
  it('Hashtag 补 # 并忽略大小写去重', () => {
    expect(
      buildPublishCopyRequest({ publishCopy: ' 文案 ', hashtags: ['Tech', '#tech', '降噪'] }),
    ).toEqual({ ok: true, value: { publishCopy: '文案', hashtags: ['#Tech', '#降噪'] } })
  })

  it('Hashtag 含空格或超过上限时给出提示', () => {
    expect(buildPublishCopyRequest({ publishCopy: '', hashtags: ['a b'] })).toEqual({
      ok: false,
      error: '无效的 Hashtag：a b',
    })
    const many = Array.from({ length: VIDEO_MAX_HASHTAGS + 1 }, (_, i) => `t${i}`)
    expect(buildPublishCopyRequest({ publishCopy: '', hashtags: many })).toMatchObject({
      ok: false,
    })
  })
})

describe('reviewLessonRef', () => {
  it('按顺序编号为 L1、L2…，与写脚本提示词一致', () => {
    expect([0, 1].map(reviewLessonRef)).toEqual(['L1', 'L2'])
  })
})

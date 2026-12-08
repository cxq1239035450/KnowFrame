/**
 * @file 采集批次校验材料测试
 * @description 验证校验材料包含批次信息与带序号的资料（标题、地址、来源、时间、来源类型），正文只给限定长度的摘录。
 */
import { IntelCollector, IntelSourceType } from '@knowframe/shared'
import { buildIntelReviewMaterial, REVIEW_EXCERPT_MAX_CHARS } from '../review/intel-review-material'

describe('buildIntelReviewMaterial', () => {
  const collection = {
    keywords: ['手表'],
    sourceTypes: [IntelSourceType.INDUSTRY, IntelSourceType.REFERENCE],
    collector: IntelCollector.AGENT,
    engine: 'agy',
  }
  const item = {
    title: '手表出货量',
    content: '正文',
    sourceType: IntelSourceType.INDUSTRY,
    sourceUrl: 'https://example.com/a',
    sourceName: '示例媒体',
    fetchedAt: new Date('2026-01-02T00:00:00.000Z'),
    publishedAt: new Date('2026-01-01T00:00:00.000Z'),
  }

  it('列出批次信息与带序号的资料', () => {
    const material = buildIntelReviewMaterial(collection, [
      item,
      { ...item, title: '第二篇', publishedAt: null },
    ])
    expect(material).toContain('采集关键词：手表')
    expect(material).toContain('industry（行业动态）、reference（参考素材）')
    expect(material).toContain('采集方式：agent（引擎 agy）')
    expect(material).toContain('资料数：2')
    expect(material).toContain('## [1] 手表出货量')
    expect(material).toContain('## [2] 第二篇')
    expect(material).toContain('地址：https://example.com/a')
    expect(material).toContain('来源：示例媒体')
    expect(material).toContain('发布时间：2026-01-01T00:00:00.000Z')
    expect(material).toContain('发布时间：未知')
  })

  it('正文只给限定长度的摘录', () => {
    const long = '字'.repeat(REVIEW_EXCERPT_MAX_CHARS + 10)
    const material = buildIntelReviewMaterial(collection, [{ ...item, content: long }])
    expect(material).toContain(`${'字'.repeat(REVIEW_EXCERPT_MAX_CHARS)}…`)
    expect(material).not.toContain('字'.repeat(REVIEW_EXCERPT_MAX_CHARS + 1))
  })
})

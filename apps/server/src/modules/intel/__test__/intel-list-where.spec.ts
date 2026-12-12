/**
 * @file 情报列表查询条件测试
 * @description 覆盖精确筛选条件、关键词在标题或正文中的包含匹配，以及关键词中的 LIKE 通配符按字面匹配。
 */
import { ILike } from 'typeorm'
import { buildIntelListWhere } from '../intel.service'

const PAGE = { page: 1, pageSize: 20 }

describe('buildIntelListWhere', () => {
  it('没有关键词时只按传入的筛选条件精确匹配', () => {
    expect(buildIntelListWhere({ ...PAGE })).toEqual({})
    expect(buildIntelListWhere({ ...PAGE, sourceType: 'industry', market: 'us' })).toEqual({
      sourceType: 'industry',
      market: 'us',
    })
  })

  it('有关键词时标题或正文命中其一即可，并保留其他筛选条件', () => {
    expect(buildIntelListWhere({ ...PAGE, sourceType: 'industry', keyword: '阀门' })).toEqual([
      { sourceType: 'industry', title: ILike('%阀门%') },
      { sourceType: 'industry', content: ILike('%阀门%') },
    ])
  })

  it('关键词中的 % _ 与反斜杠按字面匹配', () => {
    expect(buildIntelListWhere({ ...PAGE, keyword: '50%_a\\b' })).toEqual([
      { title: ILike('%50\\%\\_a\\\\b%') },
      { content: ILike('%50\\%\\_a\\\\b%') },
    ])
  })
})

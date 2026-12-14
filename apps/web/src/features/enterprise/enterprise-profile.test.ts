/**
 * @file 企业画像状态判断与请求构造测试
 * @description 覆盖生成中判断、画像页的下一步、入库审批链接与当前版本是否已提交、名称与下拉选项文字、官网补全协议与新建请求校验、编辑表单与请求体的转换（清理空项、Hashtag 规范化、中文错误提示），以及行业采集配置建议确认。
 */
import {
  buildEnterpriseTopicSuggestion,
  type EnterpriseProfileContent,
  PublishMarket,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildApprovalLink,
  buildCreateProfileRequest,
  buildTopicRequest,
  buildUpdateProfileRequest,
  isCandidateCurrent,
  normalizeWebsite,
  profileDisplayName,
  profileNextStep,
  profileOptionLabel,
  toProfileFormValues,
  toTopicFormValues,
} from './enterprise-profile'

const CONTENT: EnterpriseProfileContent = {
  name: 'DQSV',
  summary: '工业阀门制造商',
  industry: '工业阀门制造',
  products: [{ name: 'V 型球阀', category: '球阀', description: '耐磨' }],
  applications: ['油气'],
  targetCustomers: ['EPC 采购'],
  sellingPoints: ['批量交付'],
  markets: ['中东'],
  keywords: ['control valve', '阀门'],
  hashtags: ['#valve'],
  wantedContent: ['工厂实拍'],
  excludedContent: ['家装 DIY'],
  confidence: 'high',
  evidence: [{ url: 'https://dqsvalve.com/', note: '首页' }],
}

describe('画像状态', () => {
  it('下一步：生成中等待，失败或没有内容时重新生成，完成后创建或查看行业采集配置', () => {
    const topicId = '00000000-0000-4000-8000-000000000002'
    expect(profileNextStep({ status: 'generating', content: CONTENT, topicId: null })).toBe('wait')
    expect(profileNextStep({ status: 'failed', content: CONTENT, topicId })).toBe('regenerate')
    expect(profileNextStep({ status: 'completed', content: null, topicId: null })).toBe(
      'regenerate',
    )
    expect(profileNextStep({ status: 'completed', content: CONTENT, topicId: null })).toBe(
      'create-topic',
    )
    expect(profileNextStep({ status: 'completed', content: CONTENT, topicId })).toBe('view-topics')
  })

  it('入库审批链接与当前版本是否已提交', () => {
    expect(buildApprovalLink('c1')).toBe('/knowledge-approvals?status=all&candidate=c1')
    const candidateId = '00000000-0000-4000-8000-000000000001'
    expect(isCandidateCurrent({ candidateId, candidateRevision: 2, revision: 2 })).toBe(true)
    expect(isCandidateCurrent({ candidateId, candidateRevision: 1, revision: 2 })).toBe(false)
    expect(isCandidateCurrent({ candidateId: null, candidateRevision: null, revision: 1 })).toBe(
      false,
    )
  })

  it('没有内容时用官网域名，下拉选项标注状态', () => {
    const website = 'https://dqsvalve.com/'
    expect(profileDisplayName({ content: null, website })).toBe('dqsvalve.com')
    expect(profileOptionLabel({ content: null, website, status: 'generating' })).toBe(
      'dqsvalve.com（生成中）',
    )
    expect(profileOptionLabel({ content: CONTENT, website, status: 'completed' })).toBe(
      'DQSV · dqsvalve.com',
    )
    expect(profileOptionLabel({ content: CONTENT, website, status: 'failed' })).toBe(
      'DQSV · dqsvalve.com（生成失败）',
    )
  })
})

describe('buildCreateProfileRequest', () => {
  it('官网缺少协议时补 https://，说明为空时为 null', () => {
    expect(normalizeWebsite(' dqsvalve.com ')).toBe('https://dqsvalve.com')
    expect(normalizeWebsite('http://a.com')).toBe('http://a.com')
    expect(buildCreateProfileRequest({ website: 'dqsvalve.com', note: '  ' })).toEqual({
      ok: true,
      value: { website: 'https://dqsvalve.com', note: null },
    })
  })

  it('空官网、非法地址与非 http(s) 协议给出提示', () => {
    expect(buildCreateProfileRequest({ website: ' ' })).toEqual({
      ok: false,
      error: '请填写企业官网',
    })
    expect(buildCreateProfileRequest({ website: 'ftp://a.com' }).ok).toBe(false)
    expect(buildCreateProfileRequest({ website: 'not a url' }).ok).toBe(false)
    const tooLong = buildCreateProfileRequest({ website: 'a.com', note: 'x'.repeat(1001) })
    expect(tooLong).toEqual({ ok: false, error: '补充说明过长' })
  })
})

describe('buildUpdateProfileRequest', () => {
  it('画像内容可原样转回请求体', () => {
    const result = buildUpdateProfileRequest(toProfileFormValues(CONTENT))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.products).toEqual(CONTENT.products)
    expect(result.value.hashtags).toEqual(['#valve'])
    expect(result.value).not.toHaveProperty('confidence')
  })

  it('去掉空行与空项，Hashtag 规范化', () => {
    const values = toProfileFormValues(CONTENT)
    values.products.push({ name: ' ', category: '', description: '' })
    values.applications = ['油气', ' ', '核电 ']
    values.hashtags = ['valve', '#Valve2']
    const result = buildUpdateProfileRequest(values)
    expect(result.ok && result.value.products).toHaveLength(1)
    expect(result.ok && result.value.applications).toEqual(['油气', '核电'])
    expect(result.ok && result.value.hashtags).toEqual(['#valve', '#Valve2'])
  })

  it('缺少产品、关键词或产品字段时给出中文提示', () => {
    const noProducts = { ...toProfileFormValues(CONTENT), products: [] }
    expect(buildUpdateProfileRequest(noProducts)).toEqual({
      ok: false,
      error: '请至少填写一个产品',
    })
    const noKeywords = { ...toProfileFormValues(CONTENT), keywords: [' '] }
    expect(buildUpdateProfileRequest(noKeywords)).toEqual({
      ok: false,
      error: '请至少填写一个关键词',
    })
    const noCategory = {
      ...toProfileFormValues(CONTENT),
      products: [{ name: '闸阀', category: '' }],
    }
    expect(buildUpdateProfileRequest(noCategory)).toEqual({
      ok: false,
      error: '第 1 个产品的类别不能为空',
    })
    const badHashtag = { ...toProfileFormValues(CONTENT), hashtags: ['two words'] }
    expect(buildUpdateProfileRequest(badHashtag)).toEqual({
      ok: false,
      error: '无效的 Hashtag：two words',
    })
  })
})

describe('buildTopicRequest', () => {
  const suggestion = buildEnterpriseTopicSuggestion(CONTENT)

  it('用户确认的名称、关键词与 Hashtag 覆盖建议，其余沿用', () => {
    expect(toTopicFormValues(suggestion)).toEqual({
      name: 'DQSV 行业',
      keywords: ['control valve', '阀门'],
      hashtags: ['#valve'],
    })
    const result = buildTopicRequest(suggestion, {
      name: ' 阀门行业 ',
      keywords: ['ball valve'],
      hashtags: [],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.name).toBe('阀门行业')
    expect(result.value.keywords).toEqual(['ball valve'])
    expect(result.value.market).toBe(PublishMarket.GLOBAL)
    expect(result.value.placements).toEqual(suggestion.placements)
  })

  it('名称为空或关键词与 Hashtag 都为空时给出提示', () => {
    expect(buildTopicRequest(suggestion, { name: ' ', keywords: ['a'], hashtags: [] })).toEqual({
      ok: false,
      error: '请填写名称',
    })
    const empty = buildTopicRequest(suggestion, { name: 'x', keywords: [], hashtags: [] })
    expect(empty.ok).toBe(false)
  })
})

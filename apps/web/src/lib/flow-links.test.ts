/**
 * @file 业务流程跳转地址测试
 * @description 覆盖采集结果、批次候选审批、知识条目深链（构造与解析）与带入脚本创作的地址构造，以及资讯整理成创作文案时的截短与来源。
 */
import { VIDEO_MAX_INPUT_TEXT } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  approvalsUrl,
  buildScriptBrief,
  collectionApprovalsUrl,
  collectionResultsUrl,
  intelTabUrl,
  knowledgeEntryUrl,
  parseKnowledgeEntryLink,
  SCRIPT_BRIEF_SUMMARY_MAX,
  scriptBriefUrl,
} from './flow-links'

describe('flow-links', () => {
  it('采集结果按批次类型进入对应列表并带上批次过滤', () => {
    expect(collectionResultsUrl({ id: 'c1', kind: 'news' })).toBe('/intel?tab=news&batch=c1')
    expect(collectionResultsUrl({ id: 'c2', kind: 'social' })).toBe('/intel?tab=videos&batch=c2')
    expect(intelTabUrl('collections', { collection: 'c1', other: undefined })).toBe(
      '/intel?tab=collections&collection=c1',
    )
  })

  it('批次候选审批：热点资讯限定来源，爆款内容不限定来源', () => {
    expect(collectionApprovalsUrl({ kind: 'news' })).toBe(
      '/knowledge-approvals?status=pending&source=intel',
    )
    expect(collectionApprovalsUrl({ kind: 'social' })).toBe('/knowledge-approvals?status=pending')
    expect(approvalsUrl()).toBe('/knowledge-approvals')
    expect(approvalsUrl({ status: 'all', candidate: 'k1' })).toBe(
      '/knowledge-approvals?status=all&candidate=k1',
    )
  })

  it('知识条目深链带上条目与标题', () => {
    expect(knowledgeEntryUrl('e1')).toBe('/knowledge?entry=e1')
    const url = knowledgeEntryUrl('e1', '阀门 选型')
    const params = new URLSearchParams(url.split('?')[1])
    expect(parseKnowledgeEntryLink(params)).toEqual({ id: 'e1', title: '阀门 选型' })
    expect(parseKnowledgeEntryLink(new URLSearchParams('entry=e2'))).toEqual({
      id: 'e2',
      title: '知识条目',
    })
    expect(parseKnowledgeEntryLink(new URLSearchParams('tab=graph'))).toBeUndefined()
  })

  it('资讯整理成创作文案：标题、截短的摘要与来源', () => {
    const brief = buildScriptBrief({
      title: ' 控制阀新标准 ',
      content: `第一段\n\n${'长'.repeat(SCRIPT_BRIEF_SUMMARY_MAX + 10)}`,
      sourceName: '行业网',
      sourceUrl: 'https://example.com/a',
    })
    expect(brief).toContain('资讯标题：控制阀新标准')
    expect(brief).toContain('资讯摘要：第一段 长')
    expect(brief).toContain('…')
    expect(brief).toContain('来源：行业网 https://example.com/a')
    const plain = buildScriptBrief({ title: '标题', content: '  ', sourceUrl: null })
    expect(plain).not.toContain('资讯摘要')
    expect(plain).not.toContain('来源')
  })

  it('创作文案地址不超过创作文案上限', () => {
    const url = scriptBriefUrl('字'.repeat(VIDEO_MAX_INPUT_TEXT + 50))
    const brief = new URLSearchParams(url.split('?')[1]).get('brief')
    expect(url.startsWith('/video-studio?brief=')).toBe(true)
    expect(brief).toHaveLength(VIDEO_MAX_INPUT_TEXT)
  })
})

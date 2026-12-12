/**
 * @file Agent 采集提示词测试
 * @description 验证采集提示词包含关键词、要求的来源类型、条数上限、先搜索再打开原文核对（优先 crawler-hub 工具）与防编造的质量标准，且输出确定。
 */
import { CRAWLER_HUB_TOOLS_HINT } from '@integrations/agent/agent-web-tools'
import { IntelSourceType } from '@knowframe/shared'
import { buildIntelCollectPrompt } from '../collectors/intel-collect-prompt'

describe('buildIntelCollectPrompt', () => {
  const input = {
    keywords: ['智能手表', '健康监测'],
    sourceTypes: [IntelSourceType.INDUSTRY, IntelSourceType.COMPETITOR],
    maxItems: 8,
  }

  it('列出关键词、来源类型、条数上限与质量标准', () => {
    const prompt = buildIntelCollectPrompt(input)
    expect(prompt).toContain('关键词：智能手表、健康监测')
    expect(prompt).toContain('industry：行业动态')
    expect(prompt).toContain('competitor：竞品内容')
    expect(prompt).not.toContain('reference：')
    expect(prompt).toContain('最多返回 8 篇')
    for (const rule of [
      '原文 URL',
      '发布时间',
      '如实分类',
      '要点整理',
      '不要整段照搬',
      '不得编造',
    ]) {
      expect(prompt).toContain(rule)
    }
  })

  it('先搜索再打开原文核对，打开网页优先用 crawler-hub 工具', () => {
    const prompt = buildIntelCollectPrompt(input)
    expect(prompt).toContain('再逐篇打开原文核对')
    expect(prompt).toContain(CRAWLER_HUB_TOOLS_HINT)
  })

  it('同一输入生成相同的提示词', () => {
    expect(buildIntelCollectPrompt(input)).toBe(buildIntelCollectPrompt(input))
  })
})

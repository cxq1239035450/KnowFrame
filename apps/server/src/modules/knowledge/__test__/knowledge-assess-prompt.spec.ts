/**
 * @file 入库评估提示词测试
 * @description 验证提示词包含来源、标题、地址、正文、评分表与评估标准，长正文被截断，没有评分表时给出说明，以及爆款规律总结与分版位用户画像的来源说明和评估要点。
 */
import { KnowledgeCandidateSource } from '@knowframe/shared'
import {
  ASSESS_CONTENT_MAX_CHARS,
  buildKnowledgeAssessPrompt,
} from '../candidates/knowledge-assess-prompt'
import { SCORECARD } from './knowledge-candidate.fixtures'

describe('buildKnowledgeAssessPrompt', () => {
  const base = {
    source: KnowledgeCandidateSource.INTEL,
    title: '智能手表出货量',
    sourceUrl: 'https://example.com/a',
    category: 'industry',
    content: '2025 年智能手表出货量同比增长 12%。',
    scorecard: SCORECARD,
  }

  it('包含待评估内容、bot 评分表摘要与评估标准', () => {
    const prompt = buildKnowledgeAssessPrompt(base)
    expect(prompt).toContain('情报采集资料（分类：industry）')
    expect(prompt).toContain('标题：智能手表出货量')
    expect(prompt).toContain('来源地址：https://example.com/a')
    expect(prompt).toContain('2025 年智能手表出货量同比增长 12%。')
    expect(prompt).toContain('结论：需修改（revise），总分 64/100')
    expect(prompt).toContain('[high] 来源失效：链接无法打开（定位：[2]）')
    for (const keyword of ['事实准确', '可追溯的出处', '对短视频制作有用', '广告', '时效性']) {
      expect(prompt).toContain(keyword)
    }
    expect(prompt).not.toContain('来源可靠')
  })

  it('截断过长的正文并注明，没有评分表与地址时给出说明', () => {
    const prompt = buildKnowledgeAssessPrompt({
      ...base,
      sourceUrl: null,
      scorecard: null,
      content: '字'.repeat(ASSESS_CONTENT_MAX_CHARS + 100),
    })
    expect(prompt).toContain(`只展示前 ${ASSESS_CONTENT_MAX_CHARS} 字`)
    expect(prompt).not.toContain('字'.repeat(ASSESS_CONTENT_MAX_CHARS + 1))
    expect(prompt).toContain('来源地址：无')
    expect(prompt).toContain('无（该内容没有 bot 评分表）')
  })

  it('爆款规律总结给出来源说明与评估要点，普通资料不附加要点', () => {
    const prompt = buildKnowledgeAssessPrompt({
      ...base,
      source: KnowledgeCandidateSource.INTEL_SOCIAL_SUMMARY,
      category: null,
    })
    expect(prompt).toContain('来源类型：爆款内容采集批次的爆款规律总结')
    expect(prompt).toContain('## 该来源的评估要点')
    expect(prompt).toContain('前 3 秒钩子')
    expect(prompt).toContain('视为编造')
    expect(buildKnowledgeAssessPrompt(base)).not.toContain('## 该来源的评估要点')
  })

  it('用户画像标注为 Agent 推断的分版位行业用户画像', () => {
    const prompt = buildKnowledgeAssessPrompt({
      ...base,
      source: KnowledgeCandidateSource.AUDIENCE_PERSONA,
    })
    expect(prompt).toContain('Agent 推断的分版位行业用户画像（非平台统计数据）')
    expect(prompt).toContain('钩子偏好')
  })

  it('同一输入生成相同的提示词', () => {
    expect(buildKnowledgeAssessPrompt(base)).toBe(buildKnowledgeAssessPrompt(base))
  })
})

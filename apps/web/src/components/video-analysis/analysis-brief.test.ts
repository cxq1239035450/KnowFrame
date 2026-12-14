/**
 * @file 视频分析带入脚本创作测试
 * @description 验证文案包含来源、摘要、最多三条可借鉴要点与不宜照搬之处，未完成的分析不生成文案，长度不超过创作文案上限。
 */
import { VIDEO_MAX_INPUT_TEXT, type VideoAnalysisResult } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { analysisScriptBrief } from './analysis-brief'

const result = {
  summary: '开场三秒展示产品痛点',
  takeaways: ['近景特写', '字幕点题', '结尾号召', '第四条'],
  risks: ['不要照搬品牌口播'],
} as unknown as VideoAnalysisResult

const base = { id: '00000000-0000-4000-8000-000000000001', title: '竞品球阀', sourceUrl: null }

describe('analysisScriptBrief', () => {
  it('包含来源、摘要和要点', () => {
    const text = analysisScriptBrief({
      ...base,
      sourceUrl: 'https://example.com/v',
      result,
    })
    expect(text).toContain('参考视频：竞品球阀（https://example.com/v）')
    expect(text).toContain('分析摘要：开场三秒展示产品痛点')
    expect(text).toContain('3. 结尾号召')
    expect(text).not.toContain('第四条')
    expect(text).toContain('不宜照搬：不要照搬品牌口播')
  })
  it('分析未完成时不生成文案', () => {
    expect(analysisScriptBrief({ ...base, result: null })).toBeUndefined()
  })
  it('不超过创作文案上限', () => {
    const long = { ...result, summary: '长'.repeat(VIDEO_MAX_INPUT_TEXT * 2) }
    expect(analysisScriptBrief({ ...base, result: long })?.length).toBe(VIDEO_MAX_INPUT_TEXT)
  })
})

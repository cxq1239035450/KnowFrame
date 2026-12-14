/**
 * @file 视频分析带入脚本创作
 * @description 把已完成的视频分析整理成一段创作文案（来源、摘要、可借鉴要点与不宜照搬之处），供脚本创作表单预填；纯函数，不保存任何数据，用户可以在表单中继续修改。
 */
import { VIDEO_MAX_INPUT_TEXT, type VideoAnalysis } from '@knowframe/shared'
import { analysisDisplayName } from './analysis-status'

export function analysisScriptBrief(
  analysis: Pick<VideoAnalysis, 'id' | 'title' | 'sourceUrl' | 'result'>,
): string | undefined {
  const { result } = analysis
  if (!result) return undefined
  const lines = [
    '参考下面的视频分析，为我们的产品写一条短视频脚本，借鉴结构和表达，不照搬内容。',
    `参考视频：${analysisDisplayName(analysis)}${analysis.sourceUrl ? `（${analysis.sourceUrl}）` : ''}`,
    `分析摘要：${result.summary}`,
  ]
  const takeaways = result.takeaways.slice(0, 3)
  if (takeaways.length)
    lines.push('可借鉴：' + takeaways.map((item, index) => `${index + 1}. ${item}`).join(' '))
  const risks = result.risks.slice(0, 2)
  if (risks.length) lines.push('不宜照搬：' + risks.join('；'))
  return lines.join('\n').slice(0, VIDEO_MAX_INPUT_TEXT)
}

/**
 * @file 脚本提示词体积预算
 * @description 写脚本提示词中动态内容（画像、爆款规律、知识库资料、过往审核经验）的字数上限与截断规则，以及记录各段体积的统计；体积测试按这里的上限守住提示词总量。截断优先停在换行处，并注明已截断，避免 Agent 把半句话当作完整结论。
 */

export const SCRIPT_PROMPT_BUDGET = {
  persona: 1500,
  trend: 2000,
  knowledgeExcerpt: 400,
  knowledgeHits: 5,
  /** 过往审核经验各行合计字数；经验按条完整保留，放不下的整条舍弃 */
  reviewLessons: 1200,
} as const

const TRUNCATED_NOTE = '…（以下已截断）'

/** 截断点不早于上限的 60%，否则直接按上限截断，避免一个长段落被整段丢掉 */
export function truncateForPrompt(text: string, max: number): string {
  const value = text.trim()
  if (value.length <= max) return value
  const head = value.slice(0, max)
  const lineBreak = head.lastIndexOf('\n')
  const cut = lineBreak >= max * 0.6 ? head.slice(0, lineBreak) : head
  return `${cut.trimEnd()}\n${TRUNCATED_NOTE}`
}

export interface ScriptPromptStats {
  totalChars: number
  personaChars: number
  trendChars: number
  knowledgeChars: number
  reviewLessonChars: number
}

/**
 * @file 脚本提示词
 * @description 根据需求、参考资料与审核问题组装生成口播脚本的提示词。
 */
import type { KnowledgeSearchHit } from '@knowframe/shared'

export const SCRIPT_SYSTEM_PROMPT = '你是短视频编剧，根据需求与参考资料撰写口播脚本，每句话对应一个镜头。'

/** 返工标记；mock 大模型适配器依据同名标记生成调整说明 */
export const REWORK_MARKER = '【审核意见】'

export interface ScriptPromptInput {
  requirement: string
  materials: KnowledgeSearchHit[]
  issues: string[]
}

export function buildScriptPrompt(input: ScriptPromptInput): string {
  const lines = [`【需求】${input.requirement}`, '【参考资料】']
  lines.push(...(input.materials.length ? input.materials.map((m, i) => `${i + 1}. ${m.title}：${m.excerpt}`) : ['无']))
  if (input.issues.length) {
    lines.push(REWORK_MARKER, ...input.issues.map((issue, i) => `${i + 1}. ${issue}`))
  }
  lines.push('请输出口播脚本。')
  return lines.join('\n')
}

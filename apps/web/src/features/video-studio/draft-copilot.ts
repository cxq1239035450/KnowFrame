/**
 * @file 创作助手展示配置与纯函数
 * @description 创作助手抽屉的推荐问题（含请助手提出修改提案）、输入框提示，以及发送前如何处理分镜页未保存的修改：能保存时先保存草稿再发送（助手只读取已保存的草稿），不能保存时照常发送并提醒用户助手看到的是已保存的版本。
 */

export const DRAFT_COPILOT_SUGGESTIONS: readonly string[] = [
  '第 3 镜用了哪张图？',
  '审核扣分主要在哪里，应该先改什么？',
  '按现在的草稿生成镜头，要新生成多少秒？',
  '按审核意见修改分镜，先给我一份修改提案',
]

export type CopilotPreflight =
  { kind: 'send' } | { kind: 'save' } | { kind: 'unsaved'; reason: string }

/** saveBlockedReason 为当前修改不能保存的原因，例如分镜时间不连续或任务执行中 */
export function copilotPreflight(input: {
  modified: boolean
  saveBlockedReason: string | undefined
}): CopilotPreflight {
  if (!input.modified) return { kind: 'send' }
  return input.saveBlockedReason
    ? { kind: 'unsaved', reason: input.saveBlockedReason }
    : { kind: 'save' }
}

export function copilotPlaceholder(input: { pending: boolean; saving: boolean }): string {
  if (input.saving) return '正在保存草稿…'
  if (input.pending) return '创作助手正在查看草稿并回答，请稍候…'
  return '问问分镜、图片、审核意见，或让助手提出修改…'
}

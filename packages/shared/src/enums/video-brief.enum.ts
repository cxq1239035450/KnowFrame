/**
 * @file 对话创建脚本枚举
 * @description 定义对话创建脚本时脚本要点各字段的来源：对话中由 Agent 提取、用户在要点卡片上手动填写或系统默认值；Agent 只在用户要求时改动用户手填的字段。
 */

export const VideoBriefFieldSource = {
  CHAT: 'chat',
  USER: 'user',
  DEFAULT: 'default',
} as const
export type VideoBriefFieldSource =
  (typeof VideoBriefFieldSource)[keyof typeof VideoBriefFieldSource]

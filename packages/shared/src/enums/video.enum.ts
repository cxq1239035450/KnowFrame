/**
 * @file 视频枚举
 * @description 定义质检问题类型。
 */

/** 质检问题类型 */
export const QcIssueType = {
  /** 画面 */
  VISUAL: 'visual',
  /** 音频与配音 */
  AUDIO: 'audio',
  /** 字幕 */
  SUBTITLE: 'subtitle',
  /** 内容与事实 */
  CONTENT: 'content',
  /** 节奏与时长 */
  TIMING: 'timing',
} as const
export type QcIssueType = (typeof QcIssueType)[keyof typeof QcIssueType]

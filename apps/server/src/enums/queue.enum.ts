/**
 * @file 队列与任务名称
 * @description 集中定义 BullMQ 队列名和任务名，避免魔法字符串。
 */

export const QueueName = {
  INTEL: 'intel',
  KNOWLEDGE: 'knowledge',
  /** 视频工作室：脚本生成与渲染，耗时长，单并发执行 */
  VIDEO_STUDIO: 'video-studio',
  /** 视频分析：Agent 分析参考/竞品视频与 bot 校验 */
  VIDEO_ANALYSIS: 'video-analysis',
  /** 视频脚本与视频分析的 bot 校验：调用外部 bot，不占用本机渲染与抽帧资源 */
  VIDEO_REVIEW: 'video-review',
  /** 成片发布到社媒平台 */
  VIDEO_PUBLISH: 'video-publish',
  /** 首页助手：Agent 回答对话消息 */
  ASSISTANT: 'assistant',
} as const
export type QueueName = (typeof QueueName)[keyof typeof QueueName]

export const JobName = {
  INTEL_COLLECT: 'collect',
  /** bot 校验采集批次并提交入库审批 */
  INTEL_REVIEW: 'intel-review',
  /** Agent 推断一个用户画像版本并提交入库审批 */
  INTEL_PERSONA: 'intel-persona',
  /** Agent 总结爆款内容批次的爆款规律并提交入库审批 */
  INTEL_SUMMARY: 'intel-summary',
  /** 每日定时采集：创建当天的热点资讯与爆款内容采集批次 */
  INTEL_SCHEDULE: 'intel-schedule',
  /** Agent 评估入库候选 */
  KNOWLEDGE_ASSESS: 'candidate-assess',
  WIKI_PUBLISH: 'wiki-publish',
  STUDIO_SCRIPT: 'studio-script',
  STUDIO_RENDER: 'studio-render',
  /** bot 校验视频脚本 */
  STUDIO_SCRIPT_REVIEW: 'studio-script-review',
  ANALYSIS_RUN: 'analysis-run',
  /** bot 校验视频分析并提交入库审批 */
  ANALYSIS_REVIEW: 'analysis-review',
  /** 把成片发布到一个投放位置 */
  PUBLICATION_PUBLISH: 'publication-publish',
  /** Agent 回答一条对话消息 */
  ASSISTANT_REPLY: 'assistant-reply',
} as const
export type JobName = (typeof JobName)[keyof typeof JobName]
